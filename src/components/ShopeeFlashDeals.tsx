"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  Zap,
  Video,
  Clock,
  ArrowUpDown,
  Search,
  X,
} from "lucide-react";
import { formatBRLValue } from "./priceFormat";

export interface FlashDealProduct {
  id: string;
  name: string;
  slug: string;
  price: number;
  imageUrl: string;
  videoUrl?: string | null;
  discountRate?: number | null;
  sales?: number | null;
}

interface ShopeeFlashDealsProps {
  products: FlashDealProduct[];
}

type HomeFlashSort = "featured" | "price_asc" | "price_desc" | "discount";
type HomePriceCap = 0 | 25 | 50 | 100;

function formatSalesShort(sales: number): string {
  if (sales >= 1000) return `${(sales / 1000).toFixed(1).replace(".", ",")}k vendidos`;
  return `${sales} vendidos`;
}

export function ShopeeFlashDeals({ products }: ShopeeFlashDealsProps) {
  const [timeLeft, setTimeLeft] = useState<{ hours: string; minutes: string; seconds: string }>({
    hours: "01",
    minutes: "59",
    seconds: "59",
  });

  const [sort, setSort] = useState<HomeFlashSort>("featured");
  const [maxPrice, setMaxPrice] = useState<HomePriceCap>(0);
  const [query, setQuery] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  useEffect(() => {
    const updateTimer = () => {
      const now = new Date();
      const currentSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      const slotSeconds = 2 * 3600;
      const remainingSeconds = slotSeconds - (currentSeconds % slotSeconds);

      const h = Math.floor(remainingSeconds / 3600);
      const m = Math.floor((remainingSeconds % 3600) / 60);
      const s = remainingSeconds % 60;

      setTimeLeft({
        hours: String(h).padStart(2, "0"),
        minutes: String(m).padStart(2, "0"),
        seconds: String(s).padStart(2, "0"),
      });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, []);

  const visibleProducts = useMemo(() => {
    const cleanQ = query.trim().toLowerCase();
    const filtered = (products || []).filter((item) => {
      if (maxPrice > 0 && item.price > maxPrice) return false;
      if (cleanQ && !item.name.toLowerCase().includes(cleanQ)) return false;
      return true;
    });

    const copy = [...filtered];
    if (sort === "price_asc") {
      return copy.sort((a, b) => a.price - b.price);
    }
    if (sort === "price_desc") {
      return copy.sort((a, b) => b.price - a.price);
    }
    if (sort === "discount") {
      return copy.sort((a, b) => (b.discountRate ?? 0) - (a.discountRate ?? 0));
    }
    return copy;
  }, [products, sort, maxPrice, query]);

  const hasFilters = sort !== "featured" || maxPrice > 0 || Boolean(query.trim());

  const handleScroll = (direction: "left" | "right") => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({
      left: direction === "left" ? -600 : 600,
      behavior: "smooth",
    });
  };

  const checkScroll = () => {
    if (!scrollRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
    setCanScrollLeft(scrollLeft > 10);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 10);
  };

  if (!products || products.length === 0) return null;

  return (
    <section
      style={{
        backgroundColor: "#fff",
        borderRadius: "20px",
        marginBottom: "1.25rem",
        border: "1px solid rgba(15, 23, 42, 0.06)",
        boxShadow: "0 4px 24px -6px rgba(15, 23, 42, 0.05)",
        overflow: "hidden",
      }}
    >
      {/* Header Moderno e Confiável */}
      <div className="flash-deals-header">
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                width: "30px",
                height: "30px",
                borderRadius: "10px",
                background: "linear-gradient(135deg, #ff5a1f 0%, #f59e0b 100%)",
                color: "#fff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 4px 10px -2px rgba(255, 90, 31, 0.4)",
              }}
            >
              <Zap size={16} fill="#fff" />
            </span>
            <h2
              style={{
                margin: 0,
                color: "#0f172a",
                fontWeight: 900,
                fontSize: "1.12rem",
                letterSpacing: "-0.02em",
                fontFamily: "var(--font-outfit), sans-serif",
              }}
            >
              Ofertas Relâmpago
            </h2>
          </div>

          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px 9px",
              borderRadius: "999px",
              backgroundColor: "#ecfdf5",
              border: "1px solid #a7f3d0",
              color: "#047857",
              fontSize: "0.7rem",
              fontWeight: 800,
            }}
          >
            <ShieldCheck size={12} /> Curadoria verificada
          </span>

          {/* Timer limpo com tabular-nums */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              fontSize: "0.74rem",
              color: "#64748b",
              fontWeight: 700,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <Clock size={13} color="#64748b" />
            <span>Atualiza em</span>
            <span
              style={{
                backgroundColor: "#0f172a",
                color: "#fff",
                fontWeight: 800,
                fontSize: "0.76rem",
                padding: "3px 7px",
                borderRadius: "7px",
                letterSpacing: "0.04em",
              }}
            >
              {timeLeft.hours}:{timeLeft.minutes}:{timeLeft.seconds}
            </span>
          </div>
        </div>

        <a
          href="/ofertas-relampago"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "2px",
            color: "#ff5a1f",
            fontSize: "0.84rem",
            fontWeight: 700,
            textDecoration: "none",
            whiteSpace: "nowrap",
          }}
        >
          <span>Ver todas</span>
          <ChevronRight size={15} />
        </a>
      </div>

      {/* Barra Compacta de Ordenação por Preço e Filtros */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          padding: "0.65rem 1rem",
          backgroundColor: "#f8fafc",
          borderBottom: "1px solid #f1f5f9",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              fontSize: "0.74rem",
              fontWeight: 800,
              color: "#475569",
            }}
          >
            <ArrowUpDown size={13} color="#ff5a1f" />
            <select
              aria-label="Ordenar Ofertas Relâmpago"
              value={sort}
              onChange={(e) => setSort(e.target.value as HomeFlashSort)}
              style={{
                padding: "5px 10px",
                borderRadius: "999px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#ffffff",
                color: "#0f172a",
                fontSize: "0.76rem",
                fontWeight: 700,
                cursor: "pointer",
                outline: "none",
              }}
            >
              <option value="featured">Ordem: Destaques</option>
              <option value="price_asc">Menor preço</option>
              <option value="price_desc">Maior preço</option>
              <option value="discount">Maior desconto</option>
            </select>
          </label>

          {(
            [
              { val: 0, label: "Todos" },
              { val: 25, label: "Até R$ 25" },
              { val: 50, label: "Até R$ 50" },
              { val: 100, label: "Até R$ 100" },
            ] as Array<{ val: HomePriceCap; label: string }>
          ).map((cap) => {
            const active = maxPrice === cap.val;
            return (
              <button
                key={cap.val}
                type="button"
                onClick={() => setMaxPrice(cap.val)}
                style={{
                  padding: "4px 10px",
                  borderRadius: "999px",
                  border: active ? "1px solid #ff5a1f" : "1px solid #e2e8f0",
                  backgroundColor: active ? "#fff1ec" : "#ffffff",
                  color: active ? "#ee4d2d" : "#475569",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {cap.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              backgroundColor: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "999px",
              padding: "4px 10px",
              width: "165px",
            }}
          >
            <Search size={13} color="#64748b" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar oferta..."
              aria-label="Filtrar Ofertas Relâmpago"
              style={{
                border: "none",
                outline: "none",
                background: "transparent",
                fontSize: "0.76rem",
                color: "#0f172a",
                width: "100%",
              }}
            />
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSort("featured");
                setMaxPrice(0);
                setQuery("");
              }}
              title="Limpar filtros"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "3px",
                padding: "4px 9px",
                borderRadius: "999px",
                border: "1px solid #fecaca",
                backgroundColor: "#fef2f2",
                color: "#b91c1c",
                fontSize: "0.72rem",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              <X size={12} /> Limpar
            </button>
          )}
        </div>
      </div>

      {/* Carrossel Deslizável de Produtos */}
      <div style={{ position: "relative", padding: "1rem 0.65rem 1.15rem" }}>
        {visibleProducts.length === 0 ? (
          <div style={{ textAlign: "center", padding: "1.75rem 1rem", color: "#64748b", fontSize: "0.86rem" }}>
            <span>Nenhuma oferta relâmpago encontrada com esse filtro. </span>
            <button
              type="button"
              onClick={() => {
                setSort("featured");
                setMaxPrice(0);
                setQuery("");
              }}
              style={{
                background: "none",
                border: "none",
                color: "#ff5a1f",
                fontWeight: 800,
                cursor: "pointer",
                textDecoration: "underline",
              }}
            >
              Limpar filtro
            </button>
          </div>
        ) : (
          <>
            {canScrollLeft && (
              <button
                onClick={() => handleScroll("left")}
                aria-label="Rolar para esquerda"
                style={{
                  position: "absolute",
                  left: "10px",
                  top: "45%",
                  transform: "translateY(-50%)",
                  zIndex: 10,
                  width: "36px",
                  height: "36px",
                  borderRadius: "50%",
                  backgroundColor: "rgba(255,255,255,0.96)",
                  border: "1px solid rgba(15,23,42,0.1)",
                  boxShadow: "0 4px 14px rgba(15,23,42,0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#0f172a",
                }}
              >
                <ChevronLeft size={19} />
              </button>
            )}

            {canScrollRight && visibleProducts.length > 3 && (
              <button
                onClick={() => handleScroll("right")}
                aria-label="Rolar para direita"
                style={{
                  position: "absolute",
                  right: "10px",
                  top: "45%",
                  transform: "translateY(-50%)",
                  zIndex: 10,
                  width: "36px",
                  height: "36px",
                  borderRadius: "50%",
                  backgroundColor: "rgba(255,255,255,0.96)",
                  border: "1px solid rgba(15,23,42,0.1)",
                  boxShadow: "0 4px 14px rgba(15,23,42,0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#0f172a",
                }}
              >
                <ChevronRight size={19} />
              </button>
            )}

            <div
              ref={scrollRef}
              onScroll={checkScroll}
              style={{
                display: "flex",
                gap: "12px",
                overflowX: "auto",
                scrollBehavior: "smooth",
                padding: "0.25rem 0.4rem",
                scrollbarWidth: "none",
              }}
            >
              {visibleProducts.map((item) => {
                const hasDiscount = Boolean(item.discountRate && item.discountRate > 0);

                return (
                  <a
                    key={item.id}
                    href={`/go/${item.slug}?origin=flash_deals`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flash-deal-card"
                  >
                    <div style={{ position: "relative", width: "100%", aspectRatio: "1/1", backgroundColor: "#f8fafc", overflow: "hidden" }}>
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />

                      {hasDiscount && (
                        <span
                          style={{
                            position: "absolute",
                            top: "8px",
                            right: "8px",
                            backgroundColor: "#0f172a",
                            color: "#34d399",
                            fontSize: "0.66rem",
                            fontWeight: 800,
                            padding: "3px 7px",
                            borderRadius: "999px",
                            boxShadow: "0 2px 8px rgba(15,23,42,0.22)",
                          }}
                        >
                          -{item.discountRate}%
                        </span>
                      )}

                      {item.videoUrl && (
                        <div
                          style={{
                            position: "absolute",
                            bottom: "8px",
                            left: "8px",
                            backgroundColor: "rgba(15, 23, 42, 0.78)",
                            backdropFilter: "blur(6px)",
                            color: "#fff",
                            fontSize: "0.62rem",
                            fontWeight: 800,
                            padding: "2px 7px",
                            borderRadius: "999px",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          <Video size={10} color="#34d399" />
                          <span>VÍDEO</span>
                        </div>
                      )}
                    </div>

                    <div style={{ padding: "0.7rem 0.75rem 0.8rem", display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                      <div
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          color: "#1e293b",
                          lineHeight: 1.3,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                          minHeight: "2.05rem",
                        }}
                      >
                        {item.name}
                      </div>

                      <div
                        style={{
                          fontFamily: "var(--font-outfit)",
                          fontSize: "1.12rem",
                          fontWeight: 900,
                          color: "#0f172a",
                          letterSpacing: "-0.02em",
                          marginTop: "auto",
                        }}
                      >
                        R$ {formatBRLValue(item.price)}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "4px",
                          paddingTop: "5px",
                          borderTop: "1px solid #f1f5f9",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", color: "#059669" }}>
                          <ShieldCheck size={12} /> Verificado
                        </span>
                        <span style={{ color: "#64748b", whiteSpace: "nowrap" }}>
                          {item.sales && item.sales > 0 ? formatSalesShort(item.sales) : "Oferta ativa"}
                        </span>
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
