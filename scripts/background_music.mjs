/**
 * Trilha de fundo dos vídeos (Shorts e vídeos longos).
 *
 * - Sorteia uma música da pasta public/audio/music (.mp3/.wav/.m4a/.flac/.ogg).
 *   Para usar suas próprias músicas livres de direitos (ex.: Biblioteca de Áudio do YouTube),
 *   basta colocá-las nessa pasta. Para fixar uma faixa: env BG_MUSIC_PATH=/caminho/musica.mp3
 * - Para desligar a música: env BG_MUSIC=off ou payload { withMusic: false }.
 * - A música fica baixinha e "abaixa sozinha" enquanto a narração fala (ducking via sidechain).
 */

import { existsSync, readdirSync } from 'fs';
import { join, extname } from 'path';

const MUSIC_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus']);

export function findBackgroundMusic(root) {
  if (String(process.env.BG_MUSIC || '').toLowerCase() === 'off') return null;

  const forced = process.env.BG_MUSIC_PATH;
  if (forced && existsSync(forced)) return forced;

  const dir = join(root, 'public', 'audio', 'music');
  if (!existsSync(dir)) return null;

  const files = readdirSync(dir).filter((f) => !f.startsWith('.') && MUSIC_EXTS.has(extname(f).toLowerCase()));
  if (files.length === 0) return null;

  return join(dir, files[Math.floor(Math.random() * files.length)]);
}

/**
 * Monta o trecho de -filter_complex que mistura narração + música de fundo.
 *
 * @param {object} opts
 * @param {number|null} opts.voiceIdx  índice do input FFmpeg da narração (ou null se não houver)
 * @param {number|null} opts.musicIdx  índice do input FFmpeg da música (adicionado com -stream_loop -1)
 * @param {number} opts.duration       duração total do vídeo em segundos
 * @param {number} [opts.musicVolume]  volume da música sob a narração (0.0 a 1.0)
 * @returns {{ graph: string, label: string } | null}
 */
export function buildAudioMixGraph({ voiceIdx, musicIdx, duration, musicVolume = 0.22 }) {
  const dur = Math.max(1, Number(duration) || 1);
  const fadeOutDur = Math.min(2, dur / 4);
  const fadeOutStart = Math.max(0, dur - fadeOutDur).toFixed(3);
  const norm = 'aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo';

  if (voiceIdx != null && musicIdx != null) {
    return {
      graph: [
        `[${musicIdx}:a]${norm},atrim=0:${dur.toFixed(3)},volume=${musicVolume},afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart}:d=${fadeOutDur.toFixed(3)}[bgm]`,
        `[${voiceIdx}:a]${norm},loudnorm=I=-16:TP=-1.5:LRA=11,${norm},asplit=2[vo][vsc]`,
        // Ducking: a música abaixa ~6-8 dB enquanto a voz fala e volta nos respiros
        `[bgm][vsc]sidechaincompress=threshold=0.03:ratio=5:attack=20:release=450[bgmduck]`,
        // amix divide cada entrada por 2 (compatível com FFmpeg antigo do @ffmpeg-installer) → volume=2 compensa
        `[vo][bgmduck]amix=inputs=2:duration=first:dropout_transition=0,volume=2,alimiter=limit=0.89[aout]`,
      ].join(';'),
      label: '[aout]',
    };
  }

  if (voiceIdx != null) {
    return {
      graph: `[${voiceIdx}:a]${norm},loudnorm=I=-16:TP=-1.5:LRA=11[aout]`,
      label: '[aout]',
    };
  }

  if (musicIdx != null) {
    return {
      graph: `[${musicIdx}:a]${norm},atrim=0:${dur.toFixed(3)},volume=0.55,afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart}:d=${fadeOutDur.toFixed(3)}[aout]`,
      label: '[aout]',
    };
  }

  return null;
}
