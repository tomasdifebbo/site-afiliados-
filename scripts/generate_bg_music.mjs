/**
 * Gera trilhas de fundo instrumentais originais (lo-fi / pop leve) 100% procedurais,
 * sem direitos autorais de terceiros, para usar nos vídeos e Shorts do canal.
 *
 * Uso: node scripts/generate_bg_music.mjs
 * Saída: public/audio/music/achadinhos-lofi-01.flac, achadinhos-lofi-02.flac, achadinhos-lofi-03.flac (FLAC = loop sem emendas)
 *
 * Você também pode colocar suas próprias músicas livres de direitos (ex.: Biblioteca de Áudio do
 * YouTube) nessa mesma pasta em .mp3/.wav/.m4a — o gerador de vídeo sorteia uma delas.
 */

import { execSync } from 'child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_DIR = join(ROOT, 'public', 'audio', 'music');
const SR = 44100;

function findFFmpeg() {
  const localAppData = process.env.LOCALAPPDATA;
  const candidates = [
    process.env.FFMPEG_PATH,
    'ffmpeg',
    localAppData ? join(localAppData, 'Microsoft/WinGet/Links/ffmpeg.exe') : null,
    ffmpegInstaller?.path,
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      execSync(`"${p}" -version`, { stdio: 'ignore' });
      return p;
    } catch {}
  }
  throw new Error('FFmpeg não encontrado.');
}

// ── Utilidades musicais ───────────────────────────────────────────────────────
const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// PRNG determinístico para a mesma trilha sempre sair igual
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Renderiza uma trilha em loop perfeito (as caudas das notas "dão a volta" no buffer).
 */
function renderTrack({ bpm, bars, chords, swing = 0.12, seed = 1, brightness = 0.5 }) {
  const beat = 60 / bpm;
  const barDur = beat * 4;
  const totalDur = barDur * bars;
  const N = Math.round(totalDur * SR);
  const L = new Float32Array(N);
  const R = new Float32Array(N);
  const rand = mulberry32(seed);

  const addSample = (i, l, r) => {
    const idx = ((i % N) + N) % N;
    L[idx] += l;
    R[idx] += r;
  };

  // Piano elétrico suave (Rhodes simplificado): fundamental + harmônicos com decaimento
  function epNote(startSec, durSec, midi, vel, pan = 0) {
    const f = midiToHz(midi);
    const start = Math.round(startSec * SR);
    const len = Math.round((durSec + 1.2) * SR);
    const gl = vel * (1 - Math.max(0, pan)) ;
    const gr = vel * (1 + Math.min(0, pan));
    for (let n = 0; n < len; n++) {
      const t = n / SR;
      const attack = Math.min(1, t / 0.008);
      const release = t > durSec ? Math.exp(-(t - durSec) * 6) : 1;
      const env = attack * Math.exp(-t * 1.6) * release;
      const trem = 1 + 0.12 * Math.sin(2 * Math.PI * 4.5 * t);
      const s =
        Math.sin(2 * Math.PI * f * t) +
        0.35 * Math.exp(-t * 4) * Math.sin(2 * Math.PI * f * 2 * t) +
        0.12 * Math.exp(-t * 8) * Math.sin(2 * Math.PI * f * 3 * t);
      const v = s * env * trem * 0.16;
      addSample(start + n, v * gl, v * gr);
    }
  }

  // Pluck (arpejo) com timbre de "kalimba"
  function pluck(startSec, midi, vel, pan) {
    const f = midiToHz(midi);
    const start = Math.round(startSec * SR);
    const len = Math.round(0.9 * SR);
    for (let n = 0; n < len; n++) {
      const t = n / SR;
      const env = Math.min(1, t / 0.003) * Math.exp(-t * 7);
      const s = Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 4.01 * t) * Math.exp(-t * 20);
      const v = s * env * vel * 0.09;
      addSample(start + n, v * (1 - pan), v * (1 + pan));
    }
  }

  // Baixo redondo
  function bass(startSec, durSec, midi, vel) {
    const f = midiToHz(midi);
    const start = Math.round(startSec * SR);
    const len = Math.round((durSec + 0.15) * SR);
    for (let n = 0; n < len; n++) {
      const t = n / SR;
      const env = Math.min(1, t / 0.01) * (t > durSec ? Math.exp(-(t - durSec) * 30) : Math.exp(-t * 0.8));
      const s = Math.sin(2 * Math.PI * f * t) + 0.15 * Math.sin(2 * Math.PI * f * 2 * t);
      const v = s * env * vel * 0.22;
      addSample(start + n, v, v);
    }
  }

  function kick(startSec, vel = 1) {
    const start = Math.round(startSec * SR);
    const len = Math.round(0.35 * SR);
    let phase = 0;
    for (let n = 0; n < len; n++) {
      const t = n / SR;
      const f = 48 + 90 * Math.exp(-t * 28);
      phase += (2 * Math.PI * f) / SR;
      const v = Math.sin(phase) * Math.exp(-t * 9) * 0.42 * vel;
      addSample(start + n, v, v);
    }
  }

  function snare(startSec, vel = 1) {
    const start = Math.round(startSec * SR);
    const len = Math.round(0.25 * SR);
    let lp = 0;
    for (let n = 0; n < len; n++) {
      const t = n / SR;
      const noise = rand() * 2 - 1;
      lp += 0.35 * (noise - lp);
      const body = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 25) * 0.5;
      const v = (lp * 0.9 + body) * Math.exp(-t * 16) * 0.16 * vel;
      addSample(start + n, v * 0.9, v * 1.1);
    }
  }

  function hat(startSec, vel = 1, open = false) {
    const start = Math.round(startSec * SR);
    const decay = open ? 9 : 45;
    const len = Math.round((open ? 0.3 : 0.08) * SR);
    let prev = 0;
    for (let n = 0; n < len; n++) {
      const t = n / SR;
      const noise = rand() * 2 - 1;
      const hp = noise - prev; // passa-alta simples
      prev = noise;
      const v = hp * Math.exp(-t * decay) * 0.045 * vel;
      addSample(start + n, v * 1.15, v * 0.85);
    }
  }

  for (let bar = 0; bar < bars; bar++) {
    const chord = chords[bar % chords.length];
    const t0 = bar * barDur;

    // Acordes (batida 1 e "e" do 2) — groove descontraído
    for (const m of chord.notes) epNote(t0, beat * 1.4, m, 0.9, (m % 3) * 0.1 - 0.1);
    for (const m of chord.notes) epNote(t0 + beat * 1.5 + swing * beat * 0.5, beat * 1.8, m, 0.6, 0.05);

    // Baixo
    bass(t0, beat * 1.4, chord.root, 1);
    bass(t0 + beat * 2, beat * 0.9, chord.root, 0.8);
    bass(t0 + beat * 3, beat * 0.45, chord.root + (bar % 2 === 0 ? 7 : 12), 0.7);

    // Arpejo em colcheias com swing
    const arp = [...chord.notes.map((n) => n + 12), chord.notes[1] + 24];
    for (let e = 0; e < 8; e++) {
      if (rand() > 0.55 + brightness * 0.3) continue;
      const swingOffset = e % 2 === 1 ? swing * beat : 0;
      const note = arp[Math.floor(rand() * arp.length)];
      pluck(t0 + e * (beat / 2) + swingOffset, note, 0.5 + rand() * 0.4, e % 2 ? 0.25 : -0.25);
    }

    // Bateria leve
    kick(t0, 1);
    kick(t0 + beat * 2.5, 0.75);
    if (bar % 2 === 1) kick(t0 + beat * 3.5, 0.5);
    snare(t0 + beat, 0.9);
    snare(t0 + beat * 3, 1);
    for (let e = 0; e < 8; e++) {
      const swingOffset = e % 2 === 1 ? swing * beat : 0;
      hat(t0 + e * (beat / 2) + swingOffset, e % 2 ? 0.6 : 1, e === 7 && bar % 4 === 3);
    }
  }

  // Passa-baixa suave (calor lo-fi) aplicado de forma circular para manter o loop perfeito
  const alpha = 0.32 + brightness * 0.25;
  for (const ch of [L, R]) {
    let y = ch[N - 1];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        y += alpha * (ch[i] - y);
        if (pass === 1) ch[i] = y;
      }
    }
  }

  // Normaliza para -3 dBFS de pico
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const gain = peak > 0 ? 0.708 / peak : 1;

  const buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + N * 4, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * gain * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * gain * 32767))), 46 + i * 4);
  }
  return { wav: buf, duration: totalDur };
}

// ── Trilhas ───────────────────────────────────────────────────────────────────
const C = (root, ...intervals) => ({ root: root - 12, notes: intervals.map((i) => root + 12 + i) });

const TRACKS = [
  {
    file: 'achadinhos-lofi-01.flac',
    bpm: 92,
    bars: 8,
    seed: 11,
    brightness: 0.45,
    // Cmaj7 – Am7 – Fmaj7 – G7 (alegre e relaxado)
    chords: [C(48, 0, 4, 7, 11), C(45, 0, 3, 7, 10), C(41, 0, 4, 7, 11), C(43, 0, 4, 7, 10)],
  },
  {
    file: 'achadinhos-lofi-02.flac',
    bpm: 100,
    bars: 8,
    seed: 27,
    brightness: 0.6,
    // Fmaj7 – Em7 – Dm7 – Cmaj7 (leve, "vibe de compras")
    chords: [C(41, 0, 4, 7, 11), C(40, 0, 3, 7, 10), C(38, 0, 3, 7, 10), C(48, 0, 4, 7, 11)],
  },
  {
    file: 'achadinhos-lofi-03.flac',
    bpm: 86,
    bars: 8,
    seed: 53,
    brightness: 0.35,
    // Dm9 – G9 – Cmaj9 – Am7 (chill)
    chords: [C(38, 0, 3, 10, 14), C(43, 0, 4, 10, 14), C(48, 0, 4, 11, 14), C(45, 0, 3, 7, 10)],
  },
];

const ffmpeg = findFFmpeg();
mkdirSync(OUT_DIR, { recursive: true });

for (const track of TRACKS) {
  const { wav, duration } = renderTrack(track);
  const tmpWav = join(OUT_DIR, `.tmp_${track.file}.wav`);
  writeFileSync(tmpWav, wav);
  const outPath = join(OUT_DIR, track.file);
  execSync(`"${ffmpeg}" -y -loglevel error -i "${tmpWav}" -c:a flac -compression_level 8 "${outPath}"`, { stdio: 'inherit' });
  rmSync(tmpWav, { force: true });
  console.log(`🎵 ${track.file} gerada (${duration.toFixed(1)}s em loop, ${track.bpm} BPM)`);
}

if (!existsSync(join(OUT_DIR, TRACKS[0].file))) process.exit(1);
