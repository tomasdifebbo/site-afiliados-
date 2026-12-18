"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Store,
  Vote,
} from "lucide-react";
import type {
  CommunityPostMode,
  GeneratedCommunityPost,
} from "@/lib/youtubeCommunityPosts";
import { safeResponseJson } from "@/lib/safeJson";

const YT_STUDIO_POSTS_URL =
  "https://studio.youtube.com/channel/UCP2Ammhr1IovS-JTaCAVAAw/content/posts";

export function CommunityPostGenerator() {
  const [mode, setMode] = useState<CommunityPostMode>("poll_products");
  const [post, setPost] = useState<GeneratedCommunityPost | null>(null);
  const [editableText, setEditableText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const generate = useCallback(async (nextMode: CommunityPostMode, randomize = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/youtube/community-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: nextMode, randomize }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !data?.success || !data.post) {
        setError(data?.error || "Não foi possível gerar o post.");
        return;
      }
      setPost(data.post);
      setEditableText(data.post.postText);
    } catch (err: any) {
      setError(err?.message || "Erro de conexão.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void generate("poll_products", false);
  }, [generate]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
  };

  return (
    <div
      style={{
        background: "#ffffff",
        borderRadius: "20px",
        padding: "1.5rem",
        border: "1px solid #e2e8f0",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "1rem",
        }}
      >
        <div>
          <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.25rem", fontWeight: 900, color: "#0f172a", margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
            <MessageSquarePlus size={20} color="#ff5a1f" />
            Gerador de Posts &amp; Enquetes — Aba Comunidade do YouTube
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "#64748b" }}>
            Posts da Comunidade têm <strong>links 100% clicáveis</strong> (diferente dos comentários de Shorts) e alcançam até quem ainda não é inscrito!
          </p>
        </div>

        <a
          href={YT_STUDIO_POSTS_URL}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 15px",
            borderRadius: "10px",
            background: "#dc2626",
            color: "#fff",
            fontWeight: 800,
            fontSize: "0.82rem",
            textDecoration: "none",
          }}
        >
          Abrir YouTube Studio → Posts <ExternalLink size={14} />
        </a>
      </div>

      {/* Seletor de modelo */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "1.1rem" }}>
        {(
          [
            { id: "poll_products", label: "🗳️ Enquete Mais Clicados", icon: Vote },
            { id: "stores_showcase", label: "🏪 Lojas Oficiais c/ Cupom", icon: Store },
            { id: "flash_deals", label: "⚡ Ofertas Relâmpago", icon: Flame },
          ] as const
        ).map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                void generate(item.id, false);
              }}
              style={{
                padding: "9px 14px",
                borderRadius: "12px",
                border: active ? "1.5px solid #ff5a1f" : "1px solid #cbd5e1",
                background: active ? "#fff1ec" : "#f8fafc",
                color: active ? "#ee4d2d" : "#334155",
                fontWeight: 800,
                fontSize: "0.82rem",
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          );
        })}

        <button
          type="button"
          disabled={loading}
          onClick={() => void generate(mode, true)}
          style={{
            marginLeft: "auto",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 14px",
            borderRadius: "12px",
            border: "1px solid #cbd5e1",
            background: "#0f172a",
            color: "#fff",
            fontWeight: 800,
            fontSize: "0.82rem",
            cursor: loading ? "not-allowed" : "pointer",
          }}
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Sortear Nova Combinação
        </button>
      </div>

      {error && (
        <div style={{ padding: "10px 12px", borderRadius: "10px", background: "#fef2f2", color: "#b91c1c", fontSize: "0.84rem", marginBottom: "1rem" }}>
          ⚠️ {error}
        </div>
      )}

      {post && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.25rem" }}>
          {/* Texto do Post */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
              <strong style={{ fontSize: "0.88rem", color: "#0f172a" }}>📝 Texto do Post (com links rastreados `utm_source=yt_community`)</strong>
              <button
                type="button"
                onClick={() => copyText("postText", editableText)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "6px 12px",
                  borderRadius: "8px",
                  border: "none",
                  background: copiedKey === "postText" ? "#16a34a" : "#ff5a1f",
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                }}
              >
                {copiedKey === "postText" ? <Check size={14} /> : <Copy size={14} />}
                {copiedKey === "postText" ? "Texto Copiado!" : "Copiar Texto"}
              </button>
            </div>
            <textarea
              value={editableText}
              onChange={(e) => setEditableText(e.target.value)}
              rows={13}
              style={{
                width: "100%",
                padding: "0.9rem",
                borderRadius: "12px",
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                fontSize: "0.85rem",
                lineHeight: 1.55,
                fontFamily: "inherit",
                color: "#0f172a",
              }}
            />
            <div style={{ marginTop: "8px", padding: "9px 12px", borderRadius: "10px", background: "#ecfdf5", border: "1px solid #a7f3d0", fontSize: "0.78rem", color: "#065f46" }}>
              💡 {post.tip}
            </div>
          </div>

          {/* Opções da Enquete + Imagens */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                <strong style={{ fontSize: "0.86rem", color: "#0f172a" }}>🗳️ Opções da Enquete (máx. 65 caracteres)</strong>
                <button
                  type="button"
                  onClick={() => copyText("allOpts", post.pollOptions.join("\n"))}
                  style={{
                    padding: "4px 9px",
                    borderRadius: "7px",
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {copiedKey === "allOpts" ? "✅ Copiado" : "Copiar todas"}
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
                {post.pollOptions.map((opt, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      padding: "7px 10px",
                      borderRadius: "9px",
                      background: "#fff",
                      border: "1px solid #e2e8f0",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      color: "#1e293b",
                    }}
                  >
                    <span>
                      {idx + 1}. {opt}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(`opt-${idx}`, opt)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        border: "1px solid #e2e8f0",
                        background: copiedKey === `opt-${idx}` ? "#dcfce7" : "#f8fafc",
                        color: copiedKey === `opt-${idx}` ? "#15803d" : "#475569",
                        fontSize: "0.7rem",
                        fontWeight: 800,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      {copiedKey === `opt-${idx}` ? <Check size={11} /> : <Copy size={11} />}
                      {copiedKey === `opt-${idx}` ? "OK" : "Copiar"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {post.images.length > 0 && (
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "1rem" }}>
                <strong style={{ fontSize: "0.86rem", color: "#0f172a", display: "block", marginBottom: "8px" }}>
                  🖼️ Imagens para &ldquo;Enquete com Imagens&rdquo; no YouTube
                </strong>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "8px" }}>
                  {post.images.map((img, i) => (
                    <div
                      key={i}
                      style={{
                        background: "#fff",
                        border: "1px solid #e2e8f0",
                        borderRadius: "10px",
                        padding: "6px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "5px",
                      }}
                    >
                      <img
                        src={img.imageUrl}
                        alt={img.label}
                        style={{ width: "100%", height: "90px", objectFit: "contain", borderRadius: "6px" }}
                      />
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {img.label}
                      </div>
                      <a
                        href={img.imageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "4px",
                          padding: "4px 6px",
                          borderRadius: "6px",
                          background: "#0f172a",
                          color: "#fff",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          textDecoration: "none",
                        }}
                      >
                        <Download size={11} /> Abrir / Salvar
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
