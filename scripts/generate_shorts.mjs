/**
 * 🎬 GERADOR DE VÍDEO VERTICAL SHORTS / REELS / TIKTOK (9:16 - 1080x1920)
 * Especializado em achadinhos virais da Shopee com a voz Antonio Neural (TechZone)
 */

import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { execSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { join, resolve, sep } from 'path';
import { fileURLToPath } from 'url';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import { findBackgroundMusic, buildAudioMixGraph } from './background_music.mjs';
import { createHumanVoiceSession, trimSilenceAndAlignFrame, SPEECH_STYLES } from './tts_gemini_human.mjs';
import {
  buildShortsCutPlan,
  buildFullScreenSegmentFilter,
  buildOriginalMetadataArgs,
  parseCropDetectOutput,
} from './shorts_editor.mjs';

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

// ── Caminhos e Configuração ────────────────────────────────────────────────────
const localAppData = process.env.LOCALAPPDATA || '';
const userProfile = process.env.USERPROFILE || '';

const FFMPEG_PATHS = [
  process.env.FFMPEG_PATH,
  'ffmpeg',
  localAppData ? join(localAppData, 'Microsoft/WinGet/Links/ffmpeg.exe') : null,
  ffmpegInstaller?.path,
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

export function findFFmpeg() {
  for (const p of FFMPEG_PATHS) {
    try {
      execSync(`"${p}" -version`, { stdio: 'ignore' });
      return p;
    } catch {}
  }
  throw new Error('FFmpeg não encontrado.');
}

export function findFFprobe() {
  const probeCandidates = [
    process.env.FFPROBE_PATH,
    ffprobeInstaller?.path,
    'ffprobe',
    localAppData ? join(localAppData, 'Microsoft/WinGet/Links/ffprobe.exe') : null,
  ].filter(Boolean);

  for (const p of probeCandidates) {
    try {
      execSync(`"${p}" -version`, { stdio: 'ignore' });
      return p;
    } catch {}
  }
  return null;
}

export function findPiper() {
  for (const p of PIPER_PATHS) {
    try {
      execSync(`"${p}" --help`, { stdio: 'ignore' });
      if (existsSync(PIPER_MODEL_PATH)) {
        return { bin: p, model: PIPER_MODEL_PATH };
      }
    } catch {}
  }
  return null;
}

// ── Constantes do Shorts ───────────────────────────────────────────────────────
const W = 1080;
const H = 1920;
const FPS = 30;

const BG_COLOR      = '#0b0c10';
const ORANGE        = '#FF5722';
const ORANGE_GRAD   = '#FF7A00';
const WHITE         = '#FFFFFF';
const MUTED         = '#94A3B8';
const STAR_GOLD     = '#F59E0B';

export const PLATFORM_SAFE_ZONES = {
  youtube_shorts: {
    id: 'youtube_shorts',
    label: 'YouTube Shorts',
    badgeY: 84,
    footerStartY: 1390,
    ctaY: 1692,
    infoX: 72,
    rightInset: 72,
    maxDuration: 60,
    ctaText: 'LINK OFICIAL NO 1º COMENTÁRIO E NO SITE',
    endCtaButton: 'CLIQUE NO SITE OU 1º COMENTÁRIO',
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    badgeY: 150,
    footerStartY: 1245,
    ctaY: 1525,
    infoX: 64,
    rightInset: 168,
    maxDuration: 180,
    ctaText: 'LINK OFICIAL NA BIO E NO SITE',
    endCtaButton: 'CLIQUE NO LINK DA BIO OU SITE',
  },
  kwai: {
    id: 'kwai',
    label: 'Kwai',
    badgeY: 130,
    footerStartY: 1275,
    ctaY: 1555,
    infoX: 64,
    rightInset: 152,
    maxDuration: 60,
    ctaText: 'LINK OFICIAL NO PERFIL E NO SITE',
    endCtaButton: 'CLIQUE NO LINK DO PERFIL OU SITE',
  },
};

export function resolvePlatformSafeZone(platform) {
  const key = String(platform || 'youtube_shorts').toLowerCase().trim();
  return PLATFORM_SAFE_ZONES[key] || PLATFORM_SAFE_ZONES.youtube_shorts;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

async function fetchImageWithRetry(url, maxRetries = 3) {
  if (!url || typeof url !== 'string' || !url.startsWith('http')) {
    throw new Error('URL de imagem inválida: ' + url);
  }

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          'Referer': 'https://shopee.com.br/',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const arr = await res.arrayBuffer();
      const rawBuf = Buffer.from(arr);

      const pngBuf = await sharp(rawBuf)
        .resize(1080, 1080, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();

      return await loadImage(pngBuf);
    } catch (err) {
      if (attempt === maxRetries) throw err;
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
}

function getWavDuration(filePath) {
  if (!existsSync(filePath)) return 0;
  const buf = readFileSync(filePath);
  if (buf.length < 44) return 0;
  const byteRate = buf.readUInt32LE(28);
  const dataSize = buf.length - 44;
  return byteRate > 0 ? dataSize / byteRate : 0;
}

function formatSpokenPrice(price) {
  if (!price) return 'preço promocional';
  const num = Number(price);
  const intPart = Math.floor(num);
  const centPart = Math.round((num - intPart) * 100);

  if (centPart > 0) {
    return `${intPart} reais e ${centPart} centavos`;
  }
  return `${intPart} reais`;
}

function sanitizeForTTS(text) {
  let clean = (text || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}]/gu, '')
    .replace(/[\uD800-\uDFFF]/g, '')
    .replace(/[#*_~`]/g, '')
    .replace(/fale (exatamente o texto a seguir )?em portugu[eê]s do brasil[^:\n]*[:\n]+\s*/gi, '')
    .replace(/\b(narração|locutor|apresentador|abertura|encerramento|cena|visual|áudio|edição)\s*:\s*/gi, '')
    .replace(/\b1º\b/g, 'primeiro')
    .replace(/\bnº\b/gi, 'número')
    .replace(/\bUSB\b/gi, 'U S B')
    .replace(/\bLED\b/gi, 'léd')
    .replace(/\bWi-?Fi\b/gi, 'uai-fái')
    .replace(/\bBluetooth\b/gi, 'blutúf')
    .replace(/\bdesign\b/gi, 'dizáin')
    .replace(/\bhall\b/gi, 'ról')
    .replace(/\bcloset\b/gi, 'clôzet')
    .replace(/\bair\s*fryer\b/gi, 'ér fráier')
    .replace(/\bskincare\b/gi, 'cuidados com a pele')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean && !/[.!?…]$/.test(clean)) {
    clean += '.';
  }
  return clean;
}

function getBenefit(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('tênis') || n.includes('tenis')) return 'Super macio e perfeito para usar no dia a dia sem cansar os pés.';
  if (n.includes('sandália') || n.includes('sandalia')) return 'Muito confortável, leve e combina com qualquer ocasião.';
  if (n.includes('chinelo') || n.includes('nuvem') || n.includes('babuche')) return 'Aquela sensação gostosa de pisar nas nuvens.';
  if (n.includes('cortina') || n.includes('divisória')) return 'Você instala em poucos segundos sem furar nenhuma parede.';
  if (n.includes('organiz')) return 'Deixa qualquer gaveta ou ambiente 100% arrumado sem esforço.';
  if (n.includes('cozinha') || n.includes('panela') || n.includes('triturador')) return 'Economiza um tempo enorme no preparo das refeições.';
  if (n.includes('solar') || n.includes('pele') || n.includes('facial')) return 'Ideal para deixar sua pele linda, protegida e radiante.';
  if (n.includes('cabelo') || n.includes('escova')) return 'Prático para modelar e deixar os fios impecáveis em minutos.';
  return 'Tem uma qualidade incrível que impressiona logo de cara.';
}

function getShortName(name) {
  return sanitizeForTTS((name || '').split(' ').slice(0, 5).join(' '));
}

// ── Síntese de Voz TechZone ────────────────────────────────────────────────────

async function synthesizeWithEdgeTTS(rawText, outWavPath, ffmpegBin, voice = 'pt-BR-AntonioNeural') {
  const clean = sanitizeForTTS(rawText);
  const tmpMp3 = outWavPath.replace(/\.wav$/, `_${Date.now()}.mp3`);

  await new Promise((resolve, reject) => {
    const proc = spawn('python', ['-m', 'edge_tts', '--voice', voice, '--text', clean, '--write-media', tmpMp3], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    let errOutput = '';
    proc.stderr.on('data', (d) => { errOutput += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0 && existsSync(tmpMp3)) resolve();
      else reject(new Error(`Edge TTS falhou: ${errOutput}`));
    });
  });

  execSync(`"${ffmpegBin}" -y -i "${tmpMp3}" -ar 22050 -ac 1 "${outWavPath}"`, { stdio: 'ignore' });
  try { rmSync(tmpMp3, { force: true }); } catch {}
}

async function synthesizeText(piperConfig, rawText, outWavPath) {
  const clean = sanitizeForTTS(rawText);
  return new Promise((resolve, reject) => {
    const proc = spawn(piperConfig.bin, ['-m', piperConfig.model, '-f', outWavPath], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      stdio: ['pipe', 'ignore', 'pipe'],
    });

    let errOutput = '';
    proc.stderr.on('data', (d) => { errOutput += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0 && existsSync(outWavPath)) resolve();
      else reject(new Error(`Piper erro: ${errOutput}`));
    });

    proc.stdin.write(clean, 'utf-8');
    proc.stdin.end();
  });
}

function pcmToWav(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const chunkSize = 36 + dataSize;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(chunkSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

async function synthesizeWithGeminiTTS(text, outWavPath, apiKey) {
  const key = apiKey || process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY não configurada.');

  const clean = sanitizeForTTS(text);
  const models = ['gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts', 'gemini-3.1-flash-tts-preview'];

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  // Modelos *-tts leem literalmente o campo `text` — enviar apenas a fala limpa!
                  text: clean,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Puck',
                },
              },
            },
          },
        }),
      });

      if (!res.ok) continue;

      const data = await res.json();
      const parts = (data.candidates?.[0]?.content?.parts || []).filter((p) => p?.inlineData?.data);
      if (parts.length === 0) continue;

      const rawBuf = Buffer.concat(parts.map((p) => Buffer.from(p.inlineData.data, 'base64')));
      const mime = parts[0].inlineData.mimeType || '';

      const silenceTail = Buffer.alloc(Math.round(24000 * 0.25) * 2);
      const finalWav = mime.includes('wav') ? rawBuf : pcmToWav(Buffer.concat([rawBuf, silenceTail]), 24000, 1, 16);
      writeFileSync(outWavPath, finalWav);
      return 'gemini-tts';
    } catch {}
  }

  throw new Error('Todas as tentativas com Gemini TTS falharam');
}

async function synthesizeVoiceUnified({ text, outWavPath, ffmpegBin, piperConfig, apiKey }) {
  // 1. Tenta Gemini TTS Oficial
  try {
    await synthesizeWithGeminiTTS(text, outWavPath, apiKey);
    return 'gemini-tts';
  } catch (geminiErr) {
    // 2. Fallback para Edge TTS
    try {
      await synthesizeWithEdgeTTS(text, outWavPath, ffmpegBin, 'pt-BR-AntonioNeural');
      return 'edge-antonio';
    } catch (err) {
      if (piperConfig) {
        await synthesizeText(piperConfig, text, outWavPath);
        return 'piper-faber';
      }
      throw err;
    }
  }
}

// ── Desenho do Shorts no Canvas (1080x1920) ────────────────────────────────────

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = text.split(' ');
  let line = '';
  let lineY = y;
  let linesCount = 0;

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      linesCount++;
      if (linesCount >= maxLines) {
        ctx.fillText(line + '...', x, lineY);
        return lineY;
      }
      ctx.fillText(line, x, lineY);
      line = word;
      lineY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, lineY);
  }
  return lineY;
}

function drawStarShape(ctx, cx, cy, outerRadius, color = STAR_GOLD) {
  const innerRadius = outerRadius * 0.45;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawHookPill(ctx, label, safeZone = PLATFORM_SAFE_ZONES.youtube_shorts) {
  const cleanLabel = String(label || 'VEJA EM AÇÃO AGORA!')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .trim()
    .toUpperCase()
    .slice(0, 28) || 'VEJA EM AÇÃO AGORA!';

  const pillW = Math.min(820, Math.max(460, cleanLabel.length * 22 + 90));
  const pillH = 62;
  const pillX = (W - pillW) / 2;
  const pillY = safeZone.badgeY + 92;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  roundRect(ctx, pillX - 4, pillY - 4, pillW + 8, pillH + 8, 35);
  ctx.fill();

  ctx.fillStyle = '#EF4444';
  roundRect(ctx, pillX, pillY, pillW, pillH, 31);
  ctx.fill();

  ctx.font = '900 27px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.fillText(cleanLabel, W / 2, pillY + 40);
  ctx.textAlign = 'left';
}

function drawEndCtaCard(ctx, siteUrl, safeZone = PLATFORM_SAFE_ZONES.youtube_shorts) {
  const host = String(siteUrl || 'achadinhosdodia.com.br')
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .slice(0, 42);

  const boxX = safeZone.infoX;
  const boxW = W - safeZone.infoX - safeZone.rightInset;
  const boxH = 214;
  const boxY = Math.max(930, safeZone.footerStartY - 262);
  const centerX = boxX + boxW / 2;

  ctx.fillStyle = 'rgba(11, 12, 16, 0.94)';
  roundRect(ctx, boxX, boxY, boxW, boxH, 24);
  ctx.fill();

  ctx.strokeStyle = ORANGE;
  ctx.lineWidth = 4;
  roundRect(ctx, boxX, boxY, boxW, boxH, 24);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '900 26px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.fillText('GOSTOU? GARANTA O SEU AGORA!', centerX, boxY + 42);

  ctx.fillStyle = ORANGE;
  roundRect(ctx, boxX + 36, boxY + 58, boxW - 72, 56, 28);
  ctx.fill();

  ctx.font = '900 24px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.fillText(safeZone.endCtaButton || 'CLIQUE NO SITE OU 1º COMENTÁRIO', centerX, boxY + 95);

  ctx.fillStyle = '#EF4444';
  roundRect(ctx, boxX + 72, boxY + 126, boxW - 144, 42, 21);
  ctx.fill();

  ctx.font = '900 21px sans-serif';
  ctx.fillStyle = WHITE;
  ctx.fillText('INSCREVA-SE PARA ACHADINHOS TODO DIA', centerX, boxY + 154);

  ctx.font = '700 21px sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(host, centerX, boxY + 196);
  ctx.textAlign = 'left';
}

const STATIC_IMAGE_CUTS = [
  { zoom: 1.14, cx: 0.5, cy: 0.5, zoomDelta: 0.10 },
  { zoom: 1.24, cx: 0.5, cy: 0.42, zoomDelta: 0.06 },
  { zoom: 1.20, cx: 0.5, cy: 0.58, zoomDelta: 0.07 },
  { zoom: 1.30, cx: 0.5, cy: 0.50, zoomDelta: 0.08 },
];

/** Desenha o HUD padrão do Shorts respeitando a Safe Zone da plataforma (Shorts, TikTok, Kwai). */
function drawShortsHudBase(ctx, product, safeZone = PLATFORM_SAFE_ZONES.youtube_shorts) {
  // Scrim sutil no topo para garantir legibilidade do selo sem tampar o produto
  const topScrimH = safeZone.badgeY + 176;
  const topScrim = ctx.createLinearGradient(0, 0, 0, topScrimH);
  topScrim.addColorStop(0, 'rgba(11, 12, 16, 0.72)');
  topScrim.addColorStop(1, 'rgba(11, 12, 16, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, topScrimH);

  // Badge Superior Shopee com Logo Oficial
  const badgeY = safeZone.badgeY;
  const badgeH = 70;
  const badgeW = 760;
  const badgeX = (W - badgeW) / 2;

  ctx.fillStyle = 'rgba(255, 87, 34, 0.34)';
  roundRect(ctx, badgeX - 4, badgeY - 2, badgeW + 8, badgeH + 4, 35);
  ctx.fill();

  ctx.fillStyle = ORANGE;
  roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 35);
  ctx.fill();

  if (product._logoImg) {
    const logoSize = 50;
    const logoX = badgeX + 16;
    const logoY = badgeY + (badgeH - logoSize) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(product._logoImg, logoX, logoY, logoSize, logoSize);
    ctx.restore();

    ctx.font = '900 26px sans-serif';
    ctx.fillStyle = WHITE;
    ctx.textAlign = 'center';
    ctx.fillText(
      product.isFlashDeal ? 'OFERTA RELÂMPAGO • SÓ ATÉ HOJE' : 'ACHADINHOS DO DIA • OFERTA SHOPEE',
      W / 2 + 24,
      badgeY + 44
    );
  } else {
    ctx.font = '900 27px sans-serif';
    ctx.fillStyle = WHITE;
    ctx.textAlign = 'center';
    ctx.fillText(
      product.isFlashDeal ? 'OFERTA RELÂMPAGO SHOPEE HOJE' : 'ACHADINHO VIRAL DA SHOPEE',
      W / 2,
      badgeY + 44
    );
  }
  ctx.textAlign = 'left';

  // Scrim inferior ajustado à Safe Zone da plataforma
  const scrimTop = Math.max(1100, safeZone.footerStartY - 120);
  const scrimGrad = ctx.createLinearGradient(0, scrimTop, 0, H);
  scrimGrad.addColorStop(0, 'rgba(11, 12, 16, 0)');
  scrimGrad.addColorStop(0.22, 'rgba(11, 12, 16, 0.72)');
  scrimGrad.addColorStop(0.55, 'rgba(11, 12, 16, 0.88)');
  scrimGrad.addColorStop(1, 'rgba(11, 12, 16, 0.94)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, scrimTop, W, H - scrimTop);

  // Informações do Produto dentro da largura útil segura (evita botões laterais do TikTok/Kwai)
  const infoX = safeZone.infoX;
  const usableW = W - safeZone.infoX - safeZone.rightInset;
  let curY = safeZone.footerStartY;

  const hasRating = typeof product.ratingStar === 'number' && product.ratingStar > 0;
  const hasSales = typeof product.sales === 'number' && product.sales > 0;

  if (hasRating || hasSales) {
    let textOffsetX = infoX;
    if (hasRating) {
      drawStarShape(ctx, infoX + 14, curY - 10, 14, STAR_GOLD);
      ctx.font = 'bold 28px sans-serif';
      ctx.fillStyle = STAR_GOLD;
      ctx.fillText(product.ratingStar.toFixed(1), infoX + 36, curY);
      textOffsetX = infoX + 88;
    }
    if (hasSales) {
      const salesStr = product.sales >= 1000 ? `${Math.floor(product.sales / 1000)} mil` : `${product.sales}`;
      ctx.font = 'bold 26px sans-serif';
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(`${hasRating ? ' · ' : ''}${salesStr} vendas registradas`, textOffsetX, curY);
    }
    curY += 52;
  } else {
    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText('Seleção verificada · Achadinhos do Dia', infoX, curY);
    curY += 46;
  }

  ctx.font = '800 42px sans-serif';
  ctx.fillStyle = WHITE;
  curY = wrapText(ctx, product.name || 'Achadinho Incrível', infoX, curY, usableW, 50, 2) + 20;

  drawDiscreetPriceNote(ctx, infoX, curY + 24, Boolean(product.isFlashDeal));

  const freteY = curY + 46;
  const freteText = 'CONFIRA CUPOM E FRETE NO LINK OFICIAL';
  ctx.font = '800 18px sans-serif';
  const freteW = Math.min(usableW, Math.ceil(ctx.measureText(freteText).width) + 32);
  ctx.fillStyle = '#059669';
  roundRect(ctx, infoX, freteY, freteW, 38, 12);
  ctx.fill();
  ctx.fillStyle = WHITE;
  ctx.fillText(freteText, infoX + 16, freteY + 26);

  // CTA adaptado à Safe Zone da plataforma
  const ctaY = safeZone.ctaY;
  const ctaW = usableW;
  const ctaH = 88;

  ctx.fillStyle = 'rgba(255, 87, 34, 0.45)';
  roundRect(ctx, infoX - 4, ctaY - 4, ctaW + 8, ctaH + 8, 44);
  ctx.fill();

  ctx.fillStyle = WHITE;
  roundRect(ctx, infoX, ctaY, ctaW, ctaH, 44);
  ctx.fill();

  ctx.font = '900 26px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.fillText(safeZone.ctaText, infoX + ctaW / 2, ctaY + 54);
  ctx.textAlign = 'left';
}

export function renderShortsFrame(product, progress = 0, meta = {}) {
  const safeZone = resolvePlatformSafeZone(meta.platform || product.platform);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = BG_COLOR;
  ctx.fillRect(0, 0, W, H);

  // Modo imagem estática também renderiza em TELA CHEIA (1080x1920) com cortes focados no produto
  if (product._img) {
    const cutCount = STATIC_IMAGE_CUTS.length;
    const clampedProgress = Math.max(0, Math.min(0.9999, progress));
    const cutIdx = Math.floor(clampedProgress * cutCount);
    const localProgress = clampedProgress * cutCount - cutIdx;
    const shot = STATIC_IMAGE_CUTS[cutIdx];

    const entranceBoost = progress < 0.06 ? (1 - progress / 0.06) * 0.05 : 0;
    const zoom = shot.zoom + localProgress * shot.zoomDelta + entranceBoost;
    const coverScale = Math.max(W / product._img.width, H / product._img.height) * zoom;

    const iw = product._img.width * coverScale;
    const ih = product._img.height * coverScale;
    const ix = (W - iw) * shot.cx;
    const iy = (H - ih) * shot.cy;

    ctx.drawImage(product._img, ix, iy, iw, ih);
  }

  drawShortsHudBase(ctx, product, safeZone);

  const currentSec = progress * (meta.totalDuration || 18);
  if (currentSec <= 3.2) {
    drawHookPill(ctx, product.hookLabel, safeZone);
  } else if (meta.totalDuration && currentSec >= Math.max(3.5, meta.totalDuration - 3.2)) {
    drawEndCtaCard(ctx, meta.siteUrl, safeZone);
  }

  return canvas;
}

export function renderShortsHookOverlay(product, platform) {
  const safeZone = resolvePlatformSafeZone(platform || product.platform);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawHookPill(ctx, product.hookLabel, safeZone);
  return canvas;
}

export function renderShortsEndCtaOverlay(siteUrl, platform) {
  const safeZone = resolvePlatformSafeZone(platform);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawEndCtaCard(ctx, siteUrl, safeZone);
  return canvas;
}

/** Linha discreta que substitui o preço em destaque (preço/desconto da Shopee mudam toda hora). */
function drawDiscreetPriceNote(ctx, x, y, isFlashDeal = false) {
  ctx.font = '600 26px sans-serif';
  ctx.fillStyle = isFlashDeal ? 'rgba(253, 186, 116, 0.92)' : 'rgba(255, 255, 255, 0.72)';
  ctx.textAlign = 'left';
  ctx.fillText(
    isFlashDeal ? 'Oferta relâmpago até hoje · Preço atualizado no link' : 'Confira o preço atualizado no link',
    x,
    y
  );
}

export function renderShortsOverlay(product, platform) {
  const safeZone = resolvePlatformSafeZone(platform || product.platform);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawShortsHudBase(ctx, product, safeZone);
  return canvas;
}

export function resolveLocalPublicVideoPath(rawUrl, rootDir = ROOT) {
  if (typeof rawUrl !== 'string') return null;
  const cleanPath = rawUrl.trim().split(/[?#]/)[0];
  if (!cleanPath.startsWith('/')) return null;

  const publicDir = resolve(rootDir, 'public');
  const candidate = resolve(publicDir, cleanPath.replace(/^\/+/, ''));
  if (!candidate.startsWith(publicDir + sep)) return null;

  return existsSync(candidate) ? candidate : null;
}

// ── Pipeline Principal de Geração de Shorts ────────────────────────────────────

function inspectSourceVideo(ffmpegBin, ffprobeBin, videoPath) {
  const result = { duration: 0, width: 0, height: 0, preCrop: null };
  if (!ffprobeBin || !videoPath || !existsSync(videoPath)) return result;

  try {
    const probe = spawnSync(
      ffprobeBin,
      [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'format=duration:stream=width,height:stream_tags=rotate:stream_side_data=rotation',
        '-of', 'json',
        videoPath,
      ],
      { encoding: 'utf-8', timeout: 8000 }
    );
    if (probe.status === 0 && probe.stdout) {
      const data = JSON.parse(probe.stdout);
      const stream = data.streams?.[0] || {};
      const dur = parseFloat(data.format?.duration || '0');
      if (Number.isFinite(dur) && dur > 0) result.duration = dur;

      let w = parseInt(stream.width || '0', 10);
      let h = parseInt(stream.height || '0', 10);
      const tagRot = parseInt(stream.tags?.rotate || '0', 10);
      const sideRot = parseInt(
        (stream.side_data_list || []).find((s) => s && typeof s.rotation !== 'undefined')?.rotation || '0',
        10
      );
      const rot = Math.abs(sideRot || tagRot || 0) % 180;
      if (rot === 90 && w > 0 && h > 0) {
        [w, h] = [h, w];
      }
      result.width = w;
      result.height = h;
    }
  } catch {}

  if (result.width >= 180 && result.height >= 180) {
    try {
      const samplePoints =
        result.duration > 5
          ? [result.duration * 0.25, result.duration * 0.62]
          : [Math.max(0, result.duration * 0.35)];

      let combinedStderr = '';
      for (const t of samplePoints) {
        const detect = spawnSync(
          ffmpegBin,
          [
            '-ss', t.toFixed(2),
            '-i', videoPath,
            '-frames:v', '12',
            '-vf', 'cropdetect=limit=24:round=2:reset=0',
            '-an',
            '-f', 'null',
            '-',
          ],
          { encoding: 'utf-8', timeout: 8000 }
        );
        if (detect.stderr) combinedStderr += '\n' + detect.stderr;
      }

      result.preCrop = parseCropDetectOutput(combinedStderr, result.width, result.height);
    } catch {}
  }

  return result;
}

export async function generateShorts({
  product,
  canal = 'Achadinhos do Dia',
  siteUrl = 'https://achadinhos-do-dia-seven.vercel.app',
  platform = 'youtube_shorts',
  customScriptText,
  withAudio = true,
  withMusic = true,
  voiceId,
  outputPath,
  onProgress,
}) {
  const safeZone = resolvePlatformSafeZone(platform || product.platform);
  const ffmpeg = findFFmpeg();
  const piperConfig = withAudio ? findPiper() : null;

  const tmpDir = join(ROOT, `.tmp_shorts_frames_${Date.now()}`);
  if (existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });

  onProgress?.(`Carregando mídia do produto (preset ${safeZone.label})...`);

  if (product.localImagePath && existsSync(product.localImagePath)) {
    try {
      product._img = await loadImage(product.localImagePath);
    } catch (err) {
      console.warn('Erro ao carregar imagem local:', err.message);
    }
  } else if (product.imageUrl) {
    try {
      if (existsSync(product.imageUrl)) {
        product._img = await loadImage(product.imageUrl);
      } else {
        product._img = await fetchImageWithRetry(product.imageUrl);
      }
    } catch (err) {
      console.warn('Erro ao baixar foto:', err.message);
    }
  }

  // Carrega logo oficial do canal para o overlay se disponível
  const logoPath = join(ROOT, 'public', 'logo.png');
  if (existsSync(logoPath)) {
    try {
      product._logoImg = await loadImage(logoPath);
    } catch (err) {
      console.warn('Erro ao carregar logo oficial:', err.message);
    }
  }

  // 1. Narração estruturada (respeita customScriptText editado pelo operador)
  const shortTitle = getShortName(product.name);
  const benefit = getBenefit(product.name);

  const defaultScript = product.isFlashDeal
    ? `${shortTitle} em ação e em oferta relâmpago só até hoje na Shopee! ${benefit} Se chegou depois, o link oficial abre o produto com o preço atualizado. Quer ver mais achadinhos todo dia? Já se inscreve no canal!`
    : `Olha o ${shortTitle} resolvendo isso na prática em segundos! ${benefit} O link oficial tá no primeiro comentário fixado. Quer ver mais achadinhos todo dia? Já se inscreve no canal!`;
  const rawScript =
    (typeof customScriptText === 'string' && customScriptText.trim()) ||
    (typeof product.scriptText === 'string' && product.scriptText.trim()) ||
    defaultScript;
  const scriptText = rawScript.replace(/\[[^\]]+\]\s*/g, '').replace(/\s+/g, ' ').trim();

  let totalDuration = Math.min(safeZone.maxDuration, Number(product.durationSeconds) > 0 ? Number(product.durationSeconds) : 20.0);
  let audioPath = null;

  if (withAudio) {
    onProgress?.('🎙️ Gerando narração humana brasileira via Gemini 3.8 TTS...');
    const wavPath = join(tmpDir, 'shorts_narration.wav');
    const paddedWav = join(tmpDir, 'shorts_padded.wav');
    const voiceSession = createHumanVoiceSession({
      apiKey: product.apiKey || process.env.GEMINI_API_KEY,
      voiceId: voiceId || product.voiceId,
      ffmpegBin: ffmpeg,
      piperConfig,
    });
    await voiceSession.synthesizeRaw(scriptText, wavPath, SPEECH_STYLES.wow);
    const trimmed = trimSilenceAndAlignFrame({
      ffmpegBin: ffmpeg,
      inWavPath: wavPath,
      outWavPath: paddedWav,
      breathSeconds: 0.45,
      minDuration: Math.min(18.0, safeZone.maxDuration),
      fps: FPS,
    });
    totalDuration = Math.min(safeZone.maxDuration, trimmed.duration);
    audioPath = paddedWav;
  }

  // 2. Verificar se há vídeo autorizado (local ou vendedor) disponível
  const musicPath = withMusic ? findBackgroundMusic(ROOT) : null;
  if (musicPath) onProgress?.(`🎵 Música de fundo: ${musicPath.split(/[\\/]/).pop()}`);

  let sellerLocalPath = null;
  if (product.localVideoPath && existsSync(product.localVideoPath)) {
    sellerLocalPath = product.localVideoPath;
    onProgress?.('✅ Usando vídeo local autorizado!');
  }
  const rawSellerVideoUrl =
    !sellerLocalPath && typeof product.sellerVideoUrl === 'string' && product.sellerVideoUrl.trim()
      ? product.sellerVideoUrl.trim()
      : !sellerLocalPath && typeof product.videoUrl === 'string' && product.videoUrl.trim()
        ? product.videoUrl.trim()
        : '';

  if (rawSellerVideoUrl) {
    const localCandidate = resolveLocalPublicVideoPath(rawSellerVideoUrl, ROOT);
    if (localCandidate) {
      sellerLocalPath = localCandidate;
      onProgress?.('✅ Usando vídeo local enviado pelo operador!');
    } else if (rawSellerVideoUrl.startsWith('http://') || rawSellerVideoUrl.startsWith('https://')) {
      onProgress?.('Baixando vídeo real do vendedor da Shopee...');
      try {
        const vidRes = await fetch(rawSellerVideoUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Referer': 'https://shopee.com.br/',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(30000),
        });
        if (vidRes.ok) {
          const vPath = join(tmpDir, 'seller_source.mp4');
          const vBuf = Buffer.from(await vidRes.arrayBuffer());
          if (vBuf.length > 50000) {
            writeFileSync(vPath, vBuf);
            sellerLocalPath = vPath;
            onProgress?.('✅ Vídeo do vendedor baixado com sucesso!');
          }
        }
      } catch (err) {
        console.warn('Não foi possível baixar o vídeo do vendedor, usando imagem:', err.message);
      }
    }
  }

  if (sellerLocalPath && existsSync(sellerLocalPath)) {
    // ── MODO VÍDEO DO VENDEDOR (Tela cheia 1080x1920 + cortes focados no produto + zero metadados originais) ──
    onProgress?.('Analisando enquadramento e preparando cortes em tela cheia 9:16...');
    const overlayPath = join(tmpDir, 'shorts_overlay.png');
    const hookOverlayPath = join(tmpDir, 'shorts_hook.png');
    const endCtaOverlayPath = join(tmpDir, 'shorts_end_cta.png');

    writeFileSync(overlayPath, renderShortsOverlay(product, safeZone.id).toBuffer('image/png'));
    writeFileSync(hookOverlayPath, renderShortsHookOverlay(product, safeZone.id).toBuffer('image/png'));
    writeFileSync(endCtaOverlayPath, renderShortsEndCtaOverlay(siteUrl, safeZone.id).toBuffer('image/png'));

    const ffprobe = findFFprobe();
    const sourceInfo = inspectSourceVideo(ffmpeg, ffprobe, sellerLocalPath);
    const segments = buildShortsCutPlan({
      sourceDuration: sourceInfo.duration,
      targetDuration: totalDuration,
    });

    const ctaStart = Math.max(3.5, totalDuration - 3.2).toFixed(2);
    const filterComplex = [];
    const ffmpegArgs = ['-y'];
    let overlayBaseIdx = 1;

    if (segments && segments.length > 0) {
      onProgress?.(`Editando ${segments.length} cortes dinâmicos em tela cheia focados no produto...`);
      segments.forEach((seg, idx) => {
        ffmpegArgs.push('-ss', String(seg.sourceStart), '-t', String(seg.readDuration), '-i', sellerLocalPath);
        filterComplex.push(
          buildFullScreenSegmentFilter({
            inputIndex: idx,
            outLabel: `seg${idx}`,
            width: W,
            height: H,
            fps: FPS,
            zoom: seg.zoom,
            cx: seg.cx,
            cy: seg.cy,
            speed: seg.speed,
            preCrop: sourceInfo.preCrop,
          })
        );
      });
      const concatInputs = segments.map((_, idx) => `[seg${idx}]`).join('');
      filterComplex.push(
        `${concatInputs}concat=n=${segments.length}:v=1:a=0,trim=duration=${totalDuration.toFixed(3)},setpts=PTS-STARTPTS[vid_full]`
      );
      overlayBaseIdx = segments.length;
    } else {
      onProgress?.('Ajustando vídeo em tela cheia 9:16 com foco no produto...');
      ffmpegArgs.push('-stream_loop', '-1', '-i', sellerLocalPath);
      filterComplex.push(
        buildFullScreenSegmentFilter({
          inputIndex: 0,
          outLabel: 'vid_full',
          width: W,
          height: H,
          fps: FPS,
          zoom: 1.14,
          cx: 0.5,
          cy: 0.5,
          speed: 1.04,
          preCrop: sourceInfo.preCrop,
        })
      );
      overlayBaseIdx = 1;
    }

    ffmpegArgs.push(
      '-loop', '1', '-i', overlayPath,
      '-loop', '1', '-i', hookOverlayPath,
      '-loop', '1', '-i', endCtaOverlayPath
    );

    filterComplex.push(
      `[vid_full][${overlayBaseIdx}:v]overlay=0:0[with_base]`,
      `[with_base][${overlayBaseIdx + 1}:v]overlay=0:0:enable='between(t,0,2.6)'[with_hook]`,
      `[with_hook][${overlayBaseIdx + 2}:v]overlay=0:0:enable='gte(t,${ctaStart})'[vout]`
    );

    let nextInput = overlayBaseIdx + 3;
    let voiceIdx = null;
    let musicIdx = null;
    if (audioPath && existsSync(audioPath)) {
      ffmpegArgs.push('-i', audioPath);
      voiceIdx = nextInput++;
    }
    if (musicPath) {
      ffmpegArgs.push('-stream_loop', '-1', '-i', musicPath);
      musicIdx = nextInput++;
    }

    const audioMix = buildAudioMixGraph({ voiceIdx, musicIdx, duration: totalDuration });
    if (audioMix) filterComplex.push(audioMix.graph);

    ffmpegArgs.push(
      '-filter_complex', filterComplex.join(';'),
      '-map', '[vout]',
      '-r', String(FPS),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-threads', '0',
      '-crf', '21',
      '-pix_fmt', 'yuv420p',
      '-t', String(totalDuration.toFixed(3)),
    );

    if (audioMix) {
      ffmpegArgs.push(
        '-map', audioMix.label,
        '-c:a', 'aac',
        '-b:a', '192k',
        '-shortest'
      );
    }

    ffmpegArgs.push(
      ...buildOriginalMetadataArgs({
        title: shortTitle || product.name,
        artist: canal,
        hasAudio: Boolean(audioMix),
      }),
      outputPath
    );

    await new Promise((resolve, reject) => {
      const proc = spawn(ffmpeg, ffmpegArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
      let errOutput = '';
      proc.stderr.on('data', (d) => { errOutput += d.toString(); });
      proc.on('close', (code) => {
        if (code === 0 && existsSync(outputPath)) resolve();
        else reject(new Error(`Falha ao compilar Shorts com vídeo do vendedor: ${errOutput}`));
      });
    });
  } else {
    // ── MODO ESTÁTICO HD (Frames 9:16 com zoom suave) ──────────────────────────
    const totalFrames = Math.round(totalDuration * FPS);
    onProgress?.(`Renderizando ${totalFrames} frames verticais (1080x1920)...`);

    for (let f = 0; f < totalFrames; f++) {
      const progress = f / totalFrames;
      const canvas = renderShortsFrame(product, progress, { totalDuration, siteUrl, platform: safeZone.id });
      const framePath = join(tmpDir, `frame_${String(f).padStart(5, '0')}.jpg`);
      writeFileSync(framePath, canvas.toBuffer('image/jpeg', { quality: 90 }));

      if (f % 60 === 0) {
        onProgress?.(`Renderizados ${f}/${totalFrames} frames...`);
      }
    }

    onProgress?.('Compilando vídeo vertical MP4 em 1080x1920...');

    const ffmpegArgs = [
      '-y',
      '-framerate', String(FPS),
      '-i', join(tmpDir, 'frame_%05d.jpg'),
    ];

    let nextInput = 1;
    let voiceIdx = null;
    let musicIdx = null;
    if (audioPath && existsSync(audioPath)) {
      ffmpegArgs.push('-i', audioPath);
      voiceIdx = nextInput++;
    }
    if (musicPath) {
      ffmpegArgs.push('-stream_loop', '-1', '-i', musicPath);
      musicIdx = nextInput++;
    }

    const audioMix = buildAudioMixGraph({ voiceIdx, musicIdx, duration: totalDuration });
    if (audioMix) {
      ffmpegArgs.push('-filter_complex', audioMix.graph, '-map', '0:v', '-map', audioMix.label);
    }

    ffmpegArgs.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-threads', '0',
      '-crf', '21',
      '-pix_fmt', 'yuv420p',
    );

    if (audioMix) {
      ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
    }

    ffmpegArgs.push(
      ...buildOriginalMetadataArgs({
        title: shortTitle || product.name,
        artist: canal,
        hasAudio: Boolean(audioMix),
      }),
      outputPath
    );

    await new Promise((resolve, reject) => {
      const proc = spawn(ffmpeg, ffmpegArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
      let errOutput = '';
      proc.stderr.on('data', (d) => { errOutput += d.toString(); });
      proc.on('close', (code) => {
        if (code === 0 && existsSync(outputPath)) resolve();
        else reject(new Error(`Falha ao compilar Shorts: ${errOutput}`));
      });
    });
  }

  // Limpeza de arquivos temporários
  try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}

  onProgress?.('✅ Shorts 9:16 gerado com sucesso!');
  return { outputPath, duration: totalDuration, scriptText };
}

// ── Execução direta por CLI ────────────────────────────────────────────────────
if (process.argv[1] && process.argv[1].endsWith('generate_shorts.mjs')) {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf('--input');
  const outIdx = args.indexOf('--out');

  if (inputIdx !== -1 && outIdx !== -1) {
    const inputPath = args[inputIdx + 1];
    const outPath = args[outIdx + 1];
    const raw = readFileSync(inputPath, 'utf-8').replace(/^\uFEFF/, '');
    const payload = JSON.parse(raw);

    generateShorts({
      product: payload.product,
      canal: payload.canal,
      siteUrl: payload.siteUrl,
      platform: payload.platform || 'youtube_shorts',
      customScriptText: payload.customScriptText,
      withAudio: payload.withAudio !== false,
      withMusic: payload.withMusic !== false,
      voiceId: payload.voiceId,
      outputPath: outPath,
      onProgress: (m) => console.log(m),
    })
      .then(() => {
        console.log('✅ Shorts gerado com sucesso em:', outPath);
        process.exit(0);
      })
      .catch((e) => {
        console.error('❌ Erro ao gerar Shorts:', e);
        process.exit(1);
      });
  }
}
