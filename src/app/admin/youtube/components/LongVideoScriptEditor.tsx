"use client";

import { useState } from "react";
import { Volume2, RefreshCw } from "lucide-react";
import { safeResponseJson } from "@/lib/safeJson";

interface EditableItem {
  number: number;
  productName: string;
  shortName: string;
  hook: string;
  narration: string;
  isChampion: boolean;
}

interface LongVideoScriptEditorProps {
  introNarration: string;
  onIntroChange: (val: string) => void;
  includeSiteShowcase: boolean;
  siteShowcaseText: string;
  onSiteShowcaseChange: (val: string) => void;
  items: EditableItem[];
  onItemChange: (index: number, patch: { hook?: string; narration?: string }) => void;
  outroNarration: string;
  onOutroChange: (val: string) => void;
  voiceId: string;
}

export function LongVideoScriptEditor(props: LongVideoScriptEditorProps) {
  const [previewingKey, setPreviewingKey] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  async function handlePreviewSpeech(key: string, text: string) {
    if (!text.trim()) return;
    setPreviewingKey(key);
    try {
      const res = await fetch("/api/admin/dark-video/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customScriptText: text.trim(),
          voiceId: props.voiceId,
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !data.audioUrl) {
        throw new Error(data.error || "Falha ao gerar prévia de voz");
      }
      setAudioUrls((prev) => ({ ...prev, [key]: data.audioUrl }));
    } catch (e: any) {
      alert("Erro ao ouvir prévia: " + (e.message || "tente novamente"));
    } finally {
      setPreviewingKey(null);
    }
  }

  const renderPreviewBtn = (key: string, text: string) => (
    <button
      type="button"
      onClick={() => handlePreviewSpeech(key, text)}
      disabled={previewingKey !== null || !text.trim()}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        padding: "5px 10px",
        borderRadius: "8px",
        border: "1px solid #cbd5e1",
        background: "#fff",
        color: "#0f172a",
        fontSize: "0.76rem",
        fontWeight: 700,
        cursor: previewingKey !== null ? "not-allowed" : "pointer",
      }}
    >
      {previewingKey === key ? <RefreshCw size={13} className="animate-spin" /> : <Volume2 size={13} />}
      {previewingKey === key ? "Gravando..." : "Ouvir voz"}
    </button>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div style={{ fontSize: "0.85rem", color: "#475569", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "10px 14px" }}>
        ✏️ <strong>Edição direta ativa:</strong> qualquer ajuste feito abaixo nas falas ou ganchos vai diretamente para a narração humana e para os cards do vídeo final.
      </div>

      {/* Abertura */}
      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <strong style={{ fontSize: "0.9rem", color: "#0f172a" }}>🎣 Abertura (Gancho inicial — primeiros 10s)</strong>
          {renderPreviewBtn("intro", props.introNarration)}
        </div>
        <textarea
          value={props.introNarration}
          onChange={(e) => props.onIntroChange(e.target.value)}
          rows={3}
          style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.86rem", lineHeight: 1.5, boxSizing: "border-box" }}
        />
        {audioUrls.intro && <audio src={audioUrls.intro} controls autoPlay style={{ width: "100%", height: "34px", marginTop: "8px" }} />}
      </div>

      {/* Apresentação do site */}
      {props.includeSiteShowcase && (
        <div style={{ background: "#fff", border: "1px solid #fed7aa", borderRadius: "14px", padding: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <strong style={{ fontSize: "0.9rem", color: "#9a3412" }}>🌐 Cena de Apresentação Animada do Site</strong>
            {renderPreviewBtn("site", props.siteShowcaseText)}
          </div>
          <textarea
            value={props.siteShowcaseText}
            onChange={(e) => props.onSiteShowcaseChange(e.target.value)}
            rows={3}
            style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #fdba74", fontSize: "0.86rem", lineHeight: 1.5, boxSizing: "border-box" }}
          />
          {audioUrls.site && <audio src={audioUrls.site} controls autoPlay style={{ width: "100%", height: "34px", marginTop: "8px" }} />}
        </div>
      )}

      {/* Falas por Produto */}
      <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "520px", overflowY: "auto", paddingRight: "4px" }}>
        {props.items.map((item, idx) => {
          const key = `prod_${idx}`;
          return (
            <div key={idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
                <span style={{ fontWeight: 800, fontSize: "0.86rem", color: "#0f172a" }}>
                  <span style={{ background: "#FF5722", color: "#fff", padding: "2px 8px", borderRadius: "6px", marginRight: "8px", fontSize: "0.75rem" }}>
                    #{idx + 1}
                  </span>
                  {item.productName.slice(0, 65)}
                </span>
                {renderPreviewBtn(key, item.narration)}
              </div>

              <input
                type="text"
                value={item.hook}
                onChange={(e) => props.onItemChange(idx, { hook: e.target.value })}
                placeholder="Frase curta exibida no card do vídeo..."
                style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "0.82rem", marginBottom: "6px", background: "#fff", boxSizing: "border-box" }}
              />
              <textarea
                value={item.narration}
                onChange={(e) => props.onItemChange(idx, { narration: e.target.value })}
                rows={3}
                style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "0.84rem", lineHeight: 1.45, background: "#fff", boxSizing: "border-box" }}
              />
              {audioUrls[key] && <audio src={audioUrls[key]} controls autoPlay style={{ width: "100%", height: "32px", marginTop: "6px" }} />}
            </div>
          );
        })}
      </div>

      {/* Fechamento CTA */}
      <div style={{ background: "#fff", border: "1px solid #bbf7d0", borderRadius: "14px", padding: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <strong style={{ fontSize: "0.9rem", color: "#166534" }}>🚀 Fechamento CTA (Curtir · Comentar · Inscrever-se)</strong>
          {renderPreviewBtn("outro", props.outroNarration)}
        </div>
        <textarea
          value={props.outroNarration}
          onChange={(e) => props.onOutroChange(e.target.value)}
          rows={3}
          style={{ width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #86efac", fontSize: "0.86rem", lineHeight: 1.5, boxSizing: "border-box" }}
        />
        {audioUrls.outro && <audio src={audioUrls.outro} controls autoPlay style={{ width: "100%", height: "34px", marginTop: "8px" }} />}
      </div>
    </div>
  );
}
