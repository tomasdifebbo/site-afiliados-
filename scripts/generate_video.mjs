/**
 * 🎬 GERADOR DE VÍDEO 16:9 PADRÃO PRO YOUTUBE — ACHADINHOS DO DIA
 *
 * Padrão oficial Full HD (1920x1080, 30fps, H.264 High yuv420p):
 *  - Narração humana brasileira nativa via Gemini 3.8 TTS (`pt-br-commercial-5`) com failover transparente
 *  - Remoção automática de silêncio (`silenceremove`) + respiração natural de 0,14s (zero pausas mortas)
 *  - Cortes rápidos estilo YouTube entre produtos (sem fade preto no meio do vídeo)
 *  - Suporte dinâmico a qualquer quantidade de produtos (5, 8, 10, 12, 15, 20, etc.)
 *  - Cena opcional de apresentação animada do site real (scroll suave em janela de navegador)
 *  - Vídeos reais da Shopee com preenchimento ambiente desfocado (zero tarjas pretas) + fallback foto HD Ken Burns
 *  - Estrela vetorial dourada, badges de preço/desconto, barra de progresso, chamada mid-roll e fechamento CTA
 *  - Renderização em 4 workers paralelos + Thumbnail High-CTR (1280x720) + capítulos exatos (.meta.json)
 */

import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { execSync, spawn } from 'child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import { findBackgroundMusic, buildAudioMixGraph } from './background_music.mjs';
import {
  createHumanVoiceSession,
  trimSilenceAndAlignFrame,
  SPEECH_STYLES,
  DEFAULT_GEMINI_VOICE,
  sanitizeForHumanTTS,
} from './tts_gemini_human.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  for (const line of readFileSync(filePath, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=]+)=(.*)$/);
    if (m && !process.env[m[1].trim()]) {
      process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
}
loadEnvFile(join(ROOT, '.env'));
loadEnvFile(join(ROOT, '.env.local'));

// ── Caminhos e Binários ───────────────────────────────────────────────────────
const localAppData = process.env.LOCALAPPDATA || '';
const userProfile = process.env.USERPROFILE || '';

const FFMPEG_PATHS = [
  process.env.FFMPEG_PATH,
  ffmpegInstaller?.path,
  'ffmpeg',
  localAppData ? join(localAppData, 'Microsoft/WinGet/Links/ffmpeg.exe') : null,
  'C:/Program Files/ffmpeg/bin/ffmpeg.exe',
  'C:/ffmpeg/bin/ffmpeg.exe',
].filter(Boolean);

const PIPER_PATHS = [
  process.env.PIPER_PATH,
  userProfile ? join(userProfile, 'AppData/Roaming/Python/Python314/Scripts/piper.exe') : null,
  userProfile ? join(userProfile, 'AppData/Roaming/Python/Python312/Scripts/piper.exe') : null,
  'piper',
].filter(Boolean);

const PIPER_MODEL_PATH = resolve(ROOT, 'models/piper/pt_BR-faber-medium.onnx');
const DEFAULT_SITE_URL = 'https://achadinhos-do-dia-seven.vercel.app';

export function findFFmpeg() {
  for (const p of FFMPEG_PATHS) {
    try {
      execSync(`"${p}" -version`, { stdio: 'ignore' });
      return p;
    } catch {}
  }
  throw new Error('FFmpeg não encontrado.');
}

export function findPiper() {
  for (const p of PIPER_PATHS) {
    try {
      execSync(`"${p}" --help`, { stdio: 'ignore' });
      if (existsSync(PIPER_MODEL_PATH)) return { bin: p, model: PIPER_MODEL_PATH };
    } catch {}
  }
  return null;
}

// ── Constantes Visuais (Estúdio 1920x1080) ────────────────────────────────────
const W = 1920;
const H = 1080;
const FPS = 30;

const BG_DARK = '#060b14';
const ORANGE = '#f97316';
const CRIMSON = '#dc2626';
const EMERALD = '#10b981';
const AMBER = '#fbbf24';
const WHITE = '#ffffff';
const SLATE_LIGHT = '#cbd5e1';
const MUTED = '#94a3b8';

const BEZEL_X = 1140;
const BEZEL_Y = 92;
const BEZEL_W = 620;
const BEZEL_H = 896;
const BEZEL_R = 32;

const PHOTO_BOX_X = BEZEL_X + 32;
const PHOTO_BOX_Y = BEZEL_Y + 116;
const PHOTO_BOX_W = BEZEL_W - 64;
const PHOTO_BOX_H = 610;

// ── Helpers Gerais ────────────────────────────────────────────────────────────

function stripEmojis(text) {
  return (text || '')
    .replace(
      /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}]/gu,
      ''
    )
    .replace(/[\uD800-\uDFFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDomain(siteUrl, canal) {
  const raw = siteUrl || canal || DEFAULT_SITE_URL;
  return raw.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function formatBRL(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return `R$ ${num.toFixed(2).replace('.', ',')}`;
}

function fmtTimestamp(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function cleanProductTitle(name) {
  return stripEmojis(name || 'Achadinho Shopee').slice(0, 74).trim();
}

function getShortName(name) {
  return sanitizeForHumanTTS(stripEmojis(name || '').split(/\s+/).slice(0, 5).join(' '));
}

function getBenefit(name, index = 0) {
  const n = (name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const pick = (arr) => arr[Math.abs(index) % arr.length];

  if (/sensor|presenca|movimento/.test(n)) {
    return pick([
      'Acende sozinha com sensor de presença, ideal para corredor e escada.',
      'Detecta movimento automaticamente e evita procurar interruptor no escuro.',
    ]);
  }
  if (/solar|jardim|muro|externa|arandela|poste/.test(n)) {
    return pick([
      'Recarrega com energia solar e dispensa puxar fiação na área externa.',
      'Pensada para muro e quintal, iluminando à noite sem pesar na conta de luz.',
    ]);
  }
  if (/projetor|por do sol|sunset|astronauta|galaxia|estrela/.test(n)) {
    return pick([
      'Projeção decorativa que cria clima de cinema no quarto em segundos.',
      'Efeito luminoso estiloso para relaxar ou destacar o fundo de fotos e vídeos.',
    ]);
  }
  if (/\brgb\b|colorid|neon|gamer/.test(n)) {
    return pick([
      'Cores RGB personalizáveis para destacar o setup, a TV ou a estante.',
      'Iluminação colorida que renova o visual do cômodo sem trocar móveis.',
    ]);
  }
  if (/controle|remoto|dimer|3 cores|tres cores/.test(n)) {
    return pick([
      'Permite ajustar brilho e tom entre luz quente, neutra e fria com facilidade.',
      'Controle prático à distância para dosar a claridade conforme o momento.',
    ]);
  }
  if (/mesa|escritorio|leitura|abajur|toque|touch|articul/.test(n)) {
    return pick([
      'Luz direcionada e confortável para estudar, ler ou trabalhar à noite.',
      'Modelo compacto de mesa com acionamento simples para a rotina.',
    ]);
  }
  if (/armario|closet|guarda roupa|bancada|barra|magnet|ima/.test(n)) {
    return pick([
      'Barra fina com fixação prática para iluminar armários, closets e bancadas.',
      'Clareia o interior dos móveis sem precisar furar a madeira.',
    ]);
  }
  if (/fita|cordao|fio de fada|pisca|cortina|natal|arvore/.test(n)) {
    return pick([
      'Formato flexível para contornar espelhos, cabeceiras e prateleiras.',
      'Cria um ponto de luz aconchegante e delicado sem ocupar espaço útil.',
    ]);
  }
  if (/\busb\b|recarreg|bateria|lanterna|emergencia|sem fio|portatil/.test(n)) {
    return pick([
      'Sem fio e recarregável via USB para usar onde não existe tomada.',
      'Bateria integrada que dá liberdade para levar a qualquer canto da casa.',
    ]);
  }
  if (n.includes('tenis') || n.includes('sandalia') || n.includes('chinelo')) {
    return 'Leve, confortável e versátil para usar o dia inteiro sem cansar.';
  }
  if (n.includes('cozinha') || n.includes('panela') || n.includes('air fryer')) {
    return 'Agiliza o preparo das refeições com uso simples no dia a dia.';
  }
  if (n.includes('organiz') || n.includes('escorredor') || n.includes('limp')) {
    return 'Aproveita melhor o espaço e ajuda a manter a casa em ordem.';
  }
  if (n.includes('led') || n.includes('lumin') || n.includes('lampada')) {
    return pick([
      'Iluminação LED econômica com visual limpo e baixo consumo de energia.',
      'Ponto de luz compacto para reforçar a claridade onde a luz do teto não chega.',
      'Peça discreta em LED que combina com diferentes estilos de ambiente.',
    ]);
  }
  return pick([
    'Escolha funcional com bom equilíbrio entre acabamento e preço.',
    'Modelo versátil que resolve uma necessidade direta do dia a dia.',
    'Alternativa bem procurada pela utilidade prática na rotina.',
  ]);
}

async function fetchImageWithRetry(url, maxRetries = 3) {
  if (!url || typeof url !== 'string' || !url.startsWith('http')) return null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
          Referer: 'https://shopee.com.br/',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const pngBuf = await sharp(Buffer.from(await res.arrayBuffer()))
        .resize(900, 900, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
      return await loadImage(pngBuf);
    } catch (err) {
      if (attempt === maxRetries) return null;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  return null;
}

async function resolveSellerVideo(product, index, tmpDir, onProgress) {
  const candidates = [product.sellerVideoUrl, product.videoUrl].filter(
    (u) => typeof u === 'string' && u.trim().length > 0
  );

  for (const rawUrl of candidates) {
    const cleanUrl = rawUrl.trim();
    if (cleanUrl.startsWith('/')) {
      const localCandidate = join(ROOT, 'public', cleanUrl.replace(/^\/+/, ''));
      if (existsSync(localCandidate)) return localCandidate;
    } else if (existsSync(cleanUrl)) {
      return cleanUrl;
    }

    if (cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')) {
      try {
        onProgress?.(`🎬 Baixando vídeo real do produto #${index + 1}...`);
        const res = await fetch(cleanUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
            Referer: 'https://shopee.com.br/',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(25000),
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 35000) {
            const outPath = join(tmpDir, `seller_vid_${index}.mp4`);
            writeFileSync(outPath, buf);
            return outPath;
          }
        }
      } catch (err) {
        console.warn(`[generate_video] Vídeo #${index + 1} indisponível: ${err.message}`);
      }
    }
  }
  return null;
}

async function captureSiteScreenshot(siteUrl, outPngPath) {
  const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  if (!existsSync(chromePath)) return null;
  try {
    const { default: puppeteer } = await import('puppeteer-extra');
    const { default: StealthPlugin } = await import('puppeteer-extra-plugin-stealth');
    puppeteer.use(StealthPlugin());

    const browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
      await page.goto(siteUrl, { waitUntil: 'networkidle2', timeout: 35000 });
      await new Promise((r) => setTimeout(r, 1800));
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const dismiss = btns.find((b) => /agora n[ãa]o|fechar/i.test(b.textContent || ''));
        if (dismiss) dismiss.click();
      }).catch(() => {});
      await new Promise((r) => setTimeout(r, 500));
      await page.screenshot({ path: outPngPath, clip: { x: 0, y: 0, width: 1440, height: 1720 } });
      return outPngPath;
    } finally {
      await browser.close().catch(() => {});
    }
  } catch (err) {
    console.warn('[generate_video] Captura do site indisponível, usando vitrine gráfica:', err.message);
    return null;
  }
}

// ── Helpers Visuais de Estúdio ────────────────────────────────────────────────

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawVectorStar(ctx, cx, cy, spikes, outerR, innerR, color) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.lineTo(cx, cy - outerR);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawStudioBackground(ctx) {
  ctx.fillStyle = BG_DARK;
  ctx.fillRect(0, 0, W, H);

  const blueGlow = ctx.createRadialGradient(340, 220, 40, 340, 220, 980);
  blueGlow.addColorStop(0, 'rgba(29, 78, 216, 0.36)');
  blueGlow.addColorStop(0.55, 'rgba(15, 39, 98, 0.18)');
  blueGlow.addColorStop(1, 'rgba(6, 11, 20, 0)');
  ctx.fillStyle = blueGlow;
  ctx.fillRect(0, 0, W, H);

  const warmGlow = ctx.createRadialGradient(1560, 860, 30, 1560, 860, 820);
  warmGlow.addColorStop(0, 'rgba(234, 88, 12, 0.24)');
  warmGlow.addColorStop(0.5, 'rgba(185, 28, 28, 0.12)');
  warmGlow.addColorStop(1, 'rgba(6, 11, 20, 0)');
  ctx.fillStyle = warmGlow;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 120) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 120) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  const barGrad = ctx.createLinearGradient(0, 0, W, 0);
  barGrad.addColorStop(0, '#2563eb');
  barGrad.addColorStop(0.45, '#f97316');
  barGrad.addColorStop(1, '#fbbf24');
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, H - 7, W, 7);
}

function drawCircularLogo(ctx, logoImg, cx, cy, size, withGlow = true) {
  if (!logoImg) return;
  const r = size / 2;
  if (withGlow) {
    const glow = ctx.createRadialGradient(cx, cy, r * 0.65, cx, cy, r * 1.45);
    glow.addColorStop(0, 'rgba(249, 115, 22, 0.36)');
    glow.addColorStop(1, 'rgba(6, 11, 20, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
  ctx.drawImage(logoImg, cx - r, cy - r, size, size);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = (text || '').split(/\s+/).filter(Boolean);
  let line = '', lineY = y, count = 0;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      count++;
      if (count >= maxLines) { ctx.fillText(line + '...', x, lineY); return lineY; }
      ctx.fillText(line, x, lineY);
      line = w; lineY += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, lineY);
  return lineY;
}

// ── Renderização das Cenas ────────────────────────────────────────────────────

export async function renderIntroCanvas(products, categoria, canal, siteUrl = DEFAULT_SITE_URL, logoImg = null) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawStudioBackground(ctx);

  drawCircularLogo(ctx, logoImg, W / 2, 165, 195, true);

  const count = products?.length || 10;
  const cleanCat = stripEmojis(categoria || 'Achadinhos Shopee').toUpperCase();
  const minPrice = [...(products || [])]
    .map((p) => Number(p.price))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b)[0];

  ctx.textAlign = 'center';
  const topBadge = `ACHADINHOS DO DIA  •  CURADORIA VERIFICADA SHOPEE`;
  ctx.font = '800 21px sans-serif';
  const tbW = ctx.measureText(topBadge).width + 64;
  ctx.fillStyle = 'rgba(220, 38, 38, 0.9)';
  roundRect(ctx, W / 2 - tbW / 2, 286, tbW, 44, 22);
  ctx.fill();
  ctx.fillStyle = WHITE;
  ctx.fillText(topBadge, W / 2, 315);

  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 5;
  ctx.font = '900 82px sans-serif';
  ctx.fillStyle = WHITE;
  const headline = `TOP ${count} ACHADINHOS SHOPEE`;
  ctx.fillText(headline, W / 2, 424);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  const subCat = cleanCat.length > 42 ? cleanCat.slice(0, 40) + '...' : cleanCat;
  const subText = minPrice ? `${subCat} — A PARTIR DE ${formatBRL(minPrice)}` : subCat;
  ctx.font = '700 34px sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText(subText, W / 2, 482);

  ctx.font = '700 22px sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText('DEMONSTRAÇÕES REAIS NA PRÁTICA  •  LINKS VERIFICADOS NA DESCRIÇÃO', W / 2, 514);

  ctx.fillStyle = ORANGE;
  roundRect(ctx, W / 2 - 190, 532, 380, 6, 3);
  ctx.fill();

  // 3 Star Preview Cards (#1, #2, #N)
  const previewPicks = [
    products?.[0] ? { p: products[0], num: 1, tag: '#1  •  DESTAQUE' } : null,
    products?.[1] ? { p: products[1], num: 2, tag: '#2  •  EM ALTA' } : null,
    products?.[count - 1] && count >= 3
      ? { p: products[count - 1], num: count, tag: `#${count}  •  GRANDE FINAL`, isFinal: true }
      : null,
  ].filter(Boolean);

  if (previewPicks.length > 0) {
    const cardW = 470, cardH = 340, gap = 44;
    const totalW = cardW * previewPicks.length + gap * (previewPicks.length - 1);
    const startX = (W - totalW) / 2;
    const cardY = 562;

    previewPicks.forEach((item, idx) => {
      const cx = startX + idx * (cardW + gap);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      roundRect(ctx, cx, cardY, cardW, cardH, 22);
      ctx.fill();
      ctx.strokeStyle = item.isFinal ? AMBER : 'rgba(249, 115, 22, 0.55)';
      ctx.lineWidth = item.isFinal ? 3 : 2;
      ctx.stroke();

      ctx.fillStyle = item.isFinal ? CRIMSON : ORANGE;
      roundRect(ctx, cx + 22, cardY + 18, cardW - 44, 38, 19);
      ctx.fill();
      ctx.font = '800 18px sans-serif';
      ctx.fillStyle = WHITE;
      ctx.textAlign = 'center';
      ctx.fillText(item.tag, cx + cardW / 2, cardY + 43);

      ctx.fillStyle = WHITE;
      roundRect(ctx, cx + 22, cardY + 72, 185, 210, 14);
      ctx.fill();
      if (item.p._img) {
        ctx.save();
        roundRect(ctx, cx + 26, cardY + 76, 177, 202, 10);
        ctx.clip();
        const s = Math.max(177 / item.p._img.width, 202 / item.p._img.height);
        const iw = item.p._img.width * s;
        const ih = item.p._img.height * s;
        ctx.drawImage(item.p._img, cx + 26 + (177 - iw) / 2, cardY + 76 + (202 - ih) / 2, iw, ih);
        ctx.restore();
      }

      ctx.textAlign = 'left';
      ctx.font = '800 26px sans-serif';
      ctx.fillStyle = WHITE;
      wrapText(ctx, cleanProductTitle(item.p.name).split(/\s+/).slice(0, 5).join(' '), cx + 224, cardY + 130, 226, 34, 3);

      const pStr = formatBRL(item.p.price) || 'VER OFERTA';
      ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
      roundRect(ctx, cx + 224, cardY + 224, 200, 48, 12);
      ctx.fill();
      ctx.strokeStyle = EMERALD; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '800 26px sans-serif';
      ctx.fillStyle = '#34d399';
      ctx.textAlign = 'center';
      ctx.fillText(pStr, cx + 224 + 100, cardY + 258);
    });
  }

  ctx.textAlign = 'center';
  ctx.font = '700 26px sans-serif';
  ctx.fillStyle = SLATE_LIGHT;
  ctx.fillText(`${(canal || 'ACHADINHOS DO DIA').toUpperCase()}  •  ${cleanDomain(siteUrl, canal)}`, W / 2, 972);
  ctx.textAlign = 'left';
  return canvas;
}

function renderSiteShowcaseOverlay(siteUrl, canal, logoImg, transparentViewport = true) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawStudioBackground(ctx);

  const domain = cleanDomain(siteUrl, canal);
  const leftX = 76;
  const colW = 730;

  drawCircularLogo(ctx, logoImg, leftX + 64, 132, 124, true);

  ctx.fillStyle = ORANGE;
  roundRect(ctx, leftX + 148, 86, 320, 42, 21);
  ctx.fill();
  ctx.font = '800 19px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.fillText('CONHEÇA O NOSSO SITE', leftX + 148 + 160, 114);

  ctx.textAlign = 'left';
  ctx.font = '900 48px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.fillText(canal || 'Achadinhos do Dia', leftX + 148, 182);

  ctx.fillStyle = 'rgba(249, 115, 22, 0.16)';
  roundRect(ctx, leftX, 226, colW, 66, 16);
  ctx.fill();
  ctx.strokeStyle = ORANGE; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.font = '800 28px sans-serif';
  ctx.fillStyle = AMBER;
  ctx.textAlign = 'center';
  ctx.fillText(domain, leftX + colW / 2, 268);
  ctx.textAlign = 'left';

  const features = [
    { color: '#f97316', title: 'Ofertas Relâmpago ao Vivo', desc: 'Com filtro de preço (até R$ 25, R$ 50, R$ 100) e ordenação' },
    { color: '#3b82f6', title: 'Shopee × Mercado Livre', desc: 'Compare preços e descubra onde está mais barato' },
    { color: '#fbbf24', title: '+12.800 Achadinhos Verificados', desc: 'Categorias mais buscadas da semana atualizadas todo dia' },
    { color: '#10b981', title: '100% Links Oficiais e Seguros', desc: 'Compra protegida direto nas lojas oficiais verificadas' },
  ];

  let fy = 326;
  for (const f of features) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    roundRect(ctx, leftX, fy, colW, 134, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = f.color;
    roundRect(ctx, leftX + 18, fy + 24, 8, 86, 4);
    ctx.fill();
    ctx.font = '800 28px sans-serif';
    ctx.fillStyle = WHITE;
    ctx.fillText(f.title, leftX + 46, fy + 58);
    ctx.font = '500 22px sans-serif';
    ctx.fillStyle = SLATE_LIGHT;
    wrapText(ctx, f.desc, leftX + 46, fy + 94, colW - 70, 28, 2);
    fy += 154;
  }

  const bx = 856, by = 72, bw = 988, bh = 920, headerH = 54;
  ctx.fillStyle = '#111827';
  roundRect(ctx, bx, by, bw, bh, 22);
  ctx.fill();

  ['#ef4444', '#f59e0b', '#10b981'].forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(bx + 28 + idx * 24, by + 27, 7.5, 0, Math.PI * 2); ctx.fill();
  });

  ctx.fillStyle = '#1e293b';
  roundRect(ctx, bx + 115, by + 11, bw - 145, 32, 16);
  ctx.fill();
  ctx.font = '600 18px sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  ctx.fillText(`https://${domain}`, bx + 115 + (bw - 145) / 2, by + 33);
  ctx.textAlign = 'left';

  const vx = bx + 6, vy = by + headerH, vw = bw - 12, vh = bh - headerH - 6;

  if (transparentViewport) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    roundRect(ctx, vx, vy, vw, vh, 14);
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, vx, vy, vw, vh, 14);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = '900 44px sans-serif';
    ctx.fillStyle = WHITE;
    ctx.fillText(canal || 'Achadinhos do Dia', vx + vw / 2, vy + vh / 2 - 20);
    ctx.font = '700 28px sans-serif';
    ctx.fillStyle = AMBER;
    ctx.fillText(domain, vx + vw / 2, vy + vh / 2 + 34);
    ctx.textAlign = 'left';
  }

  ctx.strokeStyle = 'rgba(249, 115, 22, 0.7)'; ctx.lineWidth = 3.5;
  roundRect(ctx, bx, by, bw, bh, 22);
  ctx.stroke();

  return { canvas, viewport: { x: vx, y: vy, w: vw, h: vh } };
}

function drawProductLeftColumn(ctx, { product, numero, total, categoria, siteUrl, canal, showPricesOnCards = true }) {
  const leftX = 104;
  const colW = 950;
  const isSpecial = Boolean(product.isChampion) || numero === total;
  const isMidRoll = total >= 8 && numero === Math.ceil(total / 2);

  const catShort = stripEmojis(product.categoryName || categoria || 'ACHADINHOS SHOPEE').toUpperCase();
  const pillTag = numero === total
    ? `GRANDE FINAL #${total}`
    : product.isChampion
    ? 'CAMPEÃO DE VENDAS'
    : catShort.slice(0, 24);
  const pillLabel = `PRODUTO #${numero} DE ${total}  •  ${pillTag}`;
  ctx.font = '800 21px sans-serif';
  const pillW = Math.min(640, Math.max(380, ctx.measureText(pillLabel).width + 54));
  ctx.fillStyle = isSpecial ? CRIMSON : ORANGE;
  roundRect(ctx, leftX, 118, pillW, 50, 25);
  ctx.fill();
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.fillText(pillLabel, leftX + pillW / 2, 150);
  ctx.textAlign = 'left';

  const kickerLabel = `TOP ${total} ${stripEmojis(categoria || 'ACHADINHOS SHOPEE').toUpperCase()}`.slice(0, 52);
  ctx.font = '800 22px sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText(kickerLabel, leftX, 214);

  ctx.font = '900 48px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
  const titleBottom = wrapText(ctx, cleanProductTitle(product.name), leftX, 276, colW, 58, 3);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  ctx.fillStyle = AMBER;
  roundRect(ctx, leftX, titleBottom + 22, 170, 5, 3);
  ctx.fill();

  const priceRowY = Math.max(430, titleBottom + 50);
  const priceFormatted = showPricesOnCards ? formatBRL(product.price) : null;
  const priceText = priceFormatted ? `A PARTIR DE ${priceFormatted}` : 'CONFIRA O PREÇO ATUALIZADO NO LINK';
  ctx.font = '900 31px sans-serif';
  const priceW = ctx.measureText(priceText).width + 56;
  ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
  roundRect(ctx, leftX, priceRowY, priceW, 62, 16);
  ctx.fill();
  ctx.strokeStyle = EMERALD; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#34d399';
  ctx.textAlign = 'center';
  ctx.fillText(priceText, leftX + priceW / 2, priceRowY + 42);

  const discount = product.discount ?? product.discountRate ?? (product.originalPrice && product.price
    ? Math.round((1 - product.price / product.originalPrice) * 100)
    : null);
  if (discount && discount >= 10) {
    const discText = `-${discount}% OFF`;
    ctx.font = '900 25px sans-serif';
    const discW = ctx.measureText(discText).width + 38;
    ctx.fillStyle = CRIMSON;
    roundRect(ctx, leftX + priceW + 18, priceRowY + 6, discW, 50, 14);
    ctx.fill();
    ctx.fillStyle = WHITE;
    ctx.fillText(discText, leftX + priceW + 18 + discW / 2, priceRowY + 40);
  }
  ctx.textAlign = 'left';

  const benefit = stripEmojis(product.hook || getBenefit(product.name));
  ctx.font = '500 28px sans-serif';
  ctx.fillStyle = SLATE_LIGHT;
  const descBottom = wrapText(ctx, benefit, leftX, priceRowY + 112, colW - 16, 39, 3);

  const rating = product.ratingStar ? Number(product.ratingStar).toFixed(1) : '4.9';
  const sales = product.sales || product.sold;
  const salesStr = sales && Number(sales) > 0
    ? `${Number(sales).toLocaleString('pt-BR')} vendas na Shopee`
    : 'Alta aprovação na Shopee';
  const metaY = Math.min(740, descBottom + 54);

  drawVectorStar(ctx, leftX + 12, metaY - 9, 5, 13, 5.8, AMBER);
  ctx.font = '800 26px sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText(rating, leftX + 32, metaY);
  const rw = ctx.measureText(rating).width;
  ctx.font = '600 24px sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(`  •  ${salesStr}  •  Link nº ${numero} na descrição`, leftX + 32 + rw, metaY);

  if (isMidRoll) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
    roundRect(ctx, leftX, 774, colW, 64, 16);
    ctx.fill();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.font = '800 23px sans-serif';
    ctx.fillStyle = AMBER;
    ctx.textAlign = 'center';
    ctx.fillText('METADE DA LISTA! COMENTE QUAL VOCÊ MAIS GOSTOU ATÉ AGORA!', leftX + colW / 2, 814);
    ctx.textAlign = 'left';
  }

  const footY = 864;
  ctx.fillStyle = 'rgba(14, 23, 42, 0.9)';
  roundRect(ctx, leftX, footY, colW, 92, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.42)'; ctx.lineWidth = 2; ctx.stroke();

  ctx.font = '700 22px sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`Link nº ${numero} na descrição  •  ${cleanDomain(siteUrl, canal)}`, leftX + 28, footY + 38);
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.font = '800 22px sans-serif';
  ctx.fillText(`${numero} / ${total}`, leftX + colW - 28, footY + 38);
  ctx.textAlign = 'left';

  const barX = leftX + 28, barY = footY + 58, barW = colW - 56;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  roundRect(ctx, barX, barY, barW, 12, 6);
  ctx.fill();
  const fillGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  fillGrad.addColorStop(0, ORANGE); fillGrad.addColorStop(1, AMBER);
  ctx.fillStyle = fillGrad;
  roundRect(ctx, barX, barY, Math.max(24, Math.round((barW * numero) / total)), 12, 6);
  ctx.fill();
}

function renderFullScreenVideoOverlay(
  product,
  numero,
  { total = 10, categoria = 'Achadinhos Shopee', siteUrl = DEFAULT_SITE_URL, logoImg = null, showPricesOnCards = true } = {}
) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const isSpecial = Boolean(product.isChampion) || numero === total;

  // Gradiente superior discreto para leitura do badge e logo
  const topScrim = ctx.createLinearGradient(0, 0, 0, 155);
  topScrim.addColorStop(0, 'rgba(6, 11, 20, 0.72)');
  topScrim.addColorStop(1, 'rgba(6, 11, 20, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 155);

  const catShort = stripEmojis(product.categoryName || categoria || 'ACHADINHOS SHOPEE').toUpperCase();
  const pillTag = numero === total
    ? `GRANDE FINAL #${total}`
    : product.isChampion
    ? 'CAMPEÃO DE VENDAS'
    : catShort.slice(0, 24);
  const pillLabel = `PRODUTO #${numero} DE ${total}  •  ${pillTag}`;
  ctx.font = '800 22px sans-serif';
  const pillW = Math.min(680, Math.max(360, ctx.measureText(pillLabel).width + 54));
  ctx.fillStyle = isSpecial ? CRIMSON : ORANGE;
  roundRect(ctx, 48, 36, pillW, 52, 26);
  ctx.fill();
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.fillText(pillLabel, 48 + pillW / 2, 69);
  ctx.textAlign = 'left';

  if (logoImg) drawCircularLogo(ctx, logoImg, W - 78, 72, 86, false);

  // Gradiente inferior suave + barra de anúncio no rodapé
  const bottomScrim = ctx.createLinearGradient(0, 720, 0, H);
  bottomScrim.addColorStop(0, 'rgba(6, 11, 20, 0)');
  bottomScrim.addColorStop(0.55, 'rgba(6, 11, 20, 0.72)');
  bottomScrim.addColorStop(1, 'rgba(6, 11, 20, 0.94)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, 720, W, H - 720);

  const cardX = 48;
  const cardY = 842;
  const cardW = W - 96; // 1824
  const cardH = 200;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 11, 20, 0.88)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, cardX, cardY, cardW, cardH, 22);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = isSpecial ? 'rgba(251, 191, 36, 0.85)' : 'rgba(249, 115, 22, 0.85)';
  ctx.lineWidth = 3;
  roundRect(ctx, cardX, cardY, cardW, cardH, 22);
  ctx.stroke();

  // Miniatura do produto à esquerda
  const hasImg = Boolean(product._img);
  if (hasImg) {
    const thumbX = cardX + 22;
    const thumbY = cardY + 22;
    const thumbSize = 156;
    ctx.fillStyle = WHITE;
    roundRect(ctx, thumbX, thumbY, thumbSize, thumbSize, 16);
    ctx.fill();

    ctx.save();
    roundRect(ctx, thumbX + 6, thumbY + 6, thumbSize - 12, thumbSize - 12, 12);
    ctx.clip();
    const scale = Math.min((thumbSize - 16) / product._img.width, (thumbSize - 16) / product._img.height);
    const iw = product._img.width * scale;
    const ih = product._img.height * scale;
    ctx.drawImage(product._img, thumbX + (thumbSize - iw) / 2, thumbY + (thumbSize - ih) / 2, iw, ih);
    ctx.restore();
  }

  // Informações centrais (título, benefício, aviso de link)
  const rightColW = 500;
  const rightColX = cardX + cardW - rightColW - 26;
  const textX = hasImg ? cardX + 204 : cardX + 30;
  const textMaxW = rightColX - textX - 28;

  ctx.font = '900 34px sans-serif';
  ctx.fillStyle = WHITE;
  const titleBottom = wrapText(ctx, cleanProductTitle(product.name), textX, cardY + 58, textMaxW, 42, 2);

  const benefit = stripEmojis(product.hook || getBenefit(product.name)).trim();
  if (benefit) {
    ctx.font = '500 21px sans-serif';
    ctx.fillStyle = SLATE_LIGHT;
    const benefitShort = benefit.length > 92 ? `${benefit.slice(0, 89).trim()}...` : benefit;
    ctx.fillText(benefitShort, textX, Math.min(cardY + 144, titleBottom + 28));
  }

  const cleanHost = String(siteUrl || DEFAULT_SITE_URL).replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  ctx.font = '800 19px sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText(`LINK Nº ${numero} NA DESCRIÇÃO  •  ${cleanHost}`, textX, cardY + 178);

  // Coluna direita: preço + desconto + botão CTA
  const priceFormatted = showPricesOnCards ? formatBRL(product.price) : null;
  const priceText = priceFormatted ? `A PARTIR DE ${priceFormatted}` : 'PREÇO ATUALIZADO NO LINK';
  const discount = product.discount ?? product.discountRate ?? (product.originalPrice && product.price
    ? Math.round((1 - product.price / product.originalPrice) * 100)
    : null);
  const showDiscount = Boolean(discount && discount >= 10);

  const priceRowY = cardY + 34;
  const priceRowH = 58;
  const discW = showDiscount ? 132 : 0;
  const discGap = showDiscount ? 12 : 0;
  const priceBoxW = rightColW - discW - discGap;

  ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
  roundRect(ctx, rightColX, priceRowY, priceBoxW, priceRowH, 14);
  ctx.fill();
  ctx.strokeStyle = EMERALD;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = showDiscount && priceFormatted ? '900 24px sans-serif' : '900 25px sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.textAlign = 'center';
  ctx.fillText(priceText, rightColX + priceBoxW / 2, priceRowY + 38, priceBoxW - 20);

  if (showDiscount) {
    const discX = rightColX + priceBoxW + discGap;
    ctx.fillStyle = CRIMSON;
    roundRect(ctx, discX, priceRowY + 4, discW, priceRowH - 8, 12);
    ctx.fill();
    ctx.font = '900 22px sans-serif';
    ctx.fillStyle = WHITE;
    ctx.fillText(`-${discount}% OFF`, discX + discW / 2, priceRowY + 37);
  }

  const ctaY = cardY + 108;
  const ctaH = 60;
  const ctaGrad = ctx.createLinearGradient(rightColX, ctaY, rightColX + rightColW, ctaY);
  ctaGrad.addColorStop(0, isSpecial ? CRIMSON : ORANGE);
  ctaGrad.addColorStop(1, '#ea580c');
  ctx.fillStyle = ctaGrad;
  roundRect(ctx, rightColX, ctaY, rightColW, ctaH, 30);
  ctx.fill();

  ctx.font = '900 22px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.fillText(`VER OFERTA #${numero} NA DESCRIÇÃO`, rightColX + rightColW / 2, ctaY + 38);
  ctx.textAlign = 'left';

  return canvas;
}

export async function renderProductCanvas(
  product,
  numero,
  progress = 0,
  { total = 10, categoria = 'Achadinhos Shopee', siteUrl = DEFAULT_SITE_URL, canal = 'Achadinhos do Dia', logoImg = null, transparentBezel = false, showPricesOnCards = true } = {}
) {
  if (transparentBezel) {
    return renderFullScreenVideoOverlay(product, numero, {
      total,
      categoria,
      siteUrl,
      canal,
      logoImg,
      showPricesOnCards,
    });
  }

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawStudioBackground(ctx);
  if (logoImg) drawCircularLogo(ctx, logoImg, W - 78, 74, 96, false);
  drawProductLeftColumn(ctx, { product, numero, total, categoria, siteUrl, canal, showPricesOnCards });

  const isSpecial = Boolean(product.isChampion) || numero === total;

  // Modo Foto HD com Ken Burns
  ctx.fillStyle = '#050911';
  roundRect(ctx, BEZEL_X, BEZEL_Y, BEZEL_W, BEZEL_H, BEZEL_R);
  ctx.fill();

  ctx.save();
  roundRect(ctx, BEZEL_X + 4, BEZEL_Y + 4, BEZEL_W - 8, BEZEL_H - 8, BEZEL_R - 4);
  ctx.clip();

  const innerGrad = ctx.createLinearGradient(BEZEL_X, BEZEL_Y, BEZEL_X, BEZEL_Y + BEZEL_H);
  innerGrad.addColorStop(0, '#0f172a');
  innerGrad.addColorStop(1, '#050911');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(BEZEL_X, BEZEL_Y, BEZEL_W, BEZEL_H);

  ctx.fillStyle = ORANGE;
  roundRect(ctx, BEZEL_X + 54, BEZEL_Y + 38, BEZEL_W - 108, 44, 22);
  ctx.fill();
  ctx.font = '800 18px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.fillText(`OFERTA VERIFICADA #${numero}`, BEZEL_X + BEZEL_W / 2, BEZEL_Y + 67);
  ctx.textAlign = 'left';

  ctx.fillStyle = WHITE;
  roundRect(ctx, PHOTO_BOX_X, PHOTO_BOX_Y, PHOTO_BOX_W, PHOTO_BOX_H, 20);
  ctx.fill();

  if (product._img) {
    ctx.save();
    roundRect(ctx, PHOTO_BOX_X + 12, PHOTO_BOX_Y + 12, PHOTO_BOX_W - 24, PHOTO_BOX_H - 24, 14);
    ctx.clip();
    const zoom = 1.0 + (progress || 0) * 0.06;
    const baseScale = Math.min((PHOTO_BOX_W - 36) / product._img.width, (PHOTO_BOX_H - 36) / product._img.height);
    const iw = product._img.width * baseScale * zoom;
    const ih = product._img.height * baseScale * zoom;
    ctx.drawImage(product._img, PHOTO_BOX_X + (PHOTO_BOX_W - iw) / 2, PHOTO_BOX_Y + (PHOTO_BOX_H - ih) / 2, iw, ih);
    ctx.restore();
  }

  ctx.fillStyle = WHITE;
  roundRect(ctx, BEZEL_X + 54, BEZEL_Y + 802, BEZEL_W - 108, 52, 26);
  ctx.fill();
  ctx.font = '800 19px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.fillText(`LINK Nº ${numero} NA DESCRIÇÃO`, BEZEL_X + BEZEL_W / 2, BEZEL_Y + 835);
  ctx.textAlign = 'left';
  ctx.restore();

  ctx.strokeStyle = isSpecial ? AMBER : ORANGE; ctx.lineWidth = 5;
  roundRect(ctx, BEZEL_X, BEZEL_Y, BEZEL_W, BEZEL_H, BEZEL_R);
  ctx.stroke();
  return canvas;
}

export async function renderOutroCanvas(canal, siteUrl, logoImg = null, total = 10) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawStudioBackground(ctx);

  drawCircularLogo(ctx, logoImg, W / 2, 185, 220, true);

  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 5;
  ctx.font = '900 66px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.fillText('QUAL FOI O SEU FAVORITO?', W / 2, 378);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  ctx.font = '600 32px sans-serif';
  ctx.fillStyle = AMBER;
  ctx.fillText(`Todos os ${total} links oficiais estão na descrição e no comentário fixado!`, W / 2, 438);

  const domain = cleanDomain(siteUrl, canal);
  ctx.font = '800 34px sans-serif';
  const pillW = Math.min(1120, Math.max(820, ctx.measureText(domain).width + 130));
  ctx.fillStyle = ORANGE;
  roundRect(ctx, W / 2 - pillW / 2, 482, pillW, 78, 39);
  ctx.fill();
  ctx.strokeStyle = '#fed7aa'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.fillText(domain, W / 2, 533);

  const actions = [
    { accent: '#3b82f6', badge: 'PASSO 1', title: 'DEIXE O LIKE', sub: 'Curta o vídeo para apoiar o canal' },
    { accent: '#fbbf24', badge: 'PASSO 2', title: 'COMENTE', sub: 'Diga o número do seu favorito!' },
    { accent: '#ef4444', badge: 'PASSO 3', title: 'INSCREVA-SE', sub: 'Siga o canal e ative o sininho!' },
  ];

  const cw = 520, ch = 260, gap = 46;
  const sx = (W - (cw * 3 + gap * 2)) / 2;
  const cy = 626;

  actions.forEach((a, i) => {
    const x = sx + i * (cw + gap);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    roundRect(ctx, x, cy, cw, ch, 24);
    ctx.fill();
    ctx.strokeStyle = a.accent; ctx.lineWidth = 3.5; ctx.stroke();

    ctx.fillStyle = a.accent;
    roundRect(ctx, x + cw / 2 - 75, cy + 28, 150, 38, 19);
    ctx.fill();
    ctx.font = '800 18px sans-serif';
    ctx.fillStyle = i === 1 ? '#0f172a' : WHITE;
    ctx.fillText(a.badge, x + cw / 2, cy + 53);

    ctx.font = '900 40px sans-serif';
    ctx.fillStyle = WHITE;
    ctx.fillText(a.title, x + cw / 2, cy + 142);

    ctx.font = '600 24px sans-serif';
    ctx.fillStyle = SLATE_LIGHT;
    ctx.fillText(a.sub, x + cw / 2, cy + 196);
  });

  ctx.font = '700 25px sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText(`Até o próximo vídeo no ${canal || 'Achadinhos do Dia'}!`, W / 2, 976);
  ctx.textAlign = 'left';
  return canvas;
}

function selectThumbnailHeroProduct(products) {
  const withImg = (products || []).filter((p) => p && p._img);
  if (withImg.length === 0) return products?.[0] || null;

  const qualityPool = withImg.filter(
    (p) => (Number(p.price) || 0) >= 12 && !/gancho|cola|adesivo/i.test(p.name || '')
  );
  const pool = qualityPool.length > 0 ? qualityPool : withImg;
  return [...pool].sort((a, b) => (Number(b.sales) || 0) - (Number(a.sales) || 0))[0] || withImg[0];
}

function extractShortThumbCategory(categoria) {
  const cleaned = stripEmojis(categoria || 'ACHADINHOS')
    .replace(/^\s*(?:top\s+)?\d+\s*/i, '')
    .replace(/\b(?:melhores|super|imperd[ií]veis|virais|achadinhos|ofertas|rel[aâ]mpago|da|na|do|de|shopee|que|valem|a|pena|facilitam|vida)\b/gi, ' ')
    .replace(/[&\-–—:|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = (cleaned || 'ACHADINHOS').split(/\s+/).filter(Boolean).slice(0, 3);
  return words.join(' ').toUpperCase();
}

function drawStrokedWrappedLines(ctx, text, x, startY, maxWidth, lineHeight, maxLines, strokeWidth = 8) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);

  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#09090B';
  ctx.lineWidth = strokeWidth;
  lines.forEach((ln, idx) => {
    const y = startY + idx * lineHeight;
    ctx.strokeText(ln, x, y);
    ctx.fillText(ln, x, y);
  });
  return startY + lines.length * lineHeight;
}

function renderThumbnailCanvas(products, categoria, logoImg) {
  const TW = 1280, TH = 720;
  const canvas = createCanvas(TW, TH);
  const ctx = canvas.getContext('2d');

  // 1. Fundo de alto contraste: preto profundo à esquerda + brilho radial quente atrás do produto
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, TW, TH);

  const glow = ctx.createRadialGradient(950, 360, 40, 950, 360, 560);
  glow.addColorStop(0, 'rgba(250, 204, 21, 0.92)');
  glow.addColorStop(0.45, 'rgba(255, 87, 34, 0.72)');
  glow.addColorStop(0.85, 'rgba(124, 45, 18, 0.35)');
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, TW, TH);

  // Vinheta escura na metade esquerda para máxima legibilidade do texto no celular
  const leftMask = ctx.createLinearGradient(0, 0, 700, 0);
  leftMask.addColorStop(0, 'rgba(9, 9, 11, 0.98)');
  leftMask.addColorStop(0.75, 'rgba(9, 9, 11, 0.88)');
  leftMask.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = leftMask;
  ctx.fillRect(0, 0, 720, TH);

  // 2. Produto principal gigante e limpo à direita (sem segundo círculo poluindo)
  const heroProduct = selectThumbnailHeroProduct(products);
  const heroMain = heroProduct?._img || null;
  const cardX = 660, cardY = 44, cardW = 576, cardH = 632, cardR = 32;

  if (heroMain) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetX = -6;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.clip();
    const pad = 20;
    const scale = Math.min((cardW - pad * 2) / heroMain.width, (cardH - pad * 2) / heroMain.height);
    const drawW = heroMain.width * scale;
    const drawH = heroMain.height * scale;
    ctx.drawImage(
      heroMain,
      cardX + (cardW - drawW) / 2,
      cardY + (cardH - drawH) / 2,
      drawW,
      drawH
    );
    ctx.restore();

    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 10;
    roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.stroke();
  }

  // 3. Bloco 1 (Topo): Logo discreto + Pill compacta SHOPEE
  const pillX = logoImg ? 156 : 52;
  if (logoImg) {
    drawCircularLogo(ctx, logoImg, 96, 88, 84, false);
  }
  ctx.fillStyle = '#FF5722';
  roundRect(ctx, pillX, 58, 224, 60, 30);
  ctx.fill();
  ctx.font = '900 32px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.fillText('SHOPEE', pillX + 112, 99);

  // 4. Bloco 2 (Headline gigante): TOP N + Categoria curta
  ctx.textAlign = 'left';
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;

  ctx.font = '900 132px sans-serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#09090B';
  ctx.lineWidth = 12;
  ctx.fillStyle = '#FACC15';
  const topLabel = `TOP ${products.length}`;
  ctx.strokeText(topLabel, 50, 286);
  ctx.fillText(topLabel, 50, 286);

  const catWords = extractShortThumbCategory(categoria);
  ctx.font = '900 68px sans-serif';
  ctx.fillStyle = WHITE;
  drawStrokedWrappedLines(ctx, catWords, 52, 378, 570, 78, 2, 10);
  ctx.restore();

  // 5. Bloco 3 (Badge de preço em alto contraste, legível no celular)
  const minPrice = [...products].map((p) => Number(p.price)).filter((n) => n > 0).sort((a, b) => a - b)[0];
  const priceLabel = minPrice ? `A PARTIR DE ${formatBRL(minPrice)}` : 'OFERTAS SHOPEE';
  const badgeX = 52, badgeY = 556, badgeW = 556, badgeH = 104;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#22C55E';
  roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 24);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 5;
  roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 24);
  ctx.stroke();

  ctx.font = '900 42px sans-serif';
  ctx.fillStyle = '#09090B';
  ctx.textAlign = 'center';
  ctx.fillText(priceLabel, badgeX + badgeW / 2, badgeY + 67);
  ctx.textAlign = 'left';

  return canvas;
}

// ── Compiladores FFmpeg (Cortes Rápidos + Universal yuv420p) ──────────────────

function runFFmpeg(ffmpeg, args) {
  return new Promise((res, rej) => {
    const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('close', (code) => (code === 0 ? res() : rej(new Error(`FFmpeg (${code}):\n${err.slice(-600)}`))));
  });
}

async function compileStaticScene({ ffmpeg, pngPath, outMp4Path, durationSeconds, fadeIn = false, fadeOut = false }) {
  const dur = Math.max(1, Number(durationSeconds));
  const vf = [`scale=${W}:${H}`];
  if (fadeIn) vf.push(`fade=t=in:st=0:d=0.30:color=${BG_DARK}`);
  if (fadeOut) vf.push(`fade=t=out:st=${Math.max(0, dur - 0.45).toFixed(3)}:d=0.45:color=${BG_DARK}`);
  vf.push('format=yuv420p');

  await runFFmpeg(ffmpeg, [
    '-y', '-loop', '1', '-framerate', String(FPS), '-i', pngPath,
    '-t', dur.toFixed(6),
    '-vf', vf.join(','),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
    '-r', String(FPS), '-an', outMp4Path,
  ]);
}

async function compileSiteShowcaseScene({ ffmpeg, sitePng, overlayPng, viewport, outMp4Path, durationSeconds, tmpDir }) {
  const dur = Math.max(2, Number(durationSeconds));
  const scaledSitePath = join(tmpDir, 'site_scaled_pan.png');
  const meta = await sharp(sitePng).metadata();
  const targetH = Math.max(viewport.h + 120, Math.round((meta.height * viewport.w) / meta.width));
  await sharp(sitePng).resize(viewport.w, targetH, { fit: 'fill' }).png().toFile(scaledSitePath);

  const solidBgPath = join(tmpDir, 'site_solid_bg.png');
  const bgCanvas = createCanvas(W, H);
  const bgCtx = bgCanvas.getContext('2d');
  bgCtx.fillStyle = WHITE; bgCtx.fillRect(0, 0, W, H);
  writeFileSync(solidBgPath, bgCanvas.toBuffer('image/png'));

  const scrollSpan = Math.max(1, dur - 2.0).toFixed(2);
  const maxY = Math.max(0, targetH - viewport.h);
  const filter = [
    `[1:v]crop=${viewport.w}:${viewport.h}:0:'trunc(${maxY}*min(1,max(0,(t-0.9)/${scrollSpan})))',fps=${FPS},setsar=1[sitepan]`,
    `[0:v][sitepan]overlay=${viewport.x}:${viewport.y}[base]`,
    `[base][2:v]overlay=0:0,format=yuv420p[vout]`,
  ].join(';');

  await runFFmpeg(ffmpeg, [
    '-y',
    '-loop', '1', '-framerate', String(FPS), '-i', solidBgPath,
    '-loop', '1', '-framerate', String(FPS), '-i', scaledSitePath,
    '-loop', '1', '-framerate', String(FPS), '-i', overlayPng,
    '-filter_complex', filter, '-map', '[vout]',
    '-t', dur.toFixed(6),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
    '-r', String(FPS), '-an', outMp4Path,
  ]);
}

async function compileSellerVideoScene({ ffmpeg, studioBgPath: _studioBgPath, sellerVideoPath, overlayPngPath, outMp4Path, durationSeconds }) {
  const dur = Math.max(1, Number(durationSeconds));

  // Vídeo em tela cheia 1920x1080 (fundo ambiente desfocado + vídeo nítido centralizado + anúncio no rodapé)
  const filter = [
    `[0:v]fps=${FPS},setsar=1,split=2[vbg][vfg]`,
    `[vbg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=22:4,eq=brightness=-0.16[vblur]`,
    `[vfg]scale=${W}:${H}:force_original_aspect_ratio=decrease[vfit]`,
    `[vblur][vfit]overlay=(W-w)/2:(H-h)/2[vid]`,
    `[vid][1:v]overlay=0:0,format=yuv420p[vout]`,
  ].join(';');

  await runFFmpeg(ffmpeg, [
    '-y',
    '-stream_loop', '-1', '-i', sellerVideoPath,
    '-loop', '1', '-framerate', String(FPS), '-i', overlayPngPath,
    '-filter_complex', filter, '-map', '[vout]',
    '-t', dur.toFixed(6),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
    '-r', String(FPS), '-an', outMp4Path,
  ]);
}

async function compilePhotoKenBurnsScene({ ffmpeg, product, numero, total, categoria, siteUrl, canal, logoImg, outMp4Path, durationSeconds, tmpDir, showPricesOnCards = true }) {
  const dur = Math.max(1, Number(durationSeconds));
  if (!product._img) {
    const fallbackCanvas = await renderProductCanvas(product, numero, 0, { total, categoria, siteUrl, canal, logoImg, transparentBezel: false, showPricesOnCards });
    const pngPath = join(tmpDir, `scene_prod_${numero}_fallback.png`);
    writeFileSync(pngPath, fallbackCanvas.toBuffer('image/png'));
    await compileStaticScene({ ffmpeg, pngPath, outMp4Path, durationSeconds: dur });
    return;
  }

  const bgCanvas = await renderProductCanvas(product, numero, 0, { total, categoria, siteUrl, canal, logoImg, transparentBezel: false, showPricesOnCards });
  const bgCtx = bgCanvas.getContext('2d');
  const padX = PHOTO_BOX_X + 12, padY = PHOTO_BOX_Y + 12, boxW = PHOTO_BOX_W - 24, boxH = PHOTO_BOX_H - 24;

  bgCtx.save();
  bgCtx.globalCompositeOperation = 'destination-out';
  roundRect(bgCtx, padX, padY, boxW, boxH, 14);
  bgCtx.fill();
  bgCtx.restore();

  const overlayPath = join(tmpDir, `photo_overlay_${numero}.png`);
  writeFileSync(overlayPath, bgCanvas.toBuffer('image/png'));

  const hiW = boxW * 2, hiH = boxH * 2;
  const hiCanvas = createCanvas(hiW, hiH);
  const hiCtx = hiCanvas.getContext('2d');
  hiCtx.fillStyle = WHITE; hiCtx.fillRect(0, 0, hiW, hiH);
  const baseScale = Math.min((hiW - 36) / product._img.width, (hiH - 36) / product._img.height);
  const iw = product._img.width * baseScale, ih = product._img.height * baseScale;
  hiCtx.drawImage(product._img, (hiW - iw) / 2, (hiH - ih) / 2, iw, ih);
  const prodImgPath = join(tmpDir, `photo_hi_${numero}.png`);
  writeFileSync(prodImgPath, hiCanvas.toBuffer('image/png'));

  const whiteCanvas = createCanvas(W, H);
  const wCtx = whiteCanvas.getContext('2d');
  wCtx.fillStyle = WHITE; wCtx.fillRect(padX - 4, padY - 4, boxW + 8, boxH + 8);
  const whiteBasePath = join(tmpDir, `photo_white_${numero}.png`);
  writeFileSync(whiteBasePath, whiteCanvas.toBuffer('image/png'));

  const totalFrames = Math.max(30, Math.round(dur * FPS));
  const filter = [
    `[1:v]zoompan=z='1+0.06*(on/${totalFrames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${boxW}x${boxH}:fps=${FPS}[pzoom]`,
    `[0:v][pzoom]overlay=${padX}:${padY}[pframe]`,
    `[pframe][2:v]overlay=0:0,format=yuv420p[vout]`,
  ].join(';');

  await runFFmpeg(ffmpeg, [
    '-y',
    '-loop', '1', '-framerate', String(FPS), '-i', whiteBasePath,
    '-i', prodImgPath,
    '-loop', '1', '-framerate', String(FPS), '-i', overlayPath,
    '-filter_complex', filter, '-map', '[vout]',
    '-t', dur.toFixed(6),
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
    '-r', String(FPS), '-an', outMp4Path,
  ]);
}

// ── Pipeline Principal 16:9 ───────────────────────────────────────────────────

function buildSceneScripts({ products, categoria, canal, customScriptTexts, includeSiteShowcase, siteShowcaseText }) {
  const n = products.length;
  const siteShowcaseLine =
    (typeof siteShowcaseText === 'string' && siteShowcaseText.trim()) ||
    `Antes de abrir o nosso top ${n}, deixa eu te mostrar rapidinho o nosso site, o ${canal}! Lá você encontra milhares de ofertas verificadas todos os dias, ofertas relâmpago ao vivo com filtro de preço e ordenação, as categorias mais buscadas da semana e até comparação de preço entre a Shopee e o Mercado Livre, sempre com link oficial e compra segura. O link do site tá aqui na descrição!`;

  if (Array.isArray(customScriptTexts)) {
    if (includeSiteShowcase && customScriptTexts.length === n + 3) {
      return customScriptTexts.map((text, idx) => ({
        text,
        style: idx === 0 || idx === n + 1 ? SPEECH_STYLES.wow : idx === customScriptTexts.length - 1 ? SPEECH_STYLES.cta : SPEECH_STYLES.base,
      }));
    }
    if (customScriptTexts.length === n + 2) {
      const items = [
        { text: customScriptTexts[0], style: SPEECH_STYLES.wow },
        ...(includeSiteShowcase ? [{ text: siteShowcaseLine, style: SPEECH_STYLES.base }] : []),
        ...customScriptTexts.slice(1, n + 1).map((text, i) => ({
          text,
          style: i === 0 || i === n - 1 ? SPEECH_STYLES.wow : SPEECH_STYLES.base,
        })),
        { text: customScriptTexts[n + 1], style: SPEECH_STYLES.cta },
      ];
      return items;
    }
  }

  // Fallback conversacional natural brasileiro (escala para qualquer quantidade N!)
  const minPrice = [...products].map((p) => Number(p.price)).filter((v) => v > 0).sort((a, b) => a - b)[0];
  const priceHook = minPrice ? `gastando a partir de ${formatBRL(minPrice)}` : 'com ótimo custo-benefício';
  const midIdx = n >= 8 ? Math.ceil(n / 2) : -1;

  const list = [
    {
      style: SPEECH_STYLES.wow,
      text: `Olha só esses ${n} achadinhos de ${stripEmojis(categoria || 'destaque')} testados em vídeo na Shopee, ${priceHook}, pra você economizar de verdade e facilitar o dia a dia! Fica comigo até o número ${n} porque o último é o mais impressionante!`,
    },
  ];

  if (includeSiteShowcase) {
    list.push({ style: SPEECH_STYLES.base, text: siteShowcaseLine });
  }

  const openers = [
    (s) => `Abrindo a lista com o ${s}.`,
    (s) => `Logo na sequência, vale reparar no ${s}.`,
    (s) => `Partindo pro terceiro modelo, temos o ${s}.`,
    (s) => `Já quem busca outra proposta vai curtir o ${s}.`,
    (s) => `Chegando na metade, dá atenção pro ${s}.`,
    (s) => `Mudando um pouco o estilo, entra o ${s}.`,
    (s) => `Sétima escolha da seleção: ${s}.`,
    (s) => `Subindo o ritmo na reta final, conheça o ${s}.`,
    (s) => `Penúltimo destaque de hoje: ${s}.`,
    (s) => `Fechando a nossa lista com o ${s}.`,
    (s) => `Como alternativa extra, separei também o ${s}.`,
    (s) => `Mais uma opção bem procurada: ${s}.`,
  ];

  const closers = [
    'Ótima pedida pra quem quer resultado rápido sem complicação.',
    'O número certinho desse modelo aparece ali no rodapé caso queira salvar.',
    'Um detalhe simples que já faz diferença na rotina.',
    'Vale comparar esse com os próximos antes de bater o martelo.',
    'Funciona muito bem tanto pra uso próprio quanto pra presentear.',
    'Fica fácil encaixar no espaço que você já tem em casa.',
    'Boa escolha pra melhorar o ambiente sem exagerar no gasto.',
  ];

  const salesTemplates = [
    (fmt) => `Já passou de ${fmt} pedidos.`,
    (fmt) => `São mais de ${fmt} unidades vendidas.`,
    (fmt) => `Vem com forte procura, acima de ${fmt} vendas.`,
    (fmt) => `Um dos mais pedidos do tipo, com mais de ${fmt} saídas.`,
  ];

  for (let i = 0; i < n; i++) {
    const p = products[i];
    const num = i + 1;
    const shortTitle = getShortName(p.name);
    const benefit = getBenefit(p.name, i);
    const salesFmt = p.sales && p.sales > 0
      ? (p.sales >= 1000 ? `${Math.floor(p.sales / 1000)} mil` : String(p.sales))
      : null;
    const salesStr = salesFmt ? ` ${salesTemplates[i % salesTemplates.length](salesFmt)}` : '';
    const opener = num === n && n > openers.length
      ? `Fechando a nossa lista com o ${shortTitle}.`
      : openers[i % openers.length](shortTitle);
    const midRoll = num === midIdx
      ? ` Aproveita que chegamos na metade: quer ver mais achadinhos todo dia? Já se inscreve no canal e comenta qual desses ${midIdx} primeiros você mais curtiu.`
      : '';
    let closer = '';
    if (num === 1) {
      closer = ' Os links numerados ficam na descrição e o número aparece sempre no rodapé.';
    } else if (num === midIdx) {
      closer = ` O link dele está no número ${num} da descrição.`;
    } else if (num === n) {
      closer = ` Ele tá no número ${num} da descrição junto com o restante da lista.`;
    } else {
      closer = ` ${closers[i % closers.length]}`;
    }
    list.push({
      style: i === 0 || num === n || num === midIdx ? SPEECH_STYLES.wow : (p.price && p.price <= 20 ? SPEECH_STYLES.budget : SPEECH_STYLES.base),
      text: `${opener} ${benefit}${salesStr}${midRoll}${closer}`.replace(/\s+/g, ' ').trim(),
    });
  }

  list.push({
    style: SPEECH_STYLES.cta,
    text: `E aí, me conta: qual desses ${n} achadinhos ganhou o seu coração? Todos os ${n} links oficiais e numerados tão aqui na descrição e no comentário fixado, junto com o nosso site ${canal}! Se esse vídeo te ajudou, já deixa o seu like agora, comenta o número do seu favorito e se inscreve no canal ativando o sininho pra não perder os próximos achadinhos! Até o próximo vídeo!`,
  });

  return list;
}

export async function generateVideo({
  products,
  categoria,
  canal = 'Achadinhos do Dia',
  siteUrl = DEFAULT_SITE_URL,
  withAudio = true,
  withMusic = true,
  musicVolume = 0.16,
  breathSeconds = 0.14,
  showPricesOnCards = true,
  includeSiteShowcase = true,
  siteShowcaseText = null,
  voiceId = DEFAULT_GEMINI_VOICE,
  scriptTexts: customScriptTexts,
  outputPath,
  thumbnailPath,
  onProgress,
}) {
  const ffmpeg = findFFmpeg();
  const piperConfig = withAudio ? findPiper() : null;
  const emitProgress = (pct, msg) => onProgress?.(`[PROGRESS] ${Math.min(100, Math.max(0, Math.round(pct)))} | ${msg}`);

  const tmpDir = join(ROOT, `.tmp_video_frames_${Date.now()}`);
  if (existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });

  const cleanupOnAbort = () => {
    try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    process.exit(1);
  };
  process.once('SIGTERM', cleanupOnAbort);
  process.once('SIGINT', cleanupOnAbort);

  emitProgress(5, `Carregando logotipo, tela do site e mídias dos ${products.length} produtos...`);

  let logoImg = null;
  const logoPath = join(ROOT, 'public', 'logo.png');
  if (existsSync(logoPath)) {
    try { logoImg = await loadImage(logoPath); } catch {}
  }

  // Carrega imagens + vídeos reais + captura do site em paralelo
  const siteCapturePath = join(tmpDir, 'site_capture.png');
  const [capturedSite] = await Promise.all([
    includeSiteShowcase ? captureSiteScreenshot(siteUrl, siteCapturePath) : Promise.resolve(null),
    ...products.map(async (p, i) => {
      const [imgRes, vidRes] = await Promise.allSettled([
        p.imageUrl ? fetchImageWithRetry(p.imageUrl) : Promise.resolve(null),
        resolveSellerVideo(p, i, tmpDir, (m) => emitProgress(10, m)),
      ]);
      if (imgRes.status === 'fulfilled' && imgRes.value) p._img = imgRes.value;
      if (vidRes.status === 'fulfilled' && vidRes.value) p._localVideoPath = vidRes.value;
    }),
  ]);

  // Gera Thumbnail High-CTR (1280x720) automaticamente
  const finalThumbPath = thumbnailPath || outputPath.replace(/\.mp4$/i, '-thumb.png');
  try {
    const thumbCanvas = renderThumbnailCanvas(products, categoria, logoImg);
    writeFileSync(finalThumbPath, thumbCanvas.toBuffer('image/png'));
    emitProgress(15, `🖼️ Thumbnail High-CTR (1280×720) pronta`);
  } catch (err) {
    console.warn('[generate_video] Aviso ao gerar thumbnail:', err.message);
  }

  // 1. Narração humana brasileira sem pausas mortas
  const sceneScripts = buildSceneScripts({ products, categoria, canal, customScriptTexts, includeSiteShowcase, siteShowcaseText });
  const audioFiles = [];
  const sceneDurations = [];
  let voiceEngine = 'sem-audio';
  const safeBreath = Math.min(0.6, Math.max(0.06, Number(breathSeconds) || 0.14));

  if (withAudio) {
    emitProgress(18, `🎙️ Sintetizando ${sceneScripts.length} falas humanas (${voiceId})...`);
    const voiceSession = createHumanVoiceSession({
      apiKey: process.env.GEMINI_API_KEY,
      voiceId,
      ffmpegBin: ffmpeg,
      piperConfig,
    });

    for (let i = 0; i < sceneScripts.length; i++) {
      const rawWav = join(tmpDir, `raw_${i}.wav`);
      const tightWav = join(tmpDir, `tight_${i}.wav`);
      await voiceSession.synthesizeRaw(sceneScripts[i].text, rawWav, sceneScripts[i].style);
      const isLast = i === sceneScripts.length - 1;
      const { duration } = trimSilenceAndAlignFrame({
        ffmpegBin: ffmpeg,
        inWavPath: rawWav,
        outWavPath: tightWav,
        breathSeconds: isLast ? 0.45 : safeBreath,
        minDuration: 3.5,
        fps: FPS,
      });
      sceneDurations.push(duration);
      audioFiles.push(tightWav);
      const ttsPct = 18 + ((i + 1) / sceneScripts.length) * 28;
      emitProgress(ttsPct, `🎙️ Narração humana ${i + 1}/${sceneScripts.length} pronta (${duration.toFixed(1)}s)`);
    }
    voiceEngine = voiceSession.getEngineLabel();
  } else {
    for (let i = 0; i < sceneScripts.length; i++) {
      sceneDurations.push(i === 0 || i === sceneScripts.length - 1 ? 4.5 : 6.0);
    }
  }

  // Capítulos exatos
  const chapters = [];
  let cursor = 0;
  const prodStartScene = includeSiteShowcase ? 2 : 1;
  for (let i = 0; i < sceneDurations.length; i++) {
    let label = '';
    if (i === 0) label = `Introdução — Top ${products.length} ${stripEmojis(categoria || 'Achadinhos Shopee')}`;
    else if (includeSiteShowcase && i === 1) label = `Conheça o Site ${canal}`;
    else if (i === sceneDurations.length - 1) label = 'Conclusão + Site e Links Oficiais';
    else {
      const p = products[i - prodStartScene];
      label = `#${i - prodStartScene + 1} ${cleanProductTitle(p?.name).slice(0, 56)}`;
    }
    chapters.push({
      timestamp: fmtTimestamp(cursor),
      startSec: Number(cursor.toFixed(2)),
      durationSec: Number(sceneDurations[i].toFixed(2)),
      label,
    });
    cursor += sceneDurations[i];
  }
  const totalDuration = cursor;

  // 2. Fundo padrão + cenas fixas
  const studioBgCanvas = createCanvas(W, H);
  drawStudioBackground(studioBgCanvas.getContext('2d'));
  const studioBgPath = join(tmpDir, 'studio_bg.png');
  writeFileSync(studioBgPath, studioBgCanvas.toBuffer('image/png'));

  const segmentPaths = new Array(sceneDurations.length);

  emitProgress(48, '🎬 Renderizando abertura, apresentação do site e fechamento...');
  const introPng = join(tmpDir, 'scene_0_intro.png');
  writeFileSync(introPng, (await renderIntroCanvas(products, categoria, canal, siteUrl, logoImg)).toBuffer('image/png'));
  const seg0 = join(tmpDir, 'seg_0.mp4');
  await compileStaticScene({ ffmpeg, pngPath: introPng, outMp4Path: seg0, durationSeconds: sceneDurations[0], fadeIn: true, fadeOut: false });
  segmentPaths[0] = seg0;

  if (includeSiteShowcase) {
    const seg1 = join(tmpDir, 'seg_1.mp4');
    const siteOverlay = renderSiteShowcaseOverlay(siteUrl, canal, logoImg, Boolean(capturedSite));
    const siteOverlayPng = join(tmpDir, 'scene_1_site.png');
    writeFileSync(siteOverlayPng, siteOverlay.canvas.toBuffer('image/png'));
    if (capturedSite) {
      await compileSiteShowcaseScene({
        ffmpeg,
        sitePng: capturedSite,
        overlayPng: siteOverlayPng,
        viewport: siteOverlay.viewport,
        outMp4Path: seg1,
        durationSeconds: sceneDurations[1],
        tmpDir,
      });
    } else {
      await compileStaticScene({ ffmpeg, pngPath: siteOverlayPng, outMp4Path: seg1, durationSeconds: sceneDurations[1] });
    }
    segmentPaths[1] = seg1;
  }

  const lastIdx = sceneDurations.length - 1;
  const outroPng = join(tmpDir, 'scene_outro.png');
  writeFileSync(outroPng, (await renderOutroCanvas(canal, siteUrl, logoImg, products.length)).toBuffer('image/png'));
  const segLast = join(tmpDir, `seg_${lastIdx}.mp4`);
  await compileStaticScene({ ffmpeg, pngPath: outroPng, outMp4Path: segLast, durationSeconds: sceneDurations[lastIdx], fadeIn: false, fadeOut: true });
  segmentPaths[lastIdx] = segLast;

  // 3. Renderiza os N produtos em paralelo (até 4 workers simultâneos)
  emitProgress(52, `⚡ Renderizando ${products.length} produtos em paralelo (4 workers)...`);
  let nextProd = 0;
  let completedProds = 0;
  async function prodWorker() {
    while (nextProd < products.length) {
      const i = nextProd++;
      const prod = products[i];
      const sceneIdx = prodStartScene + i;
      const dur = sceneDurations[sceneIdx];
      const segMp4 = join(tmpDir, `seg_${sceneIdx}.mp4`);
      let compiled = false;

      if (prod._localVideoPath && existsSync(prod._localVideoPath)) {
        try {
          const overlayCanvas = await renderProductCanvas(prod, i + 1, 0, {
            total: products.length,
            categoria,
            siteUrl,
            canal,
            logoImg,
            transparentBezel: true,
            showPricesOnCards,
          });
          const overlayPng = join(tmpDir, `overlay_${i + 1}.png`);
          writeFileSync(overlayPng, overlayCanvas.toBuffer('image/png'));
          await compileSellerVideoScene({
            ffmpeg,
            studioBgPath,
            sellerVideoPath: prod._localVideoPath,
            overlayPngPath: overlayPng,
            outMp4Path: segMp4,
            durationSeconds: dur,
          });
          compiled = true;
        } catch (vidErr) {
          console.warn(`[generate_video] Vídeo #${i + 1} falhou, usando foto HD:`, vidErr.message);
        }
      }

      if (!compiled) {
        await compilePhotoKenBurnsScene({
          ffmpeg,
          product: prod,
          numero: i + 1,
          total: products.length,
          categoria,
          siteUrl,
          canal,
          logoImg,
          outMp4Path: segMp4,
          durationSeconds: dur,
          tmpDir,
          showPricesOnCards,
        });
      }
      segmentPaths[sceneIdx] = segMp4;
      completedProds++;
      const prodPct = 52 + (completedProds / products.length) * 40;
      emitProgress(prodPct, `✅ Produto #${completedProds}/${products.length} renderizado`);
    }
  }
  const workerCount = Math.min(4, Math.max(1, products.length));
  await Promise.all(Array.from({ length: workerCount }, () => prodWorker()));

  // 4. Concatenação e mixagem final (narração -16 LUFS + lo-fi ducking)
  emitProgress(94, '🎞️ Unindo cenas sem pausas e mixando trilha lo-fi...');
  const videoListTxt = join(tmpDir, 'video_list.txt');
  writeFileSync(videoListTxt, segmentPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'), 'utf-8');
  const mergedVideoPath = join(tmpDir, 'merged_video.mp4');
  execSync(`"${ffmpeg}" -y -f concat -safe 0 -i "${videoListTxt}" -c copy "${mergedVideoPath}"`, { stdio: 'ignore' });

  let fullAudioPath = null;
  if (audioFiles.length > 0) {
    const audioListTxt = join(tmpDir, 'audio_list.txt');
    writeFileSync(audioListTxt, audioFiles.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'), 'utf-8');
    fullAudioPath = join(tmpDir, 'full_audio.wav');
    execSync(`"${ffmpeg}" -y -f concat -safe 0 -i "${audioListTxt}" -c copy "${fullAudioPath}"`, { stdio: 'ignore' });
  }

  const musicPath = withMusic ? findBackgroundMusic(ROOT) : null;
  const args = ['-y', '-i', mergedVideoPath];
  let nextInput = 1;
  let voiceIdx = null;
  let musicIdx = null;
  if (fullAudioPath && existsSync(fullAudioPath)) { args.push('-i', fullAudioPath); voiceIdx = nextInput++; }
  if (musicPath) { args.push('-stream_loop', '-1', '-i', musicPath); musicIdx = nextInput++; }

  const safeMusicVol = Math.min(0.45, Math.max(0.05, Number(musicVolume) || 0.16));
  const audioMix = buildAudioMixGraph({ voiceIdx, musicIdx, duration: totalDuration, musicVolume: safeMusicVol });
  if (audioMix) {
    args.push('-filter_complex', audioMix.graph, '-map', '0:v', '-map', audioMix.label);
    args.push('-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', outputPath);
  } else {
    args.push('-c:v', 'copy', '-an', '-movflags', '+faststart', outputPath);
  }
  await runFFmpeg(ffmpeg, args);

  // Salva metadados (.meta.json) para o painel admin ler capítulos, thumbnail e duração exata
  const metaPath = `${outputPath}.meta.json`;
  const meta = {
    outputPath,
    thumbnailPath: existsSync(finalThumbPath) ? finalThumbPath : null,
    voiceEngine,
    productCount: products.length,
    includeSiteShowcase,
    totalDurationSec: Number(totalDuration.toFixed(2)),
    totalDurationFormatted: fmtTimestamp(totalDuration),
    chapters,
  };
  writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf-8');

  process.off('SIGTERM', cleanupOnAbort);
  process.off('SIGINT', cleanupOnAbort);
  try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}

  emitProgress(100, `✅ Vídeo 16:9 Pro gerado (${meta.totalDurationFormatted}, ${voiceEngine})`);
  return meta;
}

// ── Execução CLI ──────────────────────────────────────────────────────────────
if (process.argv[1]?.endsWith('generate_video.mjs')) {
  const args = process.argv.slice(2);
  const get = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };

  const inputJson = get('--input');
  let products = [];
  let categoria = 'Achadinhos da Shopee';
  let slug = 'video-' + Date.now();
  let siteUrl = DEFAULT_SITE_URL;
  let canal = 'Achadinhos do Dia';
  let withAudio = !args.includes('--no-audio');
  let withMusic = true;
  let musicVolume = 0.16;
  let breathSeconds = 0.14;
  let showPricesOnCards = true;
  let includeSiteShowcase = true;
  let siteShowcaseText = null;
  let voiceId = DEFAULT_GEMINI_VOICE;
  let scriptTexts = null;

  if (inputJson && existsSync(inputJson)) {
    const payload = JSON.parse(readFileSync(inputJson, 'utf-8'));
    products = payload.products || [];
    categoria = payload.categoria || categoria;
    slug = payload.slug || slug;
    siteUrl = payload.siteUrl || siteUrl;
    canal = payload.canal || canal;
    if (payload.withAudio !== undefined) withAudio = payload.withAudio;
    if (payload.withMusic !== undefined) withMusic = Boolean(payload.withMusic);
    if (payload.musicVolume !== undefined) musicVolume = Number(payload.musicVolume);
    if (payload.breathSeconds !== undefined) breathSeconds = Number(payload.breathSeconds);
    if (payload.showPricesOnCards !== undefined) showPricesOnCards = Boolean(payload.showPricesOnCards);
    if (payload.includeSiteShowcase !== undefined) includeSiteShowcase = Boolean(payload.includeSiteShowcase);
    if (payload.siteShowcaseText) siteShowcaseText = payload.siteShowcaseText;
    if (payload.voiceId) voiceId = payload.voiceId;
    if (payload.scriptTexts) scriptTexts = payload.scriptTexts;
  } else {
    slug = get('--slug') || 'top-achadinhos';
    const n = parseInt(get('--n') || '10', 10);
    categoria = get('--categoria') || 'Achadinhos da Shopee';
    const baseUrl = get('--base-url') || 'http://localhost:3000';
    const res = await fetch(`${baseUrl}/api/products?q=${encodeURIComponent(categoria)}&limit=${n}`);
    const data = await res.json();
    products = (data.products || data || []).slice(0, n);
  }

  const outFile = get('--out') || resolve(ROOT, `public/videos/${slug}.mp4`);
  mkdirSync(resolve(ROOT, 'public/videos'), { recursive: true });

  await generateVideo({
    products,
    categoria,
    canal,
    siteUrl,
    withAudio,
    withMusic,
    musicVolume,
    breathSeconds,
    showPricesOnCards,
    includeSiteShowcase,
    siteShowcaseText,
    voiceId,
    scriptTexts,
    outputPath: outFile,
    onProgress: (m) => console.log(' >', m),
  });

  console.log(`\n🎉 Vídeo pronto: ${outFile}`);
}
