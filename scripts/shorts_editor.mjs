/**
 * Helpers puros e de FFmpeg para transformar vídeos de vendedores em Shorts 9:16
 * verdadeiramente em tela cheia (1080x1920), com cortes dinâmicos focados no produto
 * e remoção completa de metadados originais.
 */

const SHOT_PRESETS = [
  { name: 'focus_action', zoom: 1.18, cx: 0.50, cy: 0.50, speed: 1.10 },
  { name: 'product_closeup', zoom: 1.26, cx: 0.50, cy: 0.52, speed: 0.96 },
  { name: 'detail_upper', zoom: 1.20, cx: 0.50, cy: 0.40, speed: 1.04 },
  { name: 'detail_lower', zoom: 1.24, cx: 0.50, cy: 0.58, speed: 0.97 },
  { name: 'wide_punch', zoom: 1.08, cx: 0.50, cy: 0.48, speed: 1.06 },
  { name: 'tight_macro', zoom: 1.30, cx: 0.50, cy: 0.50, speed: 0.95 },
];

// Ordem não-linear de janelas para começar direto na ação do produto (~28%) e variar ângulos
const WINDOW_RATIOS = [0.28, 0.08, 0.52, 0.74, 0.18, 0.62, 0.86, 0.40];

function evenFloor(n) {
  const v = Math.floor(Number(n) || 0);
  return v % 2 === 0 ? v : Math.max(2, v - 1);
}

export function evenCeil(n) {
  const v = Math.ceil(Number(n) || 2);
  return v % 2 === 0 ? v : v + 1;
}

/**
 * Analisa saída do filtro `cropdetect` do FFmpeg e calcula a área útil sem bordas pretas.
 * Usa a união dos boxes válidos para nunca cortar detalhes claros do produto.
 */
export function parseCropDetectOutput(stderr, srcWidth, srcHeight) {
  if (!stderr || !srcWidth || !srcHeight) return null;

  const matches = [];
  const regex = /crop=(\d+):(\d+):(\d+):(\d+)/g;
  let m;
  while ((m = regex.exec(stderr)) !== null) {
    const w = Number(m[1]);
    const h = Number(m[2]);
    const x = Number(m[3]);
    const y = Number(m[4]);
    if (
      w >= 180 &&
      h >= 180 &&
      x >= 0 &&
      y >= 0 &&
      x + w <= srcWidth + 2 &&
      y + h <= srcHeight + 2 &&
      w >= srcWidth * 0.45 &&
      h >= srcHeight * 0.45
    ) {
      matches.push({ w, h, x, y });
    }
  }

  if (matches.length === 0) return null;

  const minX = Math.min(...matches.map((c) => c.x));
  const minY = Math.min(...matches.map((c) => c.y));
  const maxX2 = Math.min(srcWidth, Math.max(...matches.map((c) => c.x + c.w)));
  const maxY2 = Math.min(srcHeight, Math.max(...matches.map((c) => c.y + c.h)));

  const w = evenFloor(maxX2 - minX);
  const h = evenFloor(maxY2 - minY);
  const x = Math.max(0, evenFloor(minX));
  const y = Math.max(0, evenFloor(minY));

  if (w < 180 || h < 180 || x + w > srcWidth || y + h > srcHeight) {
    return null;
  }

  // Ignora diferenças residuais de até 6px
  if (w >= srcWidth - 6 && h >= srcHeight - 6) {
    return null;
  }

  return { w, h, x, y };
}

/**
 * Planeja uma linha do tempo com cortes dinâmicos focados no produto.
 */
export function buildShortsCutPlan({
  sourceDuration,
  targetDuration = 18.0,
  minCutSec = 2.1,
  maxCutSec = 3.0,
}) {
  const srcDur = Number(sourceDuration);
  const outDur = Math.max(4, Number(targetDuration) || 18);

  if (!Number.isFinite(srcDur) || srcDur < 1.2) {
    return null;
  }

  const headMargin = srcDur > 6 ? 1.1 : srcDur > 3 ? 0.4 : 0.1;
  const tailMargin = srcDur > 6 ? 0.5 : srcDur > 3 ? 0.2 : 0.05;
  const usableStart = Math.min(headMargin, Math.max(0, srcDur - 1.2));
  const usableEnd = Math.max(usableStart + 1.0, srcDur - tailMargin);
  const usableSpan = usableEnd - usableStart;

  const avgCut = (minCutSec + maxCutSec) / 2;
  const maxReadable = Math.max(0.8, usableSpan - 0.1);
  const safeAvgOutPerCut = Math.min(avgCut, (maxReadable / 1.10) * 0.95);
  const minNeededCuts = Math.ceil((outDur + 1.0) / Math.max(0.75, safeAvgOutPerCut));
  const cutCount = Math.max(3, Math.min(18, Math.max(Math.round(outDur / avgCut), minNeededCuts)));

  const segments = [];
  let accumulatedOut = 0;

  for (let i = 0; i < cutCount; i++) {
    const preset = SHOT_PRESETS[i % SHOT_PRESETS.length];
    const ratio = WINDOW_RATIOS[i % WINDOW_RATIOS.length];
    const remaining = outDur - accumulatedOut;
    const isLast = i === cutCount - 1;

    // Primeiro corte ágil (~1.5s) cria troca visual imediata antes de 2s para segurar retenção
    // Pequena folga de +0.15s no último corte garante duração suficiente antes do trim final
    const desiredOut = isLast
      ? Math.max(1.2, remaining + 0.15)
      : i === 0
        ? Math.min(1.5, safeAvgOutPerCut)
        : Math.max(Math.min(minCutSec, safeAvgOutPerCut), Math.min(maxCutSec, remaining / (cutCount - i)));
    const speed = preset.speed;

    // Quanto tempo precisamos ler da fonte para gerar desiredOut após aplicar speed
    const readDuration = Number(Math.min(maxReadable, desiredOut * speed).toFixed(3));
    const producedOut = Number((readDuration / speed).toFixed(3));

    const maxStartOffset = Math.max(0, usableSpan - readDuration - 0.05);
    const sourceStart = Number((usableStart + maxStartOffset * ratio).toFixed(3));

    segments.push({
      index: i,
      presetName: preset.name,
      sourceStart,
      readDuration,
      outDuration: producedOut,
      zoom: preset.zoom,
      cx: preset.cx,
      cy: preset.cy,
      speed,
    });

    accumulatedOut += producedOut;
  }

  return segments;
}

/**
 * Monta o filtro FFmpeg de um corte em tela cheia 9:16 com foco no produto.
 * @param {object} opts
 * @param {number} opts.inputIndex
 * @param {string} opts.outLabel
 * @param {number} [opts.width]
 * @param {number} [opts.height]
 * @param {number} [opts.fps]
 * @param {number} [opts.zoom]
 * @param {number} [opts.cx]
 * @param {number} [opts.cy]
 * @param {number} [opts.speed]
 * @param {{ w: number, h: number, x: number, y: number } | null} [opts.preCrop]
 */
export function buildFullScreenSegmentFilter({
  inputIndex,
  outLabel,
  width = 1080,
  height = 1920,
  fps = 30,
  zoom = 1.12,
  cx = 0.5,
  cy = 0.5,
  speed = 1.0,
  preCrop = null,
}) {
  const targetW = evenCeil(width * zoom);
  const targetH = evenCeil(height * zoom);
  const safeSpeed = Math.max(0.75, Math.min(1.35, Number(speed) || 1.0));

  const chain = [];
  if (preCrop && preCrop.w && preCrop.h) {
    chain.push(`crop=${preCrop.w}:${preCrop.h}:${preCrop.x}:${preCrop.y}`);
  }

  chain.push(
    'setsar=1',
    `setpts=(PTS-STARTPTS)/${safeSpeed.toFixed(3)}`,
    `fps=${fps}`,
    `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase`,
    `crop=${width}:${height}:(iw-${width})*${cx.toFixed(2)}:(ih-${height})*${cy.toFixed(2)}`,
    'setsar=1',
    'eq=contrast=1.05:saturation=1.10:brightness=0.01',
    'unsharp=5:5:0.65:3:3:0.0',
    'format=yuv420p'
  );

  return `[${inputIndex}:v]${chain.join(',')}[${outLabel}]`;
}

/**
 * Gera argumentos FFmpeg para apagar todos os metadados da fonte e gravar metadados originais do canal.
 */
export function buildOriginalMetadataArgs({
  title = 'Achadinhos do Dia',
  artist = 'Achadinhos do Dia',
  comment = 'Conteudo original editado por Achadinhos do Dia',
  nowIso = new Date().toISOString(),
  hasAudio = true,
} = {}) {
  const sanitizeMeta = (val, fallback) =>
    String(val || fallback)
      .replace(/[\r\n\0]+/g, ' ')
      .trim()
      .slice(0, 120) || fallback;

  return [
    '-map_metadata', '-1',
    '-map_chapters', '-1',
    '-fflags', '+bitexact',
    '-flags:v', '+bitexact',
    ...(hasAudio ? ['-flags:a', '+bitexact'] : []),
    '-metadata', `title=${sanitizeMeta(title, 'Achadinhos do Dia')}`,
    '-metadata', `artist=${sanitizeMeta(artist, 'Achadinhos do Dia')}`,
    '-metadata', 'album=Achadinhos do Dia Shorts',
    '-metadata', `comment=${sanitizeMeta(comment, 'Conteudo original')}`,
    '-metadata', `creation_time=${nowIso}`,
    '-metadata:s:v:0', 'handler_name=VideoHandler',
    ...(hasAudio ? ['-metadata:s:a:0', 'handler_name=SoundHandler'] : []),
    '-movflags', '+faststart',
  ];
}
