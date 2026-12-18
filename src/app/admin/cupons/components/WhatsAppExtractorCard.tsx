"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, Check, AlertCircle, Send, Star, ExternalLink, Loader2 } from "lucide-react";
import type { ExtractedCouponCandidate } from "@/lib/couponExtractor";
import type { CouponStore } from "@/lib/coupons";
import { decodeWhatsAppImportHash } from "@/lib/whatsappCouponBookmarklet";
import { safeResponseJson } from "@/lib/safeJson";

interface EditableCandidate extends ExtractedCouponCandidate {
  selected: boolean;
}

interface WhatsAppExtractorCardProps {
  onPublished: (summary: { addedCount: number; updatedCount: number }) => Promise<void> | void;
}

export function WhatsAppExtractorCard({ onPublished }: WhatsAppExtractorCardProps) {
  const [rawText, setRawText] = useState("");
  const [storeHint, setStoreHint] = useState<CouponStore | "auto">("auto");
  const [channelBanner, setChannelBanner] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [provider, setProvider] = useState<"gemini" | "heuristic" | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<EditableCandidate[]>([]);

  const runExtraction = useCallback(async (textToParse: string, hint: CouponStore | "auto") => {
    const trimmed = textToParse.trim();
    if (!trimmed) {
      setError("Cole ao menos uma mensagem do canal do WhatsApp antes de extrair.");
      return;
    }

    setExtracting(true);
    setError(null);
    setWarnings([]);
    try {
      const res = await fetch("/api/admin/coupons/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: trimmed, storeHint: hint, autoSave: false }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !data?.success) {
        setError(data?.error || "Não foi possível extrair os cupons.");
        setCandidates([]);
        return;
      }

      const list: EditableCandidate[] = (data.candidates || []).map(
        (c: ExtractedCouponCandidate, idx: number) => ({
          ...c,
          isFeatured: Boolean(c.code && idx < 2),
          selected: true,
        })
      );
      setCandidates(list);
      setProvider(data.provider || "heuristic");
      setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
    } catch (err: any) {
      setError(err?.message || "Erro de conexão ao extrair cupons.");
    } finally {
      setExtracting(false);
    }
  }, []);

  // Auto-importa quando aberto via botão 1-Clique do WhatsApp Web (#wa=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const payload = decodeWhatsAppImportHash(window.location.hash);
    if (!payload) return;

    setRawText(payload.rawText);
    setStoreHint(payload.store);
    if (payload.channelName) {
      setChannelBanner(`Mensagens importadas de "${payload.channelName}" via botão 1-Clique!`);
    } else {
      setChannelBanner("Mensagens recebidas do WhatsApp Web!");
    }

    // Limpa o hash da URL para não re-importar se atualizar a página
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    void runExtraction(payload.rawText, payload.store);
  }, [runExtraction]);

  const updateCandidate = (idx: number, patch: Partial<EditableCandidate>) => {
    setCandidates((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handlePublishSelected = async () => {
    const selected = candidates.filter((c) => c.selected);
    if (selected.length === 0) {
      setError("Marque ao menos um cupom para publicar.");
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coupons: selected.map(({ selected: _sel, ...rest }) => rest),
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !data?.success) {
        setError(data?.error || "Erro ao publicar os cupons no site.");
        return;
      }

      setCandidates([]);
      setRawText("");
      setChannelBanner(null);
      await onPublished({
        addedCount: data.addedCount || 0,
        updatedCount: data.updatedCount || 0,
      });
    } catch (err: any) {
      setError(err?.message || "Erro de conexão ao salvar cupons.");
    } finally {
      setPublishing(false);
    }
  };

  const selectedCount = candidates.filter((c) => c.selected).length;

  return (
    <section
      style={{
        background: "#ffffff",
        borderRadius: "18px",
        padding: "1.35rem",
        border: "1px solid rgba(15, 23, 42, 0.08)",
        boxShadow: "0 4px 20px -6px rgba(15, 23, 42, 0.06)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", marginBottom: "0.75rem" }}>
        <div>
          <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.15rem", fontWeight: 800, color: "#0f172a", margin: 0 }}>
            📲 Colar Mensagens do WhatsApp (com IA)
          </h2>
          <p style={{ fontSize: "0.82rem", color: "#64748b", margin: "4px 0 0" }}>
            Cole mensagens dos canais da Shopee ou Mercado Livre — a IA separa os códigos, validades e já converte todos os links pro <strong>seu link de afiliado</strong>.
          </p>
        </div>

        <div style={{ display: "flex", gap: "6px" }}>
          {(
            [
              { id: "auto", label: "Auto" },
              { id: "shopee", label: "🟠 Shopee" },
              { id: "mercadolivre", label: "🟡 Mercado Livre" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStoreHint(opt.id)}
              style={{
                padding: "6px 11px",
                borderRadius: "999px",
                fontSize: "0.76rem",
                fontWeight: 700,
                border: storeHint === opt.id ? "1px solid #ff5a1f" : "1px solid #e2e8f0",
                background: storeHint === opt.id ? "#fff1ec" : "#f8fafc",
                color: storeHint === opt.id ? "#ee4d2d" : "#475569",
                cursor: "pointer",
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {channelBanner && (
        <div
          style={{
            marginBottom: "0.75rem",
            padding: "8px 12px",
            borderRadius: "10px",
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            fontSize: "0.8rem",
            fontWeight: 700,
          }}
        >
          ✅ {channelBanner}
        </div>
      )}

      <textarea
        value={rawText}
        onChange={(e) => setRawText(e.target.value)}
        rows={5}
        placeholder={`Cole aqui 1 ou várias mensagens dos canais do WhatsApp. Exemplo:\n\nPara fechar os cupons com chave de ouro 👇\n🎟️ F1MD012 - R$ 20 OFF em compras acima de R$ 99\nVálido só hoje!\nhttps://shopee.com.br/m/cupom-de-desconto`}
        style={{
          width: "100%",
          borderRadius: "12px",
          border: "1px solid #cbd5e1",
          padding: "0.85rem",
          fontSize: "0.86rem",
          lineHeight: 1.5,
          resize: "vertical",
          fontFamily: "inherit",
          color: "#0f172a",
          background: "#f8fafc",
        }}
      />

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", marginTop: "0.75rem" }}>
        <button
          type="button"
          disabled={extracting || !rawText.trim()}
          onClick={() => void runExtraction(rawText, storeHint)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "10px 18px",
            borderRadius: "12px",
            border: "none",
            background: "linear-gradient(135deg, #ff5a1f 0%, #ff7a00 100%)",
            color: "#fff",
            fontWeight: 800,
            fontSize: "0.86rem",
            cursor: extracting || !rawText.trim() ? "not-allowed" : "pointer",
            opacity: extracting || !rawText.trim() ? 0.65 : 1,
          }}
        >
          {extracting ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
          {extracting ? "Extraindo cupons e convertendo links..." : "Extrair Cupons com IA"}
        </button>

        {rawText && (
          <button
            type="button"
            onClick={() => {
              setRawText("");
              setCandidates([]);
              setError(null);
              setWarnings([]);
            }}
            style={{
              background: "transparent",
              border: "none",
              color: "#64748b",
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Limpar caixa
          </button>
        )}
      </div>

      {error && (
        <div
          style={{
            marginTop: "0.85rem",
            padding: "10px 12px",
            borderRadius: "10px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            fontSize: "0.82rem",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <div
          style={{
            marginTop: "0.75rem",
            padding: "9px 12px",
            borderRadius: "10px",
            background: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#92400e",
            fontSize: "0.8rem",
          }}
        >
          {warnings.map((w, i) => (
            <div key={i}>⚠️ {w}</div>
          ))}
        </div>
      )}

      {candidates.length > 0 && (
        <div style={{ marginTop: "1.1rem", borderTop: "1px solid #e2e8f0", paddingTop: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", marginBottom: "0.75rem" }}>
            <div style={{ fontSize: "0.86rem", fontWeight: 800, color: "#0f172a" }}>
              ✅ {candidates.length} cupom(ns) pronto(s) para revisão{" "}
              <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#64748b" }}>
                ({provider === "gemini" ? "via Gemini IA" : "via Regex rápido"})
              </span>
            </div>

            <button
              type="button"
              disabled={publishing || selectedCount === 0}
              onClick={handlePublishSelected}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "9px 16px",
                borderRadius: "10px",
                border: "none",
                background: "#16a34a",
                color: "#fff",
                fontWeight: 800,
                fontSize: "0.84rem",
                cursor: publishing || selectedCount === 0 ? "not-allowed" : "pointer",
              }}
            >
              {publishing ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {publishing ? "Publicando..." : `Publicar ${selectedCount} no Site Agora`}
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {candidates.map((cand, idx) => (
              <div
                key={`${cand.code || "nocode"}-${idx}`}
                style={{
                  border: cand.selected ? "1.5px solid #ff5a1f" : "1px solid #e2e8f0",
                  background: cand.selected ? "#fffaf8" : "#f8fafc",
                  borderRadius: "12px",
                  padding: "10px 12px",
                  opacity: cand.selected ? 1 : 0.6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
                  <input
                    type="checkbox"
                    checked={cand.selected}
                    onChange={(e) => updateCandidate(idx, { selected: e.target.checked })}
                    aria-label={`Selecionar cupom ${cand.code || cand.title}`}
                  />

                  <select
                    value={cand.store}
                    onChange={(e) => updateCandidate(idx, { store: e.target.value as CouponStore })}
                    style={{
                      padding: "4px 8px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      background: cand.store === "mercadolivre" ? "#fef9c3" : "#fff1ec",
                      color: cand.store === "mercadolivre" ? "#1e3a8a" : "#c2410c",
                    }}
                  >
                    <option value="shopee">Shopee</option>
                    <option value="mercadolivre">Mercado Livre</option>
                  </select>

                  <input
                    type="text"
                    value={cand.code || ""}
                    onChange={(e) => updateCandidate(idx, { code: e.target.value.toUpperCase() || null })}
                    placeholder="CÓDIGO (opcional)"
                    style={{
                      width: "140px",
                      padding: "4px 8px",
                      borderRadius: "8px",
                      border: "1px dashed #fb923c",
                      fontFamily: "monospace",
                      fontWeight: 800,
                      fontSize: "0.82rem",
                      color: "#0f172a",
                      background: "#fff",
                    }}
                  />

                  <input
                    type="text"
                    value={cand.discountLabel}
                    onChange={(e) => updateCandidate(idx, { discountLabel: e.target.value })}
                    placeholder="Selo (ex: R$ 20 OFF)"
                    style={{
                      width: "125px",
                      padding: "4px 8px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontWeight: 700,
                      fontSize: "0.78rem",
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => updateCandidate(idx, { isFeatured: !cand.isFeatured })}
                    style={{
                      marginLeft: "auto",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "4px 9px",
                      borderRadius: "999px",
                      border: cand.isFeatured ? "1px solid #f59e0b" : "1px solid #e2e8f0",
                      background: cand.isFeatured ? "#fef3c7" : "#fff",
                      color: cand.isFeatured ? "#92400e" : "#64748b",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Star size={12} fill={cand.isFeatured ? "#f59e0b" : "none"} />
                    Destaque Home
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 180px", gap: "8px", marginBottom: "6px" }}>
                  <input
                    type="text"
                    value={cand.title}
                    onChange={(e) => updateCandidate(idx, { title: e.target.value })}
                    placeholder="Título do cupom exibido no site"
                    style={{
                      padding: "6px 8px",
                      borderRadius: "8px",
                      border: "1px solid #e2e8f0",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                    }}
                  />
                  <input
                    type="text"
                    value={cand.minSpend || ""}
                    onChange={(e) => updateCandidate(idx, { minSpend: e.target.value || null })}
                    placeholder="Mínimo (ex: Acima de R$ 99)"
                    style={{
                      padding: "6px 8px",
                      borderRadius: "8px",
                      border: "1px solid #e2e8f0",
                      fontSize: "0.78rem",
                    }}
                  />
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.74rem", color: "#15803d" }}>
                  <Check size={13} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                    Seu link afiliado: <strong>{cand.affiliateUrl}</strong>
                  </span>
                  <a
                    href={cand.affiliateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "#2563eb", display: "inline-flex", alignItems: "center", gap: "3px", fontWeight: 700 }}
                  >
                    Testar <ExternalLink size={11} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
