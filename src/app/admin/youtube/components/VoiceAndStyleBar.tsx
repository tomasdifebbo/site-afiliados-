"use client";

import { useState } from "react";
import { Volume2, RefreshCw } from "lucide-react";
import {
  VOICE_OPTIONS,
  CUT_PACING_OPTIONS,
  type CutPacingMode,
} from "@/lib/youtubeVideoConfig";
import { safeResponseJson } from "@/lib/safeJson";

interface VoiceAndStyleBarProps {
  voiceId: string;
  onVoiceChange: (voiceId: string) => void;
  includeAudio: boolean;
  onIncludeAudioChange: (val: boolean) => void;
  withMusic: boolean;
  onWithMusicChange: (val: boolean) => void;
  cutPacing: CutPacingMode;
  onCutPacingChange: (val: CutPacingMode) => void;
  includeSiteShowcase: boolean;
  onIncludeSiteShowcaseChange: (val: boolean) => void;
  showPricesOnCards: boolean;
  onShowPricesOnCardsChange: (val: boolean) => void;
  requireAllVideos: boolean;
  onRequireAllVideosChange: (val: boolean) => void;
}

export function VoiceAndStyleBar(props: VoiceAndStyleBarProps) {
  const [testingVoice, setTestingVoice] = useState(false);
  const [sampleAudioUrl, setSampleAudioUrl] = useState<string | null>(null);

  async function handleTestVoice() {
    setTestingVoice(true);
    setSampleAudioUrl(null);
    try {
      const res = await fetch("/api/admin/dark-video/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceId: props.voiceId,
          customScriptText:
            "Fala pessoal! Olha só esses achadinhos incríveis da Shopee que a gente separou hoje no Achadinhos do Dia!",
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !data.audioUrl) {
        throw new Error(data.error || "Não foi possível gerar amostra de voz");
      }
      setSampleAudioUrl(data.audioUrl);
    } catch (e: any) {
      alert("Erro ao testar voz: " + (e.message || "tente novamente"));
    } finally {
      setTestingVoice(false);
    }
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        marginTop: "12px",
      }}
    >
      {/* Linha 1: Seletor de Voz + Amostra + Ritmo de Corte */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#cbd5e1" }}>🎙️ Voz:</span>
          <select
            value={props.voiceId}
            onChange={(e) => {
              props.onVoiceChange(e.target.value);
              setSampleAudioUrl(null);
            }}
            disabled={!props.includeAudio}
            style={{
              padding: "6px 12px",
              borderRadius: "10px",
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(15,23,42,0.85)",
              color: "#fff",
              fontSize: "0.84rem",
              fontWeight: 700,
              cursor: props.includeAudio ? "pointer" : "not-allowed",
            }}
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id} style={{ background: "#0f172a", color: "#fff" }}>
                {v.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleTestVoice}
            disabled={testingVoice || !props.includeAudio}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 12px",
              borderRadius: "10px",
              border: "1px solid rgba(251,191,36,0.5)",
              background: "rgba(251,191,36,0.16)",
              color: "#fde68a",
              fontSize: "0.8rem",
              fontWeight: 800,
              cursor: testingVoice || !props.includeAudio ? "not-allowed" : "pointer",
            }}
          >
            {testingVoice ? <RefreshCw size={14} className="animate-spin" /> : <Volume2 size={14} />}
            {testingVoice ? "Gerando..." : "Ouvir amostra"}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#cbd5e1" }}>✂️ Cortes:</span>
          <select
            value={props.cutPacing}
            onChange={(e) => props.onCutPacingChange(e.target.value as CutPacingMode)}
            style={{
              padding: "6px 12px",
              borderRadius: "10px",
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(15,23,42,0.85)",
              color: "#fff",
              fontSize: "0.84rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {CUT_PACING_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} style={{ background: "#0f172a", color: "#fff" }}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {sampleAudioUrl && (
        <div style={{ display: "flex", alignItems: "center", gap: "10px", background: "rgba(15,23,42,0.7)", padding: "8px 12px", borderRadius: "10px", maxWidth: "460px" }}>
          <span style={{ fontSize: "0.78rem", color: "#fde68a", fontWeight: 700 }}>Prévia:</span>
          <audio src={sampleAudioUrl} controls autoPlay style={{ height: "32px", flex: 1 }} />
        </div>
      )}

      {/* Linha 2: Checkboxes de controle total */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        {[
          { label: "🎙️ Narração Humana", checked: props.includeAudio, onChange: props.onIncludeAudioChange },
          { label: "🎵 Trilha Lo-Fi", checked: props.withMusic, onChange: props.onWithMusicChange },
          { label: "🌐 Apresentação do site", checked: props.includeSiteShowcase, onChange: props.onIncludeSiteShowcaseChange },
          { label: "🏷️ Preço nos cards", checked: props.showPricesOnCards, onChange: props.onShowPricesOnCardsChange },
        ].map((item) => (
          <label
            key={item.label}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              cursor: "pointer",
              fontSize: "0.82rem",
              fontWeight: 700,
              color: "#f8fafc",
              background: "rgba(255,255,255,0.1)",
              padding: "6px 11px",
              borderRadius: "10px",
            }}
          >
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => item.onChange(e.target.checked)}
              style={{ width: "16px", height: "16px", accentColor: "#FF5722", cursor: "pointer" }}
            />
            {item.label}
          </label>
        ))}

        {/* Trava explícita de 100% vídeos reais solicitada pelo usuário */}
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "7px",
            cursor: "pointer",
            fontSize: "0.82rem",
            fontWeight: 800,
            color: props.requireAllVideos ? "#fef08a" : "#cbd5e1",
            background: props.requireAllVideos ? "rgba(234, 179, 8, 0.22)" : "rgba(255,255,255,0.08)",
            border: props.requireAllVideos ? "1px solid rgba(250, 204, 21, 0.65)" : "1px solid transparent",
            padding: "6px 12px",
            borderRadius: "10px",
          }}
        >
          <input
            type="checkbox"
            checked={props.requireAllVideos}
            onChange={(e) => props.onRequireAllVideosChange(e.target.checked)}
            style={{ width: "16px", height: "16px", accentColor: "#eab308", cursor: "pointer" }}
          />
          ⚠️ Bloquear render se faltar vídeo real
        </label>
      </div>
    </div>
  );
}
