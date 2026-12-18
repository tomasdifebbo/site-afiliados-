"use client";

import { useEffect, useState } from "react";
import { Film, ImagePlus, Link2, RefreshCw, Sparkles, Trash2, Upload, ExternalLink } from "lucide-react";
import { safeResponseJson } from "@/lib/safeJson";

interface InvideoSlidesCardProps {
  productName: string;
  initialImageUrl?: string | null;
  shopeeUrl?: string | null;
  productId?: string | null;
  aspectRatio: "9:16" | "16:9";
  compact?: boolean;
  onVideoGenerated: (videoUrl: string, meta?: { slideCount?: number; durationSeconds?: number; editUrl?: string }) => void;
}

type TransitionOption = "fade" | "cross_zoom" | "slide_settle" | "light_leak";

export function InvideoSlidesCard({
  productName,
  initialImageUrl,
  shopeeUrl,
  productId,
  aspectRatio,
  compact = false,
  onVideoGenerated,
}: InvideoSlidesCardProps) {
  const [photos, setPhotos] = useState<string[]>(() => (initialImageUrl ? [initialImageUrl] : []));
  const [manualPhotoUrl, setManualPhotoUrl] = useState("");
  const [slideDuration, setSlideDuration] = useState<number>(2.5);
  const [transitionType, setTransitionType] = useState<TransitionOption>("fade");

  const [extractingPhotos, setExtractingPhotos] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastEditUrl, setLastEditUrl] = useState<string | null>(null);

  const [invideoAuth, setInvideoAuth] = useState<{
    checked: boolean;
    authenticated: boolean;
    userEmail?: string;
    pendingUrl?: string;
    pendingCode?: string;
  }>({ checked: false, authenticated: false });
  const [connectingInvideo, setConnectingInvideo] = useState(false);

  useEffect(() => {
    setPhotos(initialImageUrl ? [initialImageUrl] : []);
    setError(null);
    setLastEditUrl(null);
  }, [initialImageUrl, productName]);

  const checkInvideoAuth = async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/admin/youtube/invideo-auth", { cache: "no-store" });
      const data = await safeResponseJson(res);
      setInvideoAuth({
        checked: true,
        authenticated: Boolean(data.authenticated),
        userEmail: data.user?.email,
        pendingUrl: data.pendingLogin?.url,
        pendingCode: data.pendingLogin?.code,
      });
      return Boolean(data.authenticated);
    } catch {
      return false;
    }
  };

  useEffect(() => {
    checkInvideoAuth();
  }, []);

  const handleConnectInvideo = async () => {
    setConnectingInvideo(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/youtube/invideo-auth", { method: "POST" });
      const data = await safeResponseJson(res);
      if (data.authenticated) {
        await checkInvideoAuth();
      } else if (data.url && data.code) {
        setInvideoAuth((prev) => ({
          ...prev,
          checked: true,
          authenticated: false,
          pendingUrl: data.url,
          pendingCode: data.code,
        }));
      } else {
        throw new Error(data.error || "Não foi possível gerar código de conexão do invideo.");
      }
    } catch (err: any) {
      setError(err?.message || "Erro ao iniciar login do invideo.");
    } finally {
      setConnectingInvideo(false);
    }
  };

  const mergeUniquePhotos = (incoming: string[]) => {
    setPhotos((prev) => {
      const next = [...prev];
      for (const raw of incoming) {
        const clean = (raw || "").trim();
        if (clean && !next.includes(clean)) next.push(clean);
      }
      return next.slice(0, 10);
    });
  };

  const handleExtractShopeePhotos = async () => {
    setExtractingPhotos(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/shopee/extract-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: shopeeUrl || undefined,
          productId: productId || undefined,
          fallbackImageUrl: initialImageUrl || undefined,
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !Array.isArray(data.images) || data.images.length === 0) {
        throw new Error(data.error || "Não foi possível puxar mais fotos da Shopee.");
      }
      mergeUniquePhotos(data.images);
    } catch (err: any) {
      setError(err?.message || "Falha ao puxar fotos do anúncio.");
    } finally {
      setExtractingPhotos(false);
    }
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingPhotos(true);
    setError(null);
    try {
      const formData = new FormData();
      for (const f of files) formData.append("files", f);
      const res = await fetch("/api/admin/image/upload", {
        method: "POST",
        body: formData,
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !Array.isArray(data.imageUrls)) {
        throw new Error(data.error || "Falha ao enviar fotos.");
      }
      mergeUniquePhotos(data.imageUrls);
    } catch (err: any) {
      setError(err?.message || "Erro ao subir fotos.");
    } finally {
      setUploadingPhotos(false);
      e.target.value = "";
    }
  };

  const handleAddManualPhoto = () => {
    const clean = manualPhotoUrl.trim();
    if (!clean) return;
    if (!clean.startsWith("http://") && !clean.startsWith("https://") && !clean.startsWith("/")) {
      setError("Cole uma URL válida começando com https:// ou /.");
      return;
    }
    setError(null);
    mergeUniquePhotos([clean]);
    setManualPhotoUrl("");
  };

  const handleGenerateSlides = async () => {
    if (photos.length === 0) {
      setError("Adicione ao menos uma foto do anúncio para criar o slideshow.");
      return;
    }
    setGenerating(true);
    setError(null);
    setLastEditUrl(null);
    try {
      const res = await fetch("/api/admin/youtube/invideo-slides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName,
          imageUrls: photos,
          aspectRatio,
          slideDuration,
          transitionType,
        }),
      });
      const data = await safeResponseJson(res);
      if (res.status === 401 && data.requiresInvideoAuth) {
        await handleConnectInvideo();
        throw new Error("Autorize o invideo com o link e código abaixo e depois clique novamente para gerar.");
      }
      if (!res.ok || !data.success || !data.videoUrl) {
        throw new Error(data.error || "Falha ao criar slideshow no invideo.");
      }
      setLastEditUrl(data.editUrl || null);
      onVideoGenerated(data.videoUrl, {
        slideCount: data.slideCount,
        durationSeconds: data.durationSeconds,
        editUrl: data.editUrl,
      });
    } catch (err: any) {
      setError(err?.message || "Erro ao gerar slideshow no invideo.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div
      style={{
        background: "linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%)",
        borderRadius: compact ? "14px" : "16px",
        padding: compact ? "12px 14px" : "1.25rem",
        border: "1px solid #bfdbfe",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "6px", flexWrap: "wrap" }}>
        <h4 style={{ margin: 0, fontSize: compact ? "0.82rem" : "0.92rem", fontWeight: 900, color: "#0f172a", display: "flex", alignItems: "center", gap: "6px" }}>
          <Film size={16} color="#2563eb" /> Sem vídeo? Criar Slides com Fotos no invideo
        </h4>
        <span style={{ fontSize: "0.68rem", fontWeight: 800, color: "#1d4ed8", background: "#fff", border: "1px solid #bfdbfe", padding: "2px 8px", borderRadius: "999px" }}>
          invideo · {aspectRatio} · Grátis
        </span>
      </div>

      <p style={{ margin: "0 0 10px 0", fontSize: compact ? "0.74rem" : "0.79rem", color: "#475569", lineHeight: 1.45 }}>
        Monta um vídeo em slides animados (zoom suave + transições) usando as <strong>fotos reais do anúncio</strong> no editor profissional <strong>invideo</strong> em <strong>{aspectRatio}</strong>.
      </p>

      {/* Autenticação invideo CLI quando ainda não conectada */}
      {invideoAuth.checked && !invideoAuth.authenticated && (
        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "10px", padding: "10px 12px", marginBottom: "10px" }}>
          {!invideoAuth.pendingUrl ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#92400e" }}>
                Conecte o invideo CLI uma única vez neste computador para exportar slides direto pelo painel.
              </span>
              <button
                type="button"
                onClick={handleConnectInvideo}
                disabled={connectingInvideo}
                style={{
                  padding: "6px 12px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#d97706",
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: "0.74rem",
                  cursor: connectingInvideo ? "not-allowed" : "pointer",
                }}
              >
                {connectingInvideo ? "Gerando código..." : "🔗 Conectar invideo"}
              </button>
            </div>
          ) : (
            <div style={{ fontSize: "0.75rem", color: "#92400e", display: "flex", flexDirection: "column", gap: "6px" }}>
              <div>
                <strong>1.</strong> Abra{" "}
                <a href={invideoAuth.pendingUrl} target="_blank" rel="noreferrer" style={{ color: "#1d4ed8", fontWeight: 800, textDecoration: "underline" }}>
                  {invideoAuth.pendingUrl}
                </a>{" "}
                e informe o código:{" "}
                <code style={{ background: "#fff", border: "1px solid #f59e0b", padding: "2px 8px", borderRadius: "6px", fontWeight: 900, color: "#b45309", letterSpacing: "0.06em" }}>
                  {invideoAuth.pendingCode}
                </code>
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={checkInvideoAuth}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "8px",
                    border: "1px solid #f59e0b",
                    background: "#fff",
                    color: "#92400e",
                    fontWeight: 800,
                    fontSize: "0.72rem",
                    cursor: "pointer",
                  }}
                >
                  ✅ Já autorizei, verificar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Lista das fotos selecionadas para os slides */}
      <div style={{ marginBottom: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px", gap: "6px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "#1e3a8a" }}>
            Fotos do Slide ({photos.length}/10)
          </span>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {(shopeeUrl || productId) && (
              <button
                type="button"
                onClick={handleExtractShopeePhotos}
                disabled={extractingPhotos || generating}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "5px 9px",
                  borderRadius: "8px",
                  border: "1px solid #fdba74",
                  background: "#fff7ed",
                  color: "#c2410c",
                  fontWeight: 800,
                  fontSize: "0.72rem",
                  cursor: extractingPhotos ? "not-allowed" : "pointer",
                }}
              >
                <Sparkles size={12} className={extractingPhotos ? "animate-spin" : ""} />
                {extractingPhotos ? "Puxando..." : "Puxar Fotos da Shopee"}
              </button>
            )}
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 9px",
                borderRadius: "8px",
                background: "#1e293b",
                color: "#fff",
                fontWeight: 700,
                fontSize: "0.72rem",
                cursor: uploadingPhotos ? "not-allowed" : "pointer",
              }}
            >
              <Upload size={12} />
              {uploadingPhotos ? "Enviando..." : "Subir Fotos"}
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/*"
                onChange={handleUploadPhotos}
                disabled={uploadingPhotos || generating}
                style={{ display: "none" }}
              />
            </label>
          </div>
        </div>

        {photos.length > 0 && (
          <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" }}>
            {photos.map((url, idx) => (
              <div
                key={`${url}-${idx}`}
                style={{
                  position: "relative",
                  width: "54px",
                  height: "54px",
                  borderRadius: "8px",
                  overflow: "hidden",
                  border: "1px solid #cbd5e1",
                  flexShrink: 0,
                  background: "#fff",
                }}
              >
                <img src={url} alt={`Slide ${idx + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                  title="Remover foto"
                  style={{
                    position: "absolute",
                    top: "2px",
                    right: "2px",
                    width: "18px",
                    height: "18px",
                    borderRadius: "999px",
                    border: "none",
                    background: "rgba(15,23,42,0.8)",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  <Trash2 size={10} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Colar URL manual de foto extra */}
        <div style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
          <input
            type="url"
            placeholder="Colar URL de outra foto do anúncio (https://...)"
            value={manualPhotoUrl}
            onChange={(e) => setManualPhotoUrl(e.target.value)}
            style={{
              flex: 1,
              padding: "6px 10px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "0.75rem",
              background: "#fff",
              color: "#0f172a",
            }}
          />
          <button
            type="button"
            onClick={handleAddManualPhoto}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "6px 10px",
              borderRadius: "8px",
              border: "1px solid #bfdbfe",
              background: "#fff",
              color: "#1d4ed8",
              fontWeight: 800,
              fontSize: "0.72rem",
              cursor: "pointer",
            }}
          >
            <ImagePlus size={13} /> Add
          </button>
        </div>
      </div>

      {/* Opções do slideshow */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "10px" }}>
        <div>
          <label style={{ display: "block", fontSize: "0.7rem", fontWeight: 800, color: "#1e3a8a", marginBottom: "3px" }}>
            Transição
          </label>
          <select
            value={transitionType}
            onChange={(e) => setTransitionType(e.target.value as TransitionOption)}
            disabled={generating}
            style={{ width: "100%", padding: "7px 8px", borderRadius: "8px", border: "1px solid #bfdbfe", background: "#fff", fontSize: "0.76rem", fontWeight: 700, color: "#1e293b" }}
          >
            <option value="fade">Fade Suave</option>
            <option value="cross_zoom">Zoom Dinâmico</option>
            <option value="slide_settle">Slide Lateral</option>
            <option value="light_leak">Brilho Light Leak</option>
          </select>
        </div>
        <div>
          <label style={{ display: "block", fontSize: "0.7rem", fontWeight: 800, color: "#1e3a8a", marginBottom: "3px" }}>
            Tempo por Foto
          </label>
          <select
            value={slideDuration}
            onChange={(e) => setSlideDuration(Number(e.target.value))}
            disabled={generating}
            style={{ width: "100%", padding: "7px 8px", borderRadius: "8px", border: "1px solid #bfdbfe", background: "#fff", fontSize: "0.76rem", fontWeight: 700, color: "#1e293b" }}
          >
            <option value={2}>2,0s (Rápido)</option>
            <option value={2.5}>2,5s (Ideal)</option>
            <option value={3}>3,0s (Suave)</option>
            <option value={4}>4,0s (Detalhado)</option>
          </select>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: "8px", padding: "8px 10px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: "0.74rem", fontWeight: 700 }}>
          {error}
        </div>
      )}

      {lastEditUrl && (
        <div style={{ marginBottom: "8px", padding: "7px 10px", borderRadius: "8px", background: "#dcfce7", border: "1px solid #86efac", color: "#166534", fontSize: "0.74rem", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
          <span>✅ Slideshow pronto e selecionado!</span>
          <a href={lastEditUrl} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#15803d", textDecoration: "underline", fontWeight: 800 }}>
            Editar no invideo <ExternalLink size={12} />
          </a>
        </div>
      )}

      <button
        type="button"
        onClick={handleGenerateSlides}
        disabled={generating || photos.length === 0}
        style={{
          width: "100%",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
          padding: compact ? "9px 14px" : "10px 16px",
          borderRadius: "10px",
          border: "none",
          background: generating ? "#60a5fa" : "linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)",
          color: "#fff",
          fontWeight: 800,
          fontSize: compact ? "0.8rem" : "0.84rem",
          cursor: generating || photos.length === 0 ? "not-allowed" : "pointer",
          boxShadow: "0 4px 14px rgba(37, 99, 235, 0.25)",
        }}
      >
        {generating ? <RefreshCw size={15} className="animate-spin" /> : <Link2 size={15} />}
        {generating
          ? "Criando slides e exportando no invideo..."
          : `🎞️ Criar Vídeo em Slides no invideo (${aspectRatio})`}
      </button>
    </div>
  );
}
