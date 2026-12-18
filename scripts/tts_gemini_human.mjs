/**
 * 🎙️ MOTOR DE NARRAÇÃO HUMANA BRASILEIRA — GEMINI 3.8 TTS (INTERACTIONS API)
 *
 * Padrão oficial do canal Achadinhos do Dia:
 *  - Voz nativa brasileira de criador/influenciador (`pt-br-commercial-5`)
 *  - Direção de estilo conversacional via `speech_metadata.style` (zero tom robótico)
 *  - Failover transparente `gemini-3.8-flash-tts` -> `gemini-3.8-flash-lite-tts` mantendo a MESMA voz
 *  - Remoção automática de silêncios nas pontas (`silenceremove`) + respiração natural de 0,14s
 *  - Fallback de emergência para Edge TTS (`pt-BR-AntonioNeural --rate=+4%`) ou Piper se sem chave
 */

import { execSync, spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync, rmSync, statSync } from 'fs';

export const DEFAULT_GEMINI_VOICE = process.env.GEMINI_TTS_VOICE || 'pt-br-commercial-5';

export const SPEECH_STYLES = {
  base: 'warm, charismatic, upbeat Brazilian YouTube creator talking naturally to a friend, conversational intonation, lively natural rhythm, smiling voice, genuine enthusiasm',
  wow: 'excited, charismatic Brazilian YouTube creator amazed by a great find, expressive warm conversational voice, lively upbeat pace',
  budget: 'friendly, upbeat, slightly conspiratorial Brazilian YouTube creator sharing an awesome cheap bargain, warm natural conversational rhythm',
  cta: 'warm, genuine, appreciative Brazilian YouTube creator wrapping up with friendly energy, natural conversational tone, smiling voice',
};

export function sanitizeForHumanTTS(text) {
  return (text || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(
      /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}]/gu,
      ''
    )
    .replace(/[\uD800-\uDFFF]/g, '')
    .replace(/[#*_~`]/g, '')
    .replace(/fale (exatamente o texto a seguir )?em portugu[eê]s do brasil[^:\n]*[:\n]+\s*/gi, '')
    .replace(/\b(narração|locutor|apresentador|abertura|encerramento|cena|visual|áudio|edição)\s*:\s*/gi, '')
    .replace(/\b1º\b/g, 'primeiro')
    .replace(/\bnº\b/g, 'número')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getWavDuration(filePath) {
  if (!existsSync(filePath)) return 0;
  const buf = readFileSync(filePath);
  if (buf.length < 44) return 0;
  const byteRate = buf.readUInt32LE(28);
  const dataSize = buf.length - 44;
  return byteRate > 0 ? dataSize / byteRate : 0;
}

/**
 * Chama a Interactions API do Gemini 3.8 TTS com `speech_metadata.style`.
 * Retorna `{ ok, status, quotaExhausted, error }`.
 */
async function callGemini38Interaction({ model, text, style, voiceId, apiKey, outWavPath }) {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: [
        {
          type: 'user_input',
          content: [
            {
              type: 'text',
              text,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: style || SPEECH_STYLES.base,
                },
              ],
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice: voiceId || DEFAULT_GEMINI_VOICE }],
      },
    }),
    signal: AbortSignal.timeout(55000),
  });

  if (res.status === 429) {
    const errText = await res.text().catch(() => '');
    const isDailyLimit = /per day|daily|requests per day/i.test(errText);
    return { ok: false, status: 429, quotaExhausted: isDailyLimit, error: errText.slice(0, 220) };
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, status: res.status, quotaExhausted: false, error: errText.slice(0, 220) };
  }

  const json = await res.json();
  const outputs = json.outputs || (json.steps || []).flatMap((s) => s.content || []);
  const aud = outputs.find((o) => o.type === 'audio' && o.data);
  if (!aud) {
    return { ok: false, status: 500, quotaExhausted: false, error: 'Resposta sem bloco de áudio' };
  }

  const wavBuf = Buffer.from(aud.data, 'base64');
  if (wavBuf.length < 4000) {
    return { ok: false, status: 500, quotaExhausted: false, error: 'Áudio muito curto' };
  }

  writeFileSync(outWavPath, wavBuf);
  return { ok: true, status: 200, quotaExhausted: false };
}

async function synthesizeEdgeOne({ text, outWavPath, ffmpegBin, voice = 'pt-BR-AntonioNeural' }) {
  const clean = sanitizeForHumanTTS(text);
  const tmpMp3 = outWavPath.replace(/\.wav$/, `_edge_${Date.now()}.mp3`);
  await new Promise((resolve, reject) => {
    const proc = spawn(
      'python',
      ['-m', 'edge_tts', '--voice', voice, '--rate=+4%', '--text', clean, '--write-media', tmpMp3],
      { env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, stdio: ['ignore', 'ignore', 'pipe'] }
    );
    let err = '';
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0 && existsSync(tmpMp3)) resolve();
      else reject(new Error(`Edge TTS falhou (${code}): ${err.slice(-200)}`));
    });
  });

  execSync(`"${ffmpegBin}" -y -i "${tmpMp3}" -ar 24000 -ac 1 "${outWavPath}"`, { stdio: 'ignore' });
  try { rmSync(tmpMp3, { force: true }); } catch {}
}

async function synthesizePiperOne({ piperConfig, text, outWavPath, ffmpegBin }) {
  const clean = sanitizeForHumanTTS(text);
  const rawTmp = outWavPath.replace(/\.wav$/, '_piper.wav');
  await new Promise((resolve, reject) => {
    const proc = spawn(piperConfig.bin, ['-m', piperConfig.model, '-f', rawTmp], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    let err = '';
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0 && existsSync(rawTmp)) resolve();
      else reject(new Error(`Piper falhou (${code}): ${err.slice(-200)}`));
    });
    proc.stdin.write(clean, 'utf-8');
    proc.stdin.end();
  });
  execSync(`"${ffmpegBin}" -y -i "${rawTmp}" -ar 24000 -ac 1 "${outWavPath}"`, { stdio: 'ignore' });
  try { rmSync(rawTmp, { force: true }); } catch {}
}

/**
 * Remove silêncio morto nas pontas e ajusta a duração para um múltiplo exato de frames (30fps),
 * garantindo cortes secos sem pausa perceptível entre anúncios.
 */
export function trimSilenceAndAlignFrame({
  ffmpegBin,
  inWavPath,
  outWavPath,
  breathSeconds = 0.14,
  minDuration = 3.2,
  fps = 30,
}) {
  const strippedTmp = outWavPath.replace(/\.wav$/, '_stripped.wav');
  execSync(
    `"${ffmpegBin}" -y -i "${inWavPath}" -ar 24000 -ac 1 -af "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-40dB,areverse,silenceremove=start_periods=1:start_duration=0.03:start_threshold=-40dB,areverse" "${strippedTmp}"`,
    { stdio: 'ignore' }
  );

  const speechDur = getWavDuration(strippedTmp);
  const targetDur = Math.max(minDuration, speechDur + breathSeconds);
  const exactFrames = Math.round(targetDur * fps);
  const frameAlignedDur = exactFrames / fps;

  execSync(
    `"${ffmpegBin}" -y -i "${strippedTmp}" -ar 24000 -ac 1 -af "apad,atrim=0:${frameAlignedDur.toFixed(6)}" "${outWavPath}"`,
    { stdio: 'ignore' }
  );
  try { rmSync(strippedTmp, { force: true }); } catch {}

  return { speechDur, duration: frameAlignedDur };
}

/**
 * Cria um sintetizador de sessão que mantém 100% de consistência de voz em todas as cenas.
 * Se `gemini-3.8-flash-tts` atingir a cota diária, alterna transparentemente para
 * `gemini-3.8-flash-lite-tts` com o MESMO `voiceId` (`pt-br-commercial-5`).
 */
export function createHumanVoiceSession({
  apiKey = process.env.GEMINI_API_KEY,
  voiceId = DEFAULT_GEMINI_VOICE,
  ffmpegBin,
  piperConfig = null,
} = {}) {
  const geminiModels = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  let activeModelIdx = 0;
  let geminiDisabled = !apiKey;
  let lastGeminiCallAt = 0;
  let engineLabel = apiKey ? `gemini-3.8-tts (${voiceId})` : 'edge-tts (pt-BR-AntonioNeural)';

  async function synthesizeRaw(text, outWavPath, style = SPEECH_STYLES.base) {
    const clean = sanitizeForHumanTTS(text);

    if (!geminiDisabled && apiKey) {
      while (activeModelIdx < geminiModels.length) {
        const model = geminiModels[activeModelIdx];
        for (let attempt = 1; attempt <= 4; attempt++) {
          // Espaçamento gentil (2.2s) para respeitar RPM sem atrasar vídeos curtos
          const elapsed = Date.now() - lastGeminiCallAt;
          if (lastGeminiCallAt > 0 && elapsed < 2200) {
            await new Promise((r) => setTimeout(r, 2200 - elapsed));
          }
          lastGeminiCallAt = Date.now();

          try {
            const res = await callGemini38Interaction({
              model,
              text: clean,
              style,
              voiceId,
              apiKey,
              outWavPath,
            });
            if (res.ok && existsSync(outWavPath) && statSync(outWavPath).size > 4000) {
              engineLabel = `${model} (${voiceId})`;
              return engineLabel;
            }
            if (res.quotaExhausted) {
              console.warn(`[TTS] ${model} atingiu cota diária; alternando para próximo modelo Gemini mantendo voz ${voiceId}.`);
              break;
            }
            if (res.status === 429 || res.status >= 500) {
              const waitMs = attempt === 1 ? 8000 : attempt === 2 ? 16000 : 28000;
              console.warn(`[TTS] ${model} HTTP ${res.status} — aguardando ${waitMs / 1000}s (tentativa ${attempt}/4)...`);
              await new Promise((r) => setTimeout(r, waitMs));
              continue;
            }
            console.warn(`[TTS] ${model} falhou (${res.status}): ${res.error}`);
            break;
          } catch (err) {
            if (attempt === 4) console.warn(`[TTS] ${model} erro: ${err.message}`);
            else await new Promise((r) => setTimeout(r, attempt * 4000));
          }
        }
        activeModelIdx++;
      }
      geminiDisabled = true;
    }

    // Fallback consistente para Edge TTS ou Piper
    try {
      await synthesizeEdgeOne({ text: clean, outWavPath, ffmpegBin });
      engineLabel = 'edge-tts (pt-BR-AntonioNeural)';
      return engineLabel;
    } catch (edgeErr) {
      if (piperConfig) {
        await synthesizePiperOne({ piperConfig, text: clean, outWavPath, ffmpegBin });
        engineLabel = 'piper-faber';
        return engineLabel;
      }
      throw edgeErr;
    }
  }

  return {
    synthesizeRaw,
    getEngineLabel: () => engineLabel,
  };
}
