"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpDown,
  Clock,
  Flame,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  X,
  Zap,
} from "lucide-react";
import PriceCompare from "./PriceCompare";
import { formatBRLValue } from "./priceFormat";
import type {
  FlashDealsSort,
  LiveFlashDealItem,
  LiveFlashDealsPayload,
} from "@/lib/flashDealsService";

interface FlashDealsLandingProps {
  initialData: LiveFlashDealsPayload;
}

const SORT_OPTIONS: Array<{ value: FlashDealsSort; label: string }> = [
  { value: "popular", label: "Destaques" },
  { value: "price_asc", label: "Menor Preço" },
  { value: "price_desc", label: "Maior Preço" },
  { value: "discount", label: "Maior Desconto" },
  { value: "sales", label: "Mais Vendidos" },
];

type PricePreset = "all" | "under25" | "under50" | "under100" | "over100";

const PRICE_PRESETS: Array<{ value: PricePreset; label: string; min?: number; max?: number }> = [
  { value: "all", label: "Todos os preços" },
  { value: "under25", label: "Até R$ 25", max: 25 },
  { value: "under50", label: "Até R$ 50", max: 50 },
  { value: "under100", label: "Até R$ 100", max: 100 },
  { value: "over100", label: "Acima de R$ 100", min: 100 },
];

function formatCompactSales(sales: number): string {
  if (sales >= 1000) return `${(sales / 1000).toFixed(1).replace(".", ",")}k vendidos`;
  return `${sales} vendidos`;
}

function sortClientItems(items: LiveFlashDealItem[], sort: FlashDealsSort): LiveFlashDealItem[] {
  const copy = [...items];
  switch (sort) {
    case "discount":
      return copy.sort((a, b) => (b.discountRate ?? 0) - (a.discountRate ?? 0) || b.sales - a.sales);
    case "price_asc":
      return copy.sort((a, b) => a.price - b.price || (b.discountRate ?? 0) - (a.discountRate ?? 0));
    case "price_desc":
      return copy.sort((a, b) => b.price - a.price || (b.discountRate ?? 0) - (a.discountRate ?? 0));
    case "sales":
      return copy.sort((a, b) => b.sales - a.sales || (b.discountRate ?? 0) - (a.discountRate ?? 0));
    case "popular":
    default:
      return copy;
  }
}

function FlashDealSkeleton() {
  return (
    <div className="product-card" style={{ padding: "0" }}>
      <div
        style={{
          width: "100%",
          aspectRatio: "1/1",
          background: "linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)",
        }}
      />
      <div className="product-card-body" style={{ gap: "10px" }}>
        <div style={{ height: "14px", width: "90%", backgroundColor: "#e2e8f0", borderRadius: "6px" }} />
        <div style={{ height: "14px", width: "65%", backgroundColor: "#e2e8f0", borderRadius: "6px" }} />
        <div style={{ height: "42px", width: "100%", backgroundColor: "#f1f5f9", borderRadius: "10px", marginTop: "auto" }} />
      </div>
    </div>
  );
}

export default function FlashDealsLanding({ initialData }: FlashDealsLandingProps) {
  const [data, setData] = useState<LiveFlashDealsPayload>(initialData);
  const [activeCategoryId, setActiveCategoryId] = useState<number>(initialData.activeCategoryId || 0);
  const [sort, setSort] = useState<FlashDealsSort>("popular");
  const [pricePreset, setPricePreset] = useState<PricePreset>("all");
  const [minPriceInput, setMinPriceInput] = useState("");
  const [maxPriceInput, setMaxPriceInput] = useState("");
  const [minDiscount, setMinDiscount] = useState<number>(0);
  const [officialOnly, setOfficialOnly] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [currentPage, setCurrentPage] = useState<number>(initialData.page || 1);
  const [hasNextPage, setHasNextPage] = useState<boolean>(initialData.hasNextPage ?? true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState({ hours: "01", minutes: "59", seconds: "59" });

  useEffect(() => {
    const updateClock = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      let remaining = 0;

      if (data.sessionEndTime && data.sessionEndTime > nowSec) {
        remaining = data.sessionEndTime - nowSec;
      } else {
        const now = new Date();
        const cur = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
        const slot = 2 * 3600;
        remaining = slot - (cur % slot);
      }

      const h = Math.floor(remaining / 3600);
      const m = Math.floor((remaining % 3600) / 60);
      const s = remaining % 60;
      setTimeLeft({
        hours: String(Math.min(99, h)).padStart(2, "0"),
        minutes: String(m).padStart(2, "0"),
        seconds: String(s).padStart(2, "0"),
      });
    };

    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [data.sessionEndTime]);

  const fetchDeals = async (categoryId: number, forceRefresh = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        categoryId: String(categoryId),
        limit: "60",
        page: "1",
        sort,
      });
      if (forceRefresh) params.set("refresh", "1");

      const res = await fetch(`/api/shopee/flash-deals?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Não foi possível atualizar as ofertas agora.");
      }

      setData({
        source: json.source,
        promotionId: json.promotionId ?? null,
        sessionEndTime: json.sessionEndTime ?? null,
        categories: Array.isArray(json.categories) && json.categories.length > 0 ? json.categories : data.categories,
        activeCategoryId: categoryId,
        fetchedAt: json.fetchedAt || new Date().toISOString(),
        page: Number(json.page) || 1,
        hasNextPage: Boolean(json.hasNextPage),
        items: Array.isArray(json.items) ? json.items : [],
      });
      setCurrentPage(Number(json.page) || 1);
      setHasNextPage(Boolean(json.hasNextPage));
      setActiveCategoryId(categoryId);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao carregar ofertas.");
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMoreDeals = async () => {
    if (loading || loadingMore || !hasNextPage) return;
    const nextPage = currentPage + 1;
    setLoadingMore(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        categoryId: String(activeCategoryId),
        limit: "50",
        page: String(nextPage),
        sort,
      });
      const res = await fetch(`/api/shopee/flash-deals?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Não foi possível carregar mais ofertas agora.");
      }
      const incoming: LiveFlashDealItem[] = Array.isArray(json.items) ? json.items : [];
      setData((prev) => {
        const existingIds = new Set(prev.items.map((it) => String(it.itemId || it.id)));
        const fresh = incoming.filter((it) => {
          const key = String(it.itemId || it.id);
          if (!key || existingIds.has(key)) return false;
          existingIds.add(key);
          return true;
        });
        return {
          ...prev,
          fetchedAt: json.fetchedAt || prev.fetchedAt,
          page: nextPage,
          hasNextPage: Boolean(json.hasNextPage),
          items: [...prev.items, ...fresh],
        };
      });
      setCurrentPage(nextPage);
      setHasNextPage(Boolean(json.hasNextPage));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao carregar mais ofertas.");
    } finally {
      setLoadingMore(false);
    }
  };

  const hasOfficialItems = useMemo(() => data.items.some((i) => i.isOfficial), [data.items]);

  const hasActiveFilters = Boolean(
    filterText.trim() ||
      pricePreset !== "all" ||
      minPriceInput.trim() ||
      maxPriceInput.trim() ||
      minDiscount > 0 ||
      officialOnly
  );

  const resetAllFilters = () => {
    setFilterText("");
    setPricePreset("all");
    setMinPriceInput("");
    setMaxPriceInput("");
    setMinDiscount(0);
    setOfficialOnly(false);
  };

  const applyPricePreset = (preset: PricePreset) => {
    setPricePreset(preset);
    const found = PRICE_PRESETS.find((p) => p.value === preset);
    setMinPriceInput(found?.min !== undefined ? String(found.min) : "");
    setMaxPriceInput(found?.max !== undefined ? String(found.max) : "");
  };

  const visibleItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const minVal = minPriceInput.trim() !== "" ? Number(minPriceInput.replace(",", ".")) : null;
    const maxVal = maxPriceInput.trim() !== "" ? Number(maxPriceInput.replace(",", ".")) : null;

    const filtered = data.items.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q)) return false;
      if (minVal !== null && Number.isFinite(minVal) && item.price < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && item.price > maxVal) return false;
      if (minDiscount > 0 && (item.discountRate ?? 0) < minDiscount) return false;
      if (officialOnly && !item.isOfficial) return false;
      return true;
    });
    return sortClientItems(filtered, sort);
  }, [data.items, filterText, minPriceInput, maxPriceInput, minDiscount, officialOnly, sort]);

  const sourceBadgeLabel =
    data.source === "shopee_flash_live"
      ? "AO VIVO DA SHOPEE"
      : data.source === "shopee_affiliate_api"
      ? "OFERTAS OFICIAIS SHOPEE"
      : "CURADORIA VERIFICADA";

  return (
    <div
      style={{
        background: "linear-gradient(180deg, #fff7f2 0%, #f6f7fb 300px, #f6f7fb 100%)",
        minHeight: "100vh",
        paddingBottom: "4.5rem",
      }}
    >
      <div className="container" style={{ paddingTop: "1.25rem" }}>
        {/* Voltar */}
        <div style={{ marginBottom: "0.9rem" }}>
          <Link
            href="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.85rem",
              fontWeight: 700,
              color: "#475569",
              textDecoration: "none",
            }}
          >
            <ArrowLeft size={16} /> Voltar para o Início
          </Link>
        </div>

        {/* Hero Landing Page de Ofertas Relâmpago */}
        <section
          className="shopee-hero-container"
          style={{ padding: "1.75rem 1.5rem", minHeight: "auto", marginBottom: "1.5rem" }}
        >
          <div
            style={{
              position: "relative",
              zIndex: 2,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1.5rem",
            }}
          >
            <div style={{ flex: "1 1 340px", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "0.75rem" }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "4px 11px",
                    borderRadius: "999px",
                    backgroundColor: "rgba(16, 185, 129, 0.16)",
                    border: "1px solid rgba(52, 211, 153, 0.35)",
                    color: "#6ee7b7",
                    fontSize: "0.72rem",
                    fontWeight: 800,
                    letterSpacing: "0.05em",
                  }}
                >
                  <span
                    style={{
                      width: "7px",
                      height: "7px",
                      borderRadius: "50%",
                      backgroundColor: "#34d399",
                      display: "inline-block",
                    }}
                  />
                  {sourceBadgeLabel}
                </span>

                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "4px 11px",
                    borderRadius: "999px",
                    backgroundColor: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid rgba(255, 255, 255, 0.14)",
                    color: "#fbbf24",
                    fontSize: "0.72rem",
                    fontWeight: 800,
                  }}
                >
                  <Zap size={12} fill="#fbbf24" /> Descontos por tempo limitado
                </span>
              </div>

              <h1
                style={{
                  fontFamily: "var(--font-outfit)",
                  fontSize: "clamp(1.65rem, 4vw, 2.55rem)",
                  fontWeight: 900,
                  lineHeight: 1.12,
                  letterSpacing: "-0.03em",
                  color: "#ffffff",
                  margin: "0 0 0.65rem",
                }}
              >
                Ofertas Relâmpago Shopee
              </h1>

              <p
                style={{
                  color: "#cbd5e1",
                  fontSize: "0.96rem",
                  lineHeight: 1.55,
                  maxWidth: "600px",
                  margin: "0 0 1rem",
                }}
              >
                Itens selecionados diretamente das ofertas relâmpago ativas da Shopee, com links oficiais de compra
                protegida e acesso rápido a similares no Mercado Livre.
              </p>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "0.78rem", color: "#e2e8f0", fontWeight: 700 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                  <ShieldCheck size={15} color="#34d399" /> Links oficiais verificados
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                  <Lock size={14} color="#34d399" /> Garantia Shopee na compra
                </span>
              </div>
            </div>

            {/* Painel de Timer e Atualização */}
            <div
              style={{
                background: "rgba(255, 255, 255, 0.07)",
                backdropFilter: "blur(10px)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                borderRadius: "18px",
                padding: "1.15rem 1.35rem",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.75rem",
                minWidth: "230px",
              }}
            >
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.75rem",
                  fontWeight: 800,
                  color: "#cbd5e1",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                <Clock size={14} color="#fbbf24" /> Sessão encerra em
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontVariantNumeric: "tabular-nums",
                  fontFamily: "var(--font-outfit)",
                }}
              >
                {[timeLeft.hours, timeLeft.minutes, timeLeft.seconds].map((unit, idx) => (
                  <div key={idx} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span
                      style={{
                        backgroundColor: "rgba(15, 23, 42, 0.85)",
                        border: "1px solid rgba(255, 255, 255, 0.16)",
                        color: "#ffffff",
                        fontSize: "1.35rem",
                        fontWeight: 900,
                        padding: "6px 10px",
                        borderRadius: "10px",
                        minWidth: "46px",
                        textAlign: "center",
                      }}
                    >
                      {unit}
                    </span>
                    {idx < 2 && <span style={{ fontWeight: 900, fontSize: "1.2rem", color: "#fbbf24" }}>:</span>}
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => fetchDeals(activeCategoryId, true)}
                disabled={loading}
                style={{
                  width: "100%",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  padding: "8px 14px",
                  borderRadius: "999px",
                  background: "linear-gradient(135deg, #ff5a1f 0%, #ff7a00 100%)",
                  color: "#ffffff",
                  border: "none",
                  fontWeight: 800,
                  fontSize: "0.82rem",
                  cursor: loading ? "wait" : "pointer",
                  opacity: loading ? 0.75 : 1,
                  boxShadow: "0 6px 16px -4px rgba(255, 90, 31, 0.5)",
                }}
              >
                <RefreshCw size={14} style={{ animation: loading ? "spin 1s linear infinite" : undefined }} />
                {loading ? "Atualizando..." : "Atualizar ofertas agora"}
              </button>
            </div>
          </div>
        </section>

        {/* Categorias oficiais da sessão de Oferta Relâmpago */}
        {data.categories.length > 0 && (
          <div
            style={{
              backgroundColor: "#fff",
              padding: "0.9rem 1.1rem",
              borderRadius: "18px",
              marginBottom: "1.25rem",
              border: "1px solid rgba(15, 23, 42, 0.06)",
              boxShadow: "0 4px 20px -6px rgba(15, 23, 42, 0.05)",
            }}
          >
            <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.65rem" }}>
              Categorias em Oferta Relâmpago
            </div>
            <div
              style={{
                display: "flex",
                gap: "8px",
                overflowX: "auto",
                paddingBottom: "4px",
                scrollbarWidth: "none",
              }}
            >
              {data.categories.slice(0, 14).map((cat) => {
                const isActive = activeCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => fetchDeals(cat.id, false)}
                    disabled={loading}
                    className="cat-chip"
                    style={
                      isActive
                        ? {
                            background: "linear-gradient(135deg, #ff5a1f 0%, #ff7a00 100%)",
                            color: "#ffffff",
                            borderColor: "#ff5a1f",
                            cursor: "pointer",
                          }
                        : { cursor: "pointer" }
                    }
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Vitrine Principal */}
        <div className="vitrine-wrapper">
          {/* Barra de Ordenação e Busca Rápida */}
          <div className="product-filter-bar" style={{ marginBottom: "0.9rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  fontSize: "0.76rem",
                  fontWeight: 800,
                  color: "#475569",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
              >
                <ArrowUpDown size={13} color="#ff5a1f" /> Ordenar:
              </span>
              <div className="product-filter-pills" style={{ paddingBottom: 0 }}>
                {SORT_OPTIONS.map((opt) => {
                  const active = sort === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSort(opt.value)}
                      style={{
                        padding: "7px 14px",
                        borderRadius: "999px",
                        border: active ? "1px solid #0f172a" : "1px solid #e2e8f0",
                        backgroundColor: active ? "#0f172a" : "#f8fafc",
                        color: active ? "#ffffff" : "#334155",
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "999px",
                  padding: "5px 12px",
                  minWidth: "200px",
                }}
              >
                <Search size={14} color="#64748b" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filtrar por nome..."
                  style={{
                    border: "none",
                    outline: "none",
                    background: "transparent",
                    fontSize: "0.82rem",
                    color: "#0f172a",
                    width: "100%",
                  }}
                />
              </div>

              <span
                style={{
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: "#475569",
                  backgroundColor: "#f1f5f9",
                  padding: "5px 12px",
                  borderRadius: "999px",
                  whiteSpace: "nowrap",
                }}
              >
                {visibleItems.length} {visibleItems.length === 1 ? "oferta" : "ofertas"}
              </span>
            </div>
          </div>

          {/* Barra de Filtros de Preço, Desconto e Loja Oficial */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              padding: "0.75rem 0.9rem",
              marginBottom: "1.25rem",
              borderRadius: "14px",
              backgroundColor: "#f8fafc",
              border: "1px solid rgba(15, 23, 42, 0.06)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  color: "#475569",
                  marginRight: "2px",
                }}
              >
                <SlidersHorizontal size={13} color="#ff5a1f" /> Preço:
              </span>
              {PRICE_PRESETS.map((preset) => {
                const active = pricePreset === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => applyPricePreset(preset.value)}
                    style={{
                      padding: "5px 11px",
                      borderRadius: "999px",
                      border: active ? "1px solid #ff5a1f" : "1px solid #e2e8f0",
                      backgroundColor: active ? "#fff1ec" : "#ffffff",
                      color: active ? "#ee4d2d" : "#334155",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}

              {/* Faixa manual Mín / Máx */}
              <div style={{ display: "inline-flex", alignItems: "center", gap: "5px", marginLeft: "4px" }}>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={minPriceInput}
                  onChange={(e) => {
                    setPricePreset("all");
                    setMinPriceInput(e.target.value);
                  }}
                  placeholder="Mín R$"
                  aria-label="Preço mínimo"
                  style={{
                    width: "78px",
                    padding: "5px 8px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    backgroundColor: "#ffffff",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    color: "#0f172a",
                  }}
                />
                <span style={{ color: "#94a3b8", fontSize: "0.75rem", fontWeight: 700 }}>–</span>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={maxPriceInput}
                  onChange={(e) => {
                    setPricePreset("all");
                    setMaxPriceInput(e.target.value);
                  }}
                  placeholder="Máx R$"
                  aria-label="Preço máximo"
                  style={{
                    width: "78px",
                    padding: "5px 8px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    backgroundColor: "#ffffff",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    color: "#0f172a",
                  }}
                />
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              {[
                { val: 0, label: "Qualquer OFF" },
                { val: 30, label: "30%+ OFF" },
                { val: 50, label: "50%+ OFF" },
              ].map((d) => {
                const active = minDiscount === d.val;
                return (
                  <button
                    key={d.val}
                    type="button"
                    onClick={() => setMinDiscount(d.val)}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "999px",
                      border: active ? "1px solid #059669" : "1px solid #e2e8f0",
                      backgroundColor: active ? "#ecfdf5" : "#ffffff",
                      color: active ? "#047857" : "#475569",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {d.label}
                  </button>
                );
              })}

              {hasOfficialItems && (
                <button
                  type="button"
                  onClick={() => setOfficialOnly((prev) => !prev)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    padding: "5px 10px",
                    borderRadius: "999px",
                    border: officialOnly ? "1px solid #0f172a" : "1px solid #e2e8f0",
                    backgroundColor: officialOnly ? "#0f172a" : "#ffffff",
                    color: officialOnly ? "#6ee7b7" : "#334155",
                    fontSize: "0.74rem",
                    fontWeight: 800,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <ShieldCheck size={12} /> Só Loja Oficial
                </button>
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "3px",
                    padding: "5px 10px",
                    borderRadius: "999px",
                    border: "1px solid #fecaca",
                    backgroundColor: "#fef2f2",
                    color: "#b91c1c",
                    fontSize: "0.74rem",
                    fontWeight: 800,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <X size={12} /> Limpar
                </button>
              )}
            </div>
          </div>

          {errorMsg && (
            <div
              style={{
                padding: "0.9rem 1rem",
                borderRadius: "12px",
                backgroundColor: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#b91c1c",
                fontSize: "0.86rem",
                fontWeight: 700,
                marginBottom: "1rem",
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* Grid de Produtos */}
          {loading ? (
            <div className="product-grid">
              {Array.from({ length: 8 }).map((_, idx) => (
                <FlashDealSkeleton key={idx} />
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <div style={{ textAlign: "center", padding: "3.5rem 1rem", color: "#64748b" }}>
              <p style={{ fontSize: "1rem", fontWeight: 700, color: "#0f172a", marginBottom: "0.5rem" }}>
                Nenhuma oferta encontrada com esse filtro.
              </p>
              <button
                type="button"
                onClick={() => {
                  resetAllFilters();
                  if (activeCategoryId !== 0) fetchDeals(0, false);
                }}
                className="btn btn-primary"
                style={{ marginTop: "0.5rem", borderRadius: "999px", padding: "0.6rem 1.4rem" }}
              >
                Mostrar todas as ofertas
              </button>
            </div>
          ) : (
            <div className="product-grid">
              {visibleItems.map((item) => {
                const saving =
                  item.originalPrice && item.originalPrice > item.price
                    ? item.originalPrice - item.price
                    : null;

                return (
                  <article key={item.id} className="product-card">
                    <a
                      href={item.shopeeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        position: "relative",
                        display: "block",
                        width: "100%",
                        aspectRatio: "1/1",
                        backgroundColor: "#f8fafc",
                        overflow: "hidden",
                      }}
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />

                      {/* Selo de procedência (Loja Oficial ou Indicado) */}
                      {(item.isOfficial || item.isPreferred) && (
                        <span
                          style={{
                            position: "absolute",
                            top: "8px",
                            left: "8px",
                            backgroundColor: item.isOfficial ? "#0f172a" : "#ff5a1f",
                            color: item.isOfficial ? "#6ee7b7" : "#ffffff",
                            fontSize: "0.62rem",
                            fontWeight: 800,
                            padding: "3px 8px",
                            borderRadius: "999px",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                            boxShadow: "0 2px 8px rgba(15,23,42,0.22)",
                          }}
                        >
                          <ShieldCheck size={11} />
                          {item.isOfficial ? "Loja Oficial" : "Indicado"}
                        </span>
                      )}

                      {/* Selo de Desconto */}
                      {item.discountRate && item.discountRate > 0 && (
                        <span
                          style={{
                            position: "absolute",
                            top: "8px",
                            right: "8px",
                            backgroundColor: "#0f172a",
                            color: "#34d399",
                            fontSize: "0.68rem",
                            fontWeight: 900,
                            padding: "3px 8px",
                            borderRadius: "999px",
                            boxShadow: "0 2px 8px rgba(15,23,42,0.25)",
                          }}
                        >
                          -{item.discountRate}%
                        </span>
                      )}
                    </a>

                    <div className="product-card-body">
                      {/* Meta: Avaliação e Vendas */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "6px",
                          fontSize: "0.7rem",
                          color: "#64748b",
                          fontWeight: 700,
                          marginBottom: "0.35rem",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", color: "#059669" }}>
                          <ShieldCheck size={12} /> Verificado
                        </span>

                        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                          {item.ratingStar && item.ratingStar > 0 ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "2px", color: "#d97706", fontWeight: 800 }}>
                              <Star size={11} fill="#f59e0b" color="#f59e0b" />
                              {item.ratingStar.toFixed(1)}
                            </span>
                          ) : null}
                          {item.sales > 0 ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "2px" }}>
                              <Flame size={11} color="#ff5a1f" />
                              {formatCompactSales(item.sales)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Título do Produto */}
                      <a
                        href={item.shopeeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="product-card-title"
                        style={{ color: "#0f172a", textDecoration: "none" }}
                        title={item.name}
                      >
                        {item.name}
                      </a>

                      {/* Preço anterior + economia */}
                      {item.originalPrice && saving && saving >= 1 ? (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            flexWrap: "wrap",
                            marginBottom: "0.55rem",
                          }}
                        >
                          <span className="product-card-old-price">
                            De R$ {formatBRLValue(item.originalPrice)}
                          </span>
                          <span className="product-card-discount-pill">
                            Economize R$ {formatBRLValue(saving)}
                          </span>
                        </div>
                      ) : null}

                      {/* Comparador Shopee x Mercado Livre */}
                      <PriceCompare
                        slug={item.slug}
                        origin="flash_landing"
                        shopeePrice={item.price}
                        shopeeDirectUrl={item.shopeeHref}
                        mlPrice={item.mlPrice}
                        mlTitle={item.mlTitle}
                        mlDirectUrl={item.mlLink || undefined}
                        mlAffiliateLink={item.mlAffiliateLink}
                        mlMatchScore={item.mlMatchScore}
                        productName={item.name}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {!loading && hasNextPage && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: "1.75rem" }}>
              <button
                type="button"
                onClick={handleLoadMoreDeals}
                disabled={loadingMore}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "0.85rem 1.8rem",
                  borderRadius: "999px",
                  border: "none",
                  background: "linear-gradient(135deg, #ff5a1f 0%, #f59e0b 100%)",
                  color: "#ffffff",
                  fontWeight: 900,
                  fontSize: "0.92rem",
                  cursor: loadingMore ? "not-allowed" : "pointer",
                  opacity: loadingMore ? 0.7 : 1,
                  boxShadow: "0 10px 24px -8px rgba(255, 90, 31, 0.5)",
                }}
              >
                <Zap size={16} fill="#fff" />
                {loadingMore ? "Carregando mais ofertas..." : `Carregar Mais Ofertas (Página ${currentPage + 1})`}
              </button>
            </div>
          )}
        </div>

        {/* Faixa final de segurança */}
        <div
          style={{
            marginTop: "1.5rem",
            padding: "1.15rem 1.4rem",
            borderRadius: "18px",
            backgroundColor: "#ffffff",
            border: "1px solid rgba(15, 23, 42, 0.07)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "12px",
                backgroundColor: "#ecfdf5",
                color: "#059669",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <ShieldCheck size={20} />
            </span>
            <div>
              <div style={{ fontWeight: 800, fontSize: "0.9rem", color: "#0f172a" }}>
                Compra 100% segura na loja oficial
              </div>
              <div style={{ fontSize: "0.8rem", color: "#64748b" }}>
                Você é direcionado direto para o anúncio oficial da Shopee ou Mercado Livre com proteção ao comprador.
              </div>
            </div>
          </div>

          <Link
            href="/categorias"
            style={{
              fontSize: "0.84rem",
              fontWeight: 800,
              color: "#ff5a1f",
              textDecoration: "none",
              whiteSpace: "nowrap",
            }}
          >
            Explorar todas as categorias →
          </Link>
        </div>
      </div>
    </div>
  );
}
