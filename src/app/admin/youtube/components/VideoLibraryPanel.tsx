"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Download,
  Trash2,
  RefreshCw,
  Film,
  Smartphone,
  Image as ImageIcon,
  Play,
  ClipboardList,
  Cloud,
  CloudUpload,
  Search,
} from "lucide-react";
import { safeResponseJson } from "@/lib/safeJson";
import type { LibraryVideoItem } from "@/app/api/admin/youtube/library/route";
import { LibraryPostingKitPanel } from "./LibraryPostingKitPanel";

export function VideoLibraryPanel({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const [items, setItems] = useState<LibraryVideoItem[]>([]);
  const [counts, setCounts] = useState({ all: 0, long16x9: 0, shorts9x16: 0, cloud: 0 });
  const [cloudStorageConfigured, setCloudStorageConfigured] = useState(false);
  const [isCloudRuntime, setIsCloudRuntime] = useState(false);
  const [filter, setFilter] = useState<"all" | "16:9" | "9:16" | "cloud">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [batchSyncing, setBatchSyncing] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; label: string } | null>(null);
  const batchCancelRef = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const panelTopRef = useRef<HTMLDivElement | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/youtube/library");
      const data = await safeResponseJson(res);
      if (data.success) {
        setItems(data.items || []);
        setCounts(data.counts || { all: 0, long16x9: 0, shorts9x16: 0, cloud: 0 });
        setCloudStorageConfigured(Boolean(data.cloudStorageConfigured));
        setIsCloudRuntime(Boolean(data.isCloudRuntime));
        onCountChange?.(data.counts?.all ?? 0);
      }
    } catch (e) {
      console.warn("Erro ao carregar biblioteca:", e);
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const activeItem = items.find((i) => i.id === selectedId) || null;

  function handleSelectItem(item: LibraryVideoItem) {
    setSelectedId(item.id);
    setTimeout(() => {
      panelTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  async function handleQuickPublish(item: LibraryVideoItem) {
    setPublishingId(item.id);
    try {
      const res = await fetch("/api/admin/youtube/library/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, postingKit: item.postingKit }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao publicar vídeo na nuvem");
      await loadLibrary();
      setSelectedId(item.id);
    } catch (e: any) {
      alert(e.message || "Falha ao enviar para o Site Principal");
    } finally {
      setPublishingId(null);
    }
  }

  const pendingCloudItems = items.filter(
    (it) => !it.isPublishedToCloud && !/^(test_|teste[-_]|debug-)/i.test(it.filename)
  );
  const cloudUsedMB = Number(
    items
      .filter((it) => it.isPublishedToCloud)
      .reduce((acc, it) => acc + (Number(it.sizeMB) || 0), 0)
      .toFixed(1)
  );

  async function handleBatchSyncAll() {
    if (pendingCloudItems.length === 0) return;
    const totalPendingMB = pendingCloudItems.reduce((a, b) => a + (b.sizeMB || 0), 0);
    if (
      !confirm(
        `Enviar ${pendingCloudItems.length} vídeo(s) pendente(s) (${totalPendingMB.toFixed(0)} MB) para a Biblioteca do Site Principal? (Vídeos de teste/debug são ignorados automaticamente.)`
      )
    ) {
      return;
    }

    batchCancelRef.current = false;
    setBatchSyncing(true);
    let okCount = 0;

    for (let i = 0; i < pendingCloudItems.length; i++) {
      if (batchCancelRef.current) break;
      const item = pendingCloudItems[i];
      setBatchProgress({
        current: i + 1,
        total: pendingCloudItems.length,
        label: item.title.slice(0, 48),
      });
      try {
        const res = await fetch("/api/admin/youtube/library/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, postingKit: item.postingKit }),
        });
        if (res.ok) okCount++;
      } catch {}
    }

    setBatchSyncing(false);
    setBatchProgress(null);
    await loadLibrary();
    alert(`☁️ Sincronização finalizada: ${okCount} de ${pendingCloudItems.length} vídeo(s) liberados no Site Principal!`);
  }

  async function handleDelete(item: LibraryVideoItem) {
    const msg =
      item.source === "cloud"
        ? `Remover "${item.title}" da nuvem (Site Principal)?`
        : `Excluir permanentemente "${item.title}"?`;
    if (!confirm(msg)) return;
    setDeletingId(item.id);
    try {
      const res = await fetch("/api/admin/youtube/library", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, dbId: item.dbId }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao excluir");
      if (selectedId === item.id) setSelectedId(null);
      await loadLibrary();
    } catch (e: any) {
      alert(e.message || "Falha ao excluir vídeo");
    } finally {
      setDeletingId(null);
    }
  }

  const visibleItems = items.filter((it) => {
    if (filter === "16:9" && it.format !== "16:9") return false;
    if (filter === "9:16" && it.format !== "9:16") return false;
    if (filter === "cloud" && !it.isPublishedToCloud) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const hay = `${it.title} ${it.filename} ${it.postingKit.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div ref={panelTopRef} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "20px", padding: "1.75rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "1.25rem" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 900, color: "#0f172a" }}>
            Biblioteca de Vídeos & Gabaritos ({counts.all})
          </h2>
          <p style={{ margin: "2px 0 0 0", fontSize: "0.86rem", color: "#64748b" }}>
            Clique em qualquer vídeo para abrir o <strong>Gabarito Completo de Postagem</strong> (Título, Comentário Fixado, Descrição, Tags e Link) e baixar o MP4 no PC ou no Site Principal.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          {[
            { id: "all", label: `Todos (${counts.all})` },
            { id: "16:9", label: `YouTube 16:9 (${counts.long16x9})` },
            { id: "9:16", label: `Shorts 9:16 (${counts.shorts9x16})` },
            { id: "cloud", label: `☁️ No Site (${counts.cloud})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id as any)}
              style={{
                padding: "7px 13px",
                borderRadius: "10px",
                border: filter === f.id ? "none" : "1px solid #cbd5e1",
                background: filter === f.id ? "#FF5722" : "#f8fafc",
                color: filter === f.id ? "#fff" : "#334155",
                fontWeight: 800,
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={loadLibrary}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "7px 12px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              background: "#fff",
              color: "#0f172a",
              fontWeight: 700,
              fontSize: "0.8rem",
              cursor: "pointer",
            }}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Atualizar
          </button>
        </div>
      </div>

      {/* Barra de busca rápida + Sincronização em lote com o Site Principal */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", marginBottom: "1.25rem" }}>
        <div style={{ position: "relative", flex: "1 1 280px", maxWidth: "420px" }}>
          <Search size={15} color="#94a3b8" style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)" }} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar vídeo por produto, tema ou tag..."
            style={{
              width: "100%",
              padding: "9px 12px 9px 36px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              fontSize: "0.84rem",
              boxSizing: "border-box",
            }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: "0.78rem",
              fontWeight: 800,
              color: cloudStorageConfigured ? "#166534" : "#92400e",
              background: cloudStorageConfigured ? "#f0fdf4" : "#fef3c7",
              border: `1px solid ${cloudStorageConfigured ? "#86efac" : "#fde68a"}`,
              padding: "6px 12px",
              borderRadius: "10px",
            }}
          >
            ☁️ {counts.cloud} no Site Principal ({cloudUsedMB} MB usados)
            {cloudStorageConfigured && !isCloudRuntime ? " • Envio automático ATIVO" : ""}
          </span>

          {!isCloudRuntime && cloudStorageConfigured && pendingCloudItems.length > 0 && !batchSyncing && (
            <button
              type="button"
              onClick={handleBatchSyncAll}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                borderRadius: "10px",
                border: "none",
                background: "#2563eb",
                color: "#fff",
                fontWeight: 800,
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              <CloudUpload size={15} />
              Enviar Pendentes p/ o Site ({pendingCloudItems.length})
            </button>
          )}
        </div>
      </div>

      {batchSyncing && batchProgress && (
        <div style={{ marginBottom: "1.25rem", background: "#eff6ff", border: "1px solid #93c5fd", borderRadius: "12px", padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.84rem", fontWeight: 800, color: "#1e3a8a" }}>
            <RefreshCw size={15} className="animate-spin" />
            <span>
              Enviando para o Site Principal ({batchProgress.current}/{batchProgress.total}): {batchProgress.label}...
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              batchCancelRef.current = true;
            }}
            style={{ padding: "5px 10px", borderRadius: "8px", border: "1px solid #fca5a5", background: "#fff", color: "#dc2626", fontWeight: 800, fontSize: "0.75rem", cursor: "pointer" }}
          >
            Parar fila
          </button>
        </div>
      )}

      {/* Painel do Vídeo Selecionado (Player + Gabarito de Postagem + Download/Nuvem) */}
      {activeItem && (
        <LibraryPostingKitPanel
          item={activeItem}
          isCloudRuntime={isCloudRuntime}
          cloudStorageConfigured={cloudStorageConfigured}
          onClose={() => setSelectedId(null)}
          onUpdated={loadLibrary}
        />
      )}

      {/* Aviso orientativo no Site Principal quando ainda não há vídeos publicados na nuvem */}
      {isCloudRuntime && !loading && counts.all === 0 && (
        <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "16px", padding: "1.5rem", textAlign: "center", color: "#1e3a8a" }}>
          <Cloud size={34} style={{ margin: "0 auto 8px auto", color: "#2563eb" }} />
          <div style={{ fontWeight: 900, fontSize: "1rem", marginBottom: "6px" }}>
            Nenhum vídeo publicado no Site Principal ainda
          </div>
          <p style={{ margin: 0, fontSize: "0.86rem", color: "#334155", maxWidth: "560px", marginInline: "auto", lineHeight: 1.55 }}>
            No seu computador local (<code>http://localhost:3000/admin/youtube</code>), abra a aba <strong>Biblioteca de Vídeos</strong> e clique em <strong>☁️ Liberar no Site Principal</strong> nos vídeos que deseja baixar pelo celular ou por aqui — eles aparecerão na hora com o MP4 + Gabarito Completo (Título, Comentário Fixado, Descrição e Tags)!
          </p>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: "center", padding: "3rem", color: "#64748b" }}>
          Carregando biblioteca de vídeos e gabaritos...
        </div>
      ) : visibleItems.length === 0 ? (
        !isCloudRuntime ? (
          <div style={{ textAlign: "center", padding: "3rem", color: "#64748b" }}>
            Nenhum vídeo encontrado nesse filtro.
          </div>
        ) : null
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: "1.2rem" }}>
          {visibleItems.map((item) => {
            const isSelected = selectedId === item.id;
            const isPub = publishingId === item.id;
            return (
              <div
                key={item.id}
                style={{
                  border: isSelected ? "2px solid #FF5722" : "1px solid #e2e8f0",
                  borderRadius: "16px",
                  overflow: "hidden",
                  background: isSelected ? "#fff7ed" : "#f8fafc",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  transition: "border-color 0.15s ease",
                }}
              >
                <div>
                  <div
                    onClick={() => handleSelectItem(item)}
                    style={{
                      position: "relative",
                      aspectRatio: "16/9",
                      background: "#0f172a",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                    }}
                  >
                    {item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt={item.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <video src={item.videoUrl} muted preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    )}
                    <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.28)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <div style={{ width: "46px", height: "46px", borderRadius: "50%", background: "rgba(255,87,34,0.92)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Play size={20} />
                      </div>
                    </div>
                    <span
                      style={{
                        position: "absolute",
                        top: "8px",
                        left: "8px",
                        background: item.format === "16:9" ? "#2563eb" : "#0f172a",
                        color: "#fff",
                        padding: "3px 9px",
                        borderRadius: "8px",
                        fontSize: "0.72rem",
                        fontWeight: 800,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      {item.format === "16:9" ? <Film size={12} /> : <Smartphone size={12} />}
                      {item.format}
                    </span>

                    {item.isPublishedToCloud && (
                      <span
                        style={{
                          position: "absolute",
                          top: "8px",
                          right: "8px",
                          background: "rgba(22, 163, 74, 0.92)",
                          color: "#fff",
                          padding: "3px 8px",
                          borderRadius: "8px",
                          fontSize: "0.7rem",
                          fontWeight: 800,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                        }}
                      >
                        <Cloud size={11} /> No Site
                      </span>
                    )}

                    <span style={{ position: "absolute", bottom: "8px", right: "8px", background: "rgba(0,0,0,0.75)", color: "#fff", padding: "2px 8px", borderRadius: "6px", fontSize: "0.72rem", fontWeight: 700 }}>
                      {item.sizeMB} MB
                    </span>
                  </div>

                  <div style={{ padding: "12px", cursor: "pointer" }} onClick={() => handleSelectItem(item)}>
                    <div style={{ fontWeight: 800, fontSize: "0.9rem", color: "#0f172a", lineHeight: 1.35, marginBottom: "4px" }}>
                      {item.title.slice(0, 68)}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.74rem", color: "#64748b", gap: "6px" }}>
                      <span>{new Date(item.createdAt).toLocaleString("pt-BR")}</span>
                      <span style={{ color: "#ea580c", fontWeight: 700 }}>{item.postingKit.tags.length} tags</span>
                    </div>
                  </div>
                </div>

                <div style={{ padding: "10px 12px 12px 12px", display: "flex", gap: "6px", flexWrap: "wrap", borderTop: "1px solid #e2e8f0" }}>
                  <button
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    style={{
                      flex: "1 1 115px",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "5px",
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "none",
                      background: isSelected ? "#FF5722" : "#0f172a",
                      color: "#fff",
                      fontWeight: 800,
                      fontSize: "0.76rem",
                      cursor: "pointer",
                    }}
                  >
                    <ClipboardList size={14} /> Gabarito
                  </button>

                  <a
                    href={item.downloadUrl}
                    download={item.filename}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "5px",
                      padding: "7px 10px",
                      borderRadius: "8px",
                      background: "#16a34a",
                      color: "#fff",
                      fontWeight: 800,
                      fontSize: "0.76rem",
                      textDecoration: "none",
                    }}
                  >
                    <Download size={14} /> MP4
                  </a>

                  {!isCloudRuntime && !item.isPublishedToCloud && (
                    <button
                      type="button"
                      onClick={() => handleQuickPublish(item)}
                      disabled={isPub}
                      title="Liberar para download no Site Principal (Vercel)"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "4px",
                        padding: "7px 9px",
                        borderRadius: "8px",
                        border: "none",
                        background: "#2563eb",
                        color: "#fff",
                        fontWeight: 800,
                        fontSize: "0.74rem",
                        cursor: isPub ? "not-allowed" : "pointer",
                      }}
                    >
                      {isPub ? <RefreshCw size={13} className="animate-spin" /> : <CloudUpload size={13} />}
                      Site
                    </button>
                  )}

                  {item.thumbnailUrl && item.format === "16:9" && (
                    <a
                      href={item.thumbnailDownloadUrl || item.thumbnailUrl}
                      download={item.filename.replace(/\.mp4$/i, "-thumb.png")}
                      title="Baixar Thumbnail"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "7px 9px",
                        borderRadius: "8px",
                        background: "#f97316",
                        color: "#fff",
                        fontWeight: 800,
                        fontSize: "0.76rem",
                        textDecoration: "none",
                      }}
                    >
                      <ImageIcon size={14} />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    disabled={deletingId === item.id}
                    title="Excluir vídeo"
                    style={{
                      padding: "7px 9px",
                      borderRadius: "8px",
                      border: "1px solid #fecaca",
                      background: "#fef2f2",
                      color: "#dc2626",
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
