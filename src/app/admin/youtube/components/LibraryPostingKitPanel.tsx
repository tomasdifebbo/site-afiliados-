"use client";

import { useState, useEffect } from "react";
import {
  Copy,
  Check,
  Download,
  Image as ImageIcon,
  CloudUpload,
  Cloud,
  Save,
  Tag,
  X,
  Link2,
  FileText,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { safeResponseJson } from "@/lib/safeJson";
import { formatHashtagsFromTags, type VideoPostingKit } from "@/lib/videoPostingKit";
import type { LibraryVideoItem } from "@/app/api/admin/youtube/library/route";

interface LibraryPostingKitPanelProps {
  item: LibraryVideoItem;
  isCloudRuntime: boolean;
  cloudStorageConfigured: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export function LibraryPostingKitPanel({
  item,
  isCloudRuntime,
  cloudStorageConfigured,
  onClose,
  onUpdated,
}: LibraryPostingKitPanelProps) {
  const [kit, setKit] = useState<VideoPostingKit>(item.postingKit);
  const [newTag, setNewTag] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [needsBlobSetup, setNeedsBlobSetup] = useState(false);
  const [showScript, setShowScript] = useState(false);

  useEffect(() => {
    setKit(item.postingKit);
    setSaveNotice(null);
    setPublishError(null);
    setNeedsBlobSetup(false);
    setShowScript(false);
  }, [item]);

  const tagsComma = kit.tags.join(", ");
  const hashtagsLine = (kit.hashtags?.length ? kit.hashtags : formatHashtagsFromTags(kit.tags)).join(" ");

  function copyText(key: string, value: string) {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
  }

  function handleAddTag(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newTag.replace(/^#+/, "").replace(/[,]+/g, " ").trim().toLowerCase();
    if (!cleaned) return;
    if (!kit.tags.some((t) => t.toLowerCase() === cleaned)) {
      const nextTags = [...kit.tags, cleaned];
      setKit((prev) => ({ ...prev, tags: nextTags, hashtags: formatHashtagsFromTags(nextTags) }));
    }
    setNewTag("");
  }

  function handleRemoveTag(target: string) {
    const nextTags = kit.tags.filter((t) => t !== target);
    setKit((prev) => ({ ...prev, tags: nextTags, hashtags: formatHashtagsFromTags(nextTags) }));
  }

  async function handleSaveKit() {
    setSaving(true);
    setSaveNotice(null);
    try {
      const res = await fetch("/api/admin/youtube/library", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          dbId: item.dbId,
          format: item.format,
          postingKit: kit,
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao salvar gabarito");
      setSaveNotice(
        data.cloudUpdated
          ? "✅ Gabarito salvo e sincronizado no Site Principal!"
          : "✅ Gabarito salvo com sucesso!"
      );
      onUpdated();
    } catch (e: any) {
      alert(e.message || "Falha ao salvar gabarito");
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishToCloud() {
    setPublishing(true);
    setPublishError(null);
    setNeedsBlobSetup(false);
    try {
      const res = await fetch("/api/admin/youtube/library/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          postingKit: kit,
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) {
        if (data.needsBlobSetup) setNeedsBlobSetup(true);
        throw new Error(data.error || "Erro ao publicar vídeo no site principal");
      }
      setSaveNotice("☁️ Vídeo e Gabarito liberados no Site Principal! Já pode baixar pelo celular ou PC.");
      onUpdated();
    } catch (e: any) {
      setPublishError(e.message || "Falha ao enviar para a nuvem");
    } finally {
      setPublishing(false);
    }
  }

  async function handleUnpublishFromCloud() {
    if (!confirm("Remover este vídeo apenas da nuvem (Site Principal)? O arquivo no seu PC local continuará salvo.")) return;
    setPublishing(true);
    try {
      const res = await fetch("/api/admin/youtube/library", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, cloudOnly: true }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao remover da nuvem");
      setSaveNotice("Removido da nuvem. O arquivo local continua intacto.");
      onUpdated();
    } catch (e: any) {
      alert(e.message || "Falha ao remover da nuvem");
    } finally {
      setPublishing(false);
    }
  }

  const copyBtn = (key: string, text: string, label: string, accent = false) => (
    <button
      type="button"
      onClick={() => copyText(key, text)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        padding: "5px 11px",
        borderRadius: "8px",
        border: accent ? "none" : "1px solid #cbd5e1",
        background: copiedKey === key ? "#16a34a" : accent ? "#FF5722" : "#fff",
        color: copiedKey === key || accent ? "#fff" : "#0f172a",
        fontSize: "0.75rem",
        fontWeight: 800,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {copiedKey === key ? <Check size={13} /> : <Copy size={13} />}
      {copiedKey === key ? "Copiado!" : label}
    </button>
  );

  return (
    <div
      style={{
        marginBottom: "1.75rem",
        background: "#fff",
        border: "2px solid #FF5722",
        borderRadius: "20px",
        overflow: "hidden",
        boxShadow: "0 14px 36px -8px rgba(15, 23, 42, 0.16)",
      }}
    >
      {/* Cabeçalho do Gabarito */}
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)",
          color: "#fff",
          padding: "1rem 1.4rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "2px" }}>
            <span style={{ background: "#FF5722", padding: "2px 8px", borderRadius: "6px", fontSize: "0.72rem", fontWeight: 900 }}>
              {item.format}
            </span>
            <span style={{ fontSize: "0.75rem", color: "#cbd5e1", fontWeight: 700 }}>{item.sizeMB} MB</span>
            {item.isPublishedToCloud ? (
              <span style={{ background: "rgba(34,197,94,0.22)", border: "1px solid #4ade80", color: "#86efac", padding: "2px 9px", borderRadius: "999px", fontSize: "0.72rem", fontWeight: 800 }}>
                ☁️ Liberado no Site Principal
              </span>
            ) : (
              <span style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0", padding: "2px 9px", borderRadius: "999px", fontSize: "0.72rem", fontWeight: 700 }}>
                💻 Somente no PC Local
              </span>
            )}
          </div>
          <h3 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 900 }}>
            📋 Gabarito de Postagem & Download — {item.title.slice(0, 72)}
          </h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            background: "rgba(255,255,255,0.14)",
            border: "none",
            color: "#fff",
            borderRadius: "10px",
            padding: "7px 12px",
            fontWeight: 800,
            fontSize: "0.8rem",
            cursor: "pointer",
          }}
        >
          <X size={15} /> Fechar
        </button>
      </div>

      {/* Corpo em 2 colunas: Player/Downloads à esquerda + Gabarito completo à direita */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
          gap: "1.5rem",
          padding: "1.4rem",
          alignItems: "start",
        }}
      >
        {/* Coluna Esquerda: Player + Botões de Download + Sincronização com Site Principal */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ background: "#090a0f", borderRadius: "16px", padding: "10px", textAlign: "center" }}>
            <video
              key={item.videoUrl}
              src={item.videoUrl}
              controls
              playsInline
              style={{
                width: "100%",
                maxWidth: item.format === "9:16" ? "260px" : "100%",
                aspectRatio: item.format === "9:16" ? "9 / 16" : "16 / 9",
                objectFit: "cover",
                borderRadius: "10px",
                background: "#000",
                display: "block",
                margin: "0 auto",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <a
              href={item.downloadUrl}
              download={item.filename}
              style={{
                flex: 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "11px 16px",
                borderRadius: "12px",
                background: "#16a34a",
                color: "#fff",
                fontWeight: 900,
                fontSize: "0.9rem",
                textDecoration: "none",
                boxShadow: "0 4px 12px rgba(22,163,74,0.28)",
              }}
            >
              <Download size={17} /> Baixar Vídeo MP4 ({item.sizeMB} MB)
            </a>

            {item.thumbnailUrl && (
              <a
                href={item.thumbnailDownloadUrl || item.thumbnailUrl}
                download={item.filename.replace(/\.mp4$/i, "-thumb.png")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  padding: "11px 14px",
                  borderRadius: "12px",
                  background: "#f97316",
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: "0.84rem",
                  textDecoration: "none",
                }}
              >
                <ImageIcon size={16} /> Thumb
              </a>
            )}
          </div>

          {/* Box de Disponibilidade no Site Principal (Vercel) */}
          <div
            style={{
              background: item.isPublishedToCloud ? "#f0fdf4" : "#eff6ff",
              border: `1px solid ${item.isPublishedToCloud ? "#86efac" : "#bfdbfe"}`,
              borderRadius: "14px",
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            <div style={{ fontWeight: 800, fontSize: "0.84rem", color: item.isPublishedToCloud ? "#166534" : "#1e3a8a", display: "flex", alignItems: "center", gap: "6px" }}>
              <Cloud size={16} />
              {item.isPublishedToCloud
                ? "Disponível para baixar direto no Site Principal!"
                : "Liberar este vídeo no Site Principal (Vercel / Celular)"}
            </div>

            {isCloudRuntime ? (
              <div style={{ fontSize: "0.78rem", color: "#15803d", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                <span>Você já está no Site Principal — clique em <strong>Baixar Vídeo MP4</strong> acima para salvar no celular ou PC.</span>
                {copyBtn("cloudLink", item.downloadUrl, "Copiar Link de Download")}
              </div>
            ) : (
              <>
                <div style={{ fontSize: "0.78rem", color: "#475569", lineHeight: 1.45 }}>
                  {item.isPublishedToCloud
                    ? `Publicado em ${item.cloudPublishedAt ? new Date(item.cloudPublishedAt).toLocaleString("pt-BR") : "nuvem"}. Qualquer ajuste salvo no gabarito sincroniza automaticamente.`
                    : "Como o site principal na Vercel não roda FFmpeg, envie este MP4 + Gabarito para a nuvem com 1 clique para poder baixar e postar pelo celular ou de qualquer lugar!"}
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handlePublishToCloud}
                    disabled={publishing}
                    style={{
                      flex: 1,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      padding: "9px 12px",
                      borderRadius: "10px",
                      border: "none",
                      background: publishing ? "#94a3b8" : "#2563eb",
                      color: "#fff",
                      fontWeight: 800,
                      fontSize: "0.8rem",
                      cursor: publishing ? "not-allowed" : "pointer",
                    }}
                  >
                    {publishing ? <RefreshCw size={14} className="animate-spin" /> : <CloudUpload size={15} />}
                    {publishing
                      ? "Enviando MP4 + Gabarito..."
                      : item.isPublishedToCloud
                      ? "Atualizar Vídeo + Gabarito no Site"
                      : "☁️ Liberar Download no Site Principal"}
                  </button>

                  {item.isPublishedToCloud && (
                    <button
                      type="button"
                      onClick={handleUnpublishFromCloud}
                      disabled={publishing}
                      title="Remove apenas da nuvem para liberar espaço (mantém no PC)"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "9px 10px",
                        borderRadius: "10px",
                        border: "1px solid #fecaca",
                        background: "#fff",
                        color: "#dc2626",
                        fontWeight: 700,
                        fontSize: "0.76rem",
                        cursor: "pointer",
                      }}
                    >
                      <Trash2 size={13} /> Tirar da Nuvem
                    </button>
                  )}
                </div>

                {!cloudStorageConfigured && !needsBlobSetup && (
                  <div style={{ fontSize: "0.74rem", color: "#92400e", background: "#fef3c7", padding: "7px 10px", borderRadius: "8px" }}>
                    💡 Para ativar o envio gratuito ao Site Principal, crie um <strong>Vercel Blob Store</strong> no projeto na Vercel e puxe <code>BLOB_READ_WRITE_TOKEN</code> para o <code>.env.local</code>.
                  </div>
                )}

                {publishError && (
                  <div style={{ fontSize: "0.78rem", color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", padding: "8px 10px", borderRadius: "8px", lineHeight: 1.45 }}>
                    ⚠️ {publishError}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Coluna Direita: Gabaritos Completos Prontos para Copiar e Colar */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {saveNotice && (
            <div style={{ background: "#dcfce7", border: "1px solid #86efac", color: "#166534", padding: "8px 12px", borderRadius: "10px", fontSize: "0.82rem", fontWeight: 700 }}>
              {saveNotice}
            </div>
          )}

          {/* 1. Título Principal + Opções High-CTR */}
          <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "14px", padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.84rem", color: "#9a3412" }}>🔥 Título do Vídeo</strong>
              {copyBtn("title", kit.title, "Copiar Título", true)}
            </div>
            <input
              type="text"
              value={kit.title}
              onChange={(e) => setKit((prev) => ({ ...prev, title: e.target.value }))}
              style={{ width: "100%", padding: "8px 10px", borderRadius: "9px", border: "1px solid #fdba74", fontSize: "0.86rem", fontWeight: 700, boxSizing: "border-box", background: "#fff" }}
            />
            {kit.viralTitles.length > 1 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginTop: "8px" }}>
                <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#c2410c" }}>Outras opções High-CTR (clique para usar):</span>
                {kit.viralTitles.map((t, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setKit((prev) => ({ ...prev, title: t }))}
                    style={{
                      textAlign: "left",
                      padding: "6px 9px",
                      borderRadius: "8px",
                      border: kit.title === t ? "1.5px solid #FF5722" : "1px solid #fed7aa",
                      background: kit.title === t ? "#ffedd5" : "#fff",
                      color: "#1e293b",
                      fontSize: "0.76rem",
                      fontWeight: kit.title === t ? 800 : 600,
                      cursor: "pointer",
                    }}
                  >
                    {kit.title === t ? "✅ " : `Opção ${idx + 1}: `}
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Comentário Fixado */}
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "14px", padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.84rem", color: "#166534" }}>📌 Comentário Fixado Oficial</strong>
              {copyBtn("pinned", kit.pinnedComment, "Copiar Comentário Fixado", true)}
            </div>
            <textarea
              value={kit.pinnedComment}
              onChange={(e) => setKit((prev) => ({ ...prev, pinnedComment: e.target.value }))}
              rows={4}
              style={{ width: "100%", padding: "9px 10px", borderRadius: "9px", border: "1px solid #86efac", fontSize: "0.82rem", lineHeight: 1.5, boxSizing: "border-box", background: "#fff", fontFamily: "inherit" }}
            />
          </div>

          {/* 3. Descrição / Legenda */}
          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>📝 Descrição / Legenda Completa</strong>
              {copyBtn("desc", kit.description, "Copiar Descrição")}
            </div>
            <textarea
              value={kit.description}
              onChange={(e) => setKit((prev) => ({ ...prev, description: e.target.value }))}
              rows={6}
              style={{ width: "100%", padding: "9px 10px", borderRadius: "9px", border: "1px solid #cbd5e1", fontSize: "0.81rem", lineHeight: 1.5, boxSizing: "border-box", background: "#fff", fontFamily: "inherit" }}
            />
          </div>

          {/* 4. Tags SEO (YouTube Studio) + Hashtags (TikTok/Kwai) */}
          <div style={{ background: "#fff", border: "1px solid #fed7aa", borderRadius: "14px", padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.84rem", color: "#9a3412", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                <Tag size={14} /> Tags do Vídeo ({kit.tags.length} • {tagsComma.length}/500 chars)
              </strong>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {copyBtn("tags", tagsComma, "Copiar Tags (YouTube)", true)}
                {copyBtn("hashtags", hashtagsLine, "# Hashtags")}
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", marginBottom: "8px" }}>
              {kit.tags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    background: "#fff7ed",
                    color: "#c2410c",
                    border: "1px solid #fdba74",
                    padding: "3px 9px",
                    borderRadius: "999px",
                    fontSize: "0.74rem",
                    fontWeight: 700,
                  }}
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    style={{ background: "none", border: "none", color: "#ea580c", cursor: "pointer", padding: 0, fontWeight: 900 }}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            <form onSubmit={handleAddTag} style={{ display: "flex", gap: "6px" }}>
              <input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="Adicionar tag extra..."
                style={{ flex: 1, padding: "6px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "0.78rem" }}
              />
              <button
                type="submit"
                style={{ padding: "6px 12px", borderRadius: "8px", border: "none", background: "#0f172a", color: "#fff", fontSize: "0.76rem", fontWeight: 800, cursor: "pointer" }}
              >
                + Tag
              </button>
            </form>
          </div>

          {/* 5. Link Oficial + Roteiro (opcional) + Botão Salvar */}
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {kit.maskedLink && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "8px 12px", flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0, flex: 1 }}>
                  <Link2 size={14} color="#FF5722" />
                  <code style={{ fontSize: "0.78rem", color: "#FF5722", fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {kit.maskedLink}
                  </code>
                </div>
                {copyBtn("link", kit.maskedLink, "Copiar Link")}
              </div>
            )}

            {kit.scriptText && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowScript((v) => !v)}
                  style={{ background: "none", border: "none", color: "#475569", fontSize: "0.78rem", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "5px", padding: 0 }}
                >
                  <FileText size={13} /> {showScript ? "Ocultar roteiro narrado ▲" : "Ver roteiro narrado ▼"}
                </button>
                {showScript && (
                  <pre style={{ marginTop: "6px", background: "#0f172a", color: "#e2e8f0", padding: "10px 12px", borderRadius: "10px", fontSize: "0.76rem", lineHeight: 1.55, whiteSpace: "pre-wrap", maxHeight: "180px", overflowY: "auto" }}>
                    {kit.scriptText}
                  </pre>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleSaveKit}
              disabled={saving}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "10px 16px",
                borderRadius: "12px",
                border: "none",
                background: saving ? "#94a3b8" : "#0f172a",
                color: "#fff",
                fontWeight: 800,
                fontSize: "0.86rem",
                cursor: saving ? "not-allowed" : "pointer",
              }}
            >
              {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
              {saving ? "Salvando Gabarito..." : "Salvar Alterações no Gabarito"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
