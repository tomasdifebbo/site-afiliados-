"use client";

import { useState } from "react";
import { Film, RefreshCw, Sparkles, Zap, AlertTriangle, CheckCircle2, ExternalLink, Video, Square, ChevronDown, ChevronUp } from "lucide-react";
import { VoiceAndStyleBar } from "./VoiceAndStyleBar";
import type { CutPacingMode } from "@/lib/youtubeVideoConfig";
import type { RenderJobState } from "@/lib/videoRenderJobs";

export interface CoverageProductItem {
  index: number;
  number: number;
  name: string;
  shopeeUrl: string;
  hasVideo: boolean;
}

interface LongVideoRenderCardProps {
  productCount: number;
  coverageItems: CoverageProductItem[];
  extractingBatch: boolean;
  onExtractBatch: () => void;
  onOpenAttachModal: (index: number) => void;
  onReplaceProduct: (index: number) => void;
  // Config controls
  voiceId: string;
  onVoiceChange: (v: string) => void;
  includeAudio: boolean;
  onIncludeAudioChange: (v: boolean) => void;
  withMusic: boolean;
  onWithMusicChange: (v: boolean) => void;
  cutPacing: CutPacingMode;
  onCutPacingChange: (v: CutPacingMode) => void;
  includeSiteShowcase: boolean;
  onIncludeSiteShowcaseChange: (v: boolean) => void;
  showPricesOnCards: boolean;
  onShowPricesOnCardsChange: (v: boolean) => void;
  requireAllVideos: boolean;
  onRequireAllVideosChange: (v: boolean) => void;
  // Render state
  generatingVideo: boolean;
  renderJob: RenderJobState | null;
  onStartRender: () => void;
  onCancelRender: () => void;
}

export function LongVideoRenderCard(props: LongVideoRenderCardProps) {
  const [showMissingList, setShowMissingList] = useState(true);
  const [showLogs, setShowLogs] = useState(false);

  const withVideoCount = props.coverageItems.filter((c) => c.hasVideo).length;
  const missingItems = props.coverageItems.filter((c) => !c.hasVideo);
  const allVideosReady = missingItems.length === 0 && props.productCount > 0;
  const isBlockedByMissing = props.requireAllVideos && missingItems.length > 0;

  return (
    <div
      style={{
        background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%)",
        borderRadius: "22px",
        padding: "1.75rem 2rem",
        color: "#fff",
        boxShadow: "0 12px 30px -6px rgba(15, 23, 42, 0.35)",
        display: "flex",
        flexDirection: "column",
        gap: "1.25rem",
      }}
    >
      {/* Topo: Título + Botões Principais */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "1.25rem" }}>
        <div style={{ flex: "1 1 520px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#a5b4fc", fontWeight: 800, fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            <Sparkles size={15} /> Estúdio de Renderização Pro • Full HD 1080p yuv420p
          </div>
          <h3 style={{ fontSize: "1.4rem", fontWeight: 900, margin: "6px 0 4px 0" }}>
            Renderizar Vídeo MP4 YouTube (Top {props.productCount})
          </h3>
          <p style={{ margin: 0, color: "#cbd5e1", fontSize: "0.88rem" }}>
            Voz humana nativa brasileira, cortes sem pausa, apresentação animada do site, thumbnail 1280×720 e capítulos exatos.
          </p>

          <VoiceAndStyleBar
            voiceId={props.voiceId}
            onVoiceChange={props.onVoiceChange}
            includeAudio={props.includeAudio}
            onIncludeAudioChange={props.onIncludeAudioChange}
            withMusic={props.withMusic}
            onWithMusicChange={props.onWithMusicChange}
            cutPacing={props.cutPacing}
            onCutPacingChange={props.onCutPacingChange}
            includeSiteShowcase={props.includeSiteShowcase}
            onIncludeSiteShowcaseChange={props.onIncludeSiteShowcaseChange}
            showPricesOnCards={props.showPricesOnCards}
            onShowPricesOnCardsChange={props.onShowPricesOnCardsChange}
            requireAllVideos={props.requireAllVideos}
            onRequireAllVideosChange={props.onRequireAllVideosChange}
          />
        </div>

        {/* Botão de Render + Extrair em Lote */}
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", minWidth: "240px" }}>
          <button
            type="button"
            onClick={props.onStartRender}
            disabled={props.generatingVideo || isBlockedByMissing}
            title={isBlockedByMissing ? `Faltam ${missingItems.length} vídeos reais. Extraia em lote, anexe os faltantes ou desmarque a trava.` : "Iniciar renderização em Full HD"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "10px",
              padding: "0.95rem 1.6rem",
              borderRadius: "14px",
              background:
                props.generatingVideo || isBlockedByMissing
                  ? "#475569"
                  : "linear-gradient(135deg, #FF5722 0%, #FF8A00 100%)",
              color: "#fff",
              fontWeight: 900,
              fontSize: "0.98rem",
              border: "none",
              cursor: props.generatingVideo || isBlockedByMissing ? "not-allowed" : "pointer",
              boxShadow: props.generatingVideo || isBlockedByMissing ? "none" : "0 6px 20px rgba(255,87,34,0.45)",
            }}
          >
            {props.generatingVideo ? (
              <>
                <RefreshCw size={18} className="animate-spin" />
                Renderizando ({props.renderJob?.percent ?? 5}%)...
              </>
            ) : isBlockedByMissing ? (
              <>
                <AlertTriangle size={18} />
                Faltam {missingItems.length} Vídeo(s)
              </>
            ) : (
              <>
                <Film size={18} />
                2. Renderizar Vídeo MP4
              </>
            )}
          </button>

          {!allVideosReady && (
            <button
              type="button"
              onClick={props.onExtractBatch}
              disabled={props.extractingBatch || props.generatingVideo}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "0.7rem 1.2rem",
                borderRadius: "12px",
                background: "rgba(16, 185, 129, 0.2)",
                border: "1px solid rgba(52, 211, 153, 0.6)",
                color: "#6ee7b7",
                fontWeight: 800,
                fontSize: "0.86rem",
                cursor: props.extractingBatch || props.generatingVideo ? "not-allowed" : "pointer",
              }}
            >
              {props.extractingBatch ? <RefreshCw size={15} className="animate-spin" /> : <Zap size={15} />}
              {props.extractingBatch
                ? `Extraindo ${missingItems.length} vídeo(s)...`
                : `Extrair ${missingItems.length} ${missingItems.length === 1 ? "Vídeo" : "Vídeos"} em Lote`}
            </button>
          )}
        </div>
      </div>

      {/* Painel de Cobertura de Vídeos Reais + Lista Clicável de Faltantes */}
      <div
        style={{
          background: allVideosReady ? "rgba(16, 185, 129, 0.14)" : "rgba(245, 158, 11, 0.14)",
          border: `1px solid ${allVideosReady ? "rgba(52, 211, 153, 0.45)" : "rgba(251, 191, 36, 0.5)"}`,
          borderRadius: "14px",
          padding: "12px 16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 800, fontSize: "0.9rem", color: allVideosReady ? "#6ee7b7" : "#fde68a" }}>
            {allVideosReady ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
            <span>
              Cobertura de Vídeos Reais: {withVideoCount} de {props.productCount} produtos prontos
              {allVideosReady ? " (100% vídeos reais!)" : ` — faltam ${missingItems.length}`}
            </span>
          </div>

          {missingItems.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMissingList((v) => !v)}
              style={{
                background: "rgba(255,255,255,0.12)",
                border: "none",
                color: "#fff",
                borderRadius: "8px",
                padding: "4px 10px",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              {showMissingList ? "Ocultar links faltantes" : "Ver links faltantes"}
              {showMissingList ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>

        {missingItems.length > 0 && showMissingList && (
          <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "6px", maxHeight: "220px", overflowY: "auto" }}>
            {missingItems.map((m) => (
              <div
                key={m.index}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  flexWrap: "wrap",
                  background: "rgba(15, 23, 42, 0.65)",
                  padding: "8px 12px",
                  borderRadius: "10px",
                  fontSize: "0.82rem",
                }}
              >
                <span style={{ color: "#f1f5f9", fontWeight: 600, flex: "1 1 260px" }}>
                  <strong style={{ color: "#fbbf24" }}>#{m.number}</strong> {m.name.slice(0, 62)}
                </span>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {m.shopeeUrl && (
                    <a
                      href={m.shopeeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "4px 10px",
                        borderRadius: "8px",
                        background: "rgba(59,130,246,0.22)",
                        color: "#93c5fd",
                        textDecoration: "none",
                        fontWeight: 700,
                        fontSize: "0.76rem",
                      }}
                    >
                      <ExternalLink size={12} /> Abrir na Shopee
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => props.onOpenAttachModal(m.index)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "4px 10px",
                      borderRadius: "8px",
                      background: "#f97316",
                      color: "#fff",
                      border: "none",
                      fontWeight: 800,
                      fontSize: "0.76rem",
                      cursor: "pointer",
                    }}
                  >
                    <Video size={12} /> Anexar / Subir MP4
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onReplaceProduct(m.index)}
                    style={{
                      padding: "4px 10px",
                      borderRadius: "8px",
                      background: "rgba(255,255,255,0.12)",
                      color: "#e2e8f0",
                      border: "none",
                      fontWeight: 700,
                      fontSize: "0.76rem",
                      cursor: "pointer",
                    }}
                  >
                    Trocar Produto
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Barra de Progresso ao Vivo durante Render Assíncrono */}
      {props.generatingVideo && props.renderJob && (
        <div style={{ background: "rgba(15, 23, 42, 0.85)", border: "1px solid rgba(129, 140, 248, 0.45)", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", marginBottom: "8px", flexWrap: "wrap" }}>
            <span style={{ fontWeight: 800, fontSize: "0.9rem", color: "#e0e7ff" }}>
              {props.renderJob.stage}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ fontWeight: 900, fontSize: "0.95rem", color: "#fbbf24" }}>
                {props.renderJob.percent}%
              </span>
              <button
                type="button"
                onClick={props.onCancelRender}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "5px 10px",
                  borderRadius: "8px",
                  border: "1px solid rgba(248,113,113,0.5)",
                  background: "rgba(239,68,68,0.2)",
                  color: "#fca5a5",
                  fontWeight: 800,
                  fontSize: "0.76rem",
                  cursor: "pointer",
                }}
              >
                <Square size={11} /> Cancelar
              </button>
            </div>
          </div>

          <div style={{ height: "10px", borderRadius: "999px", background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.max(3, props.renderJob.percent)}%`,
                height: "100%",
                background: "linear-gradient(90deg, #f97316, #fbbf24)",
                transition: "width 0.35s ease",
              }}
            />
          </div>

          {props.renderJob.logs.length > 0 && (
            <div style={{ marginTop: "8px" }}>
              <button
                type="button"
                onClick={() => setShowLogs((v) => !v)}
                style={{ background: "none", border: "none", color: "#94a3b8", fontSize: "0.76rem", fontWeight: 700, cursor: "pointer", padding: 0 }}
              >
                {showLogs ? "Ocultar log técnico ▲" : `Ver log técnico (${props.renderJob.logs.length} eventos) ▼`}
              </button>
              {showLogs && (
                <pre style={{ marginTop: "6px", background: "#020617", color: "#94a3b8", padding: "10px", borderRadius: "8px", fontSize: "0.74rem", maxHeight: "150px", overflowY: "auto", whiteSpace: "pre-wrap" }}>
                  {props.renderJob.logs.slice(-20).join("\n")}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
