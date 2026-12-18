import fs from "fs";
import path from "path";
import { DEFAULT_VOICE_ID, resolveVoiceId } from "./youtubeVideoConfig";

const DEFAULT_STYLE =
  "warm, charismatic, upbeat Brazilian YouTube creator talking naturally to a friend, conversational intonation, lively natural rhythm, smiling voice, genuine enthusiasm";

function sanitizeForTTS(raw: string): string {
  let clean = (raw || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(
      /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}]/gu,
      ""
    )
    .replace(/[\uD800-\uDFFF]/g, "")
    .replace(/[#*_~`]/g, "")
    .replace(/fale (exatamente o texto a seguir )?em portugu[eê]s do brasil[^:\n]*[:\n]+\s*/gi, "")
    .replace(/\b(narração|locutor|apresentador|abertura|encerramento|cena|visual|áudio|edição)\s*:\s*/gi, "")
    .replace(/\b1º\b/g, "primeiro")
    .replace(/\bnº\b/g, "número")
    .replace(/\s+/g, " ")
    .trim();

  if (clean && !/[.!?…]$/.test(clean)) {
    clean += ".";
  }
  return clean;
}

/**
 * Sintetiza narração humana brasileira via Gemini 3.8 TTS Interactions API (`pt-br-commercial-5` etc.),
 * com failover transparente `gemini-3.8-flash-tts` -> `gemini-3.8-flash-lite-tts` mantendo a mesma voz.
 * Salva o WAV em `public/audio/` (ou retorna data URL em ambiente read-only como Vercel).
 */
export async function synthesizeVoiceWithGemini(params: {
  text: string;
  voiceName?: string;
  voiceId?: string;
  style?: string;
  apiKey?: string;
  filenamePrefix?: string;
}): Promise<{ audioUrl: string; durationEstSeconds: number; voiceId: string; model: string } | null> {
  const apiKey = params.apiKey || process.env.GEMINI_API_KEY || "";
  if (!apiKey) {
    console.warn("[Gemini 3.8 TTS] Nenhuma GEMINI_API_KEY configurada.");
    return null;
  }

  const cleanText = sanitizeForTTS(params.text);
  if (!cleanText) return null;

  const voiceId = resolveVoiceId(params.voiceId || params.voiceName || DEFAULT_VOICE_ID);
  const style = params.style || DEFAULT_STYLE;
  const models = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];

  for (const model of models) {
    try {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          input: [
            {
              type: "user_input",
              content: [
                {
                  type: "text",
                  text: cleanText,
                  annotations: [
                    {
                      type: "speech_metadata",
                      style,
                    },
                  ],
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [{ voice: voiceId }],
          },
        }),
        signal: AbortSignal.timeout(45000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.warn(`[Gemini 3.8 TTS] Falha em ${model} (${res.status}):`, errText.slice(0, 200));
        continue;
      }

      const data = await res.json();
      const outputs = data.outputs || (data.steps || []).flatMap((s: any) => s.content || []);
      const aud = outputs.find((o: any) => o?.type === "audio" && o?.data);
      if (!aud?.data) {
        console.warn(`[Gemini 3.8 TTS] ${model} retornou sem bloco de áudio`);
        continue;
      }

      const wavBuffer = Buffer.from(aud.data, "base64");
      if (wavBuffer.length < 4000) continue;

      const byteRate = 24000 * 1 * 2;
      const durationEstSeconds = Math.max(2, Number(((wavBuffer.length - 44) / byteRate).toFixed(1)));

      // Em ambientes serverless read-only (Vercel), retorna data URI WAV diretamente
      if (process.env.VERCEL) {
        return {
          audioUrl: `data:audio/wav;base64,${aud.data}`,
          durationEstSeconds,
          voiceId,
          model,
        };
      }

      const publicDir = path.join(process.cwd(), "public", "audio");
      if (!fs.existsSync(publicDir)) {
        fs.mkdirSync(publicDir, { recursive: true });
      }

      const prefix = (params.filenamePrefix || "gemini-human").replace(/[^a-zA-Z0-9_-]/g, "-");
      const fileName = `${prefix}-${Date.now()}.wav`;
      const filePath = path.join(publicDir, fileName);
      fs.writeFileSync(filePath, wavBuffer);

      return {
        audioUrl: `/audio/${fileName}`,
        durationEstSeconds,
        voiceId,
        model,
      };
    } catch (err: any) {
      console.warn(`[Gemini 3.8 TTS] Erro com ${model}:`, err.message);
    }
  }

  return null;
}
