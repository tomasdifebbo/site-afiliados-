"use client";

import { useEffect, useRef, useState } from "react";
import { Flame, TrendingUp, Star, Loader2, ArrowRight, Sparkles } from "lucide-react";
import PriceCompare from "@/components/PriceCompare";
import { formatCleanProductTitle } from "@/lib/searchRelevance";
import type { TrendingSearchTerm } from "@/lib/trendingSearches";

interface ShowcaseProduct {
  id: string;
  itemId: string;
  name: string;
  slug?: string;
  price: number;
  originalPrice?: number | null;
  discountRate?: number | null;
  imageUrl: string;
  affiliateLink: string;
  mlTitle?: string | null;
  mlPrice?: number | null;
  mlLink?: string | null;
  mlCheckedAt?: string | null;
  sales: number;
  ratingStar: number;
}

interface HomeTrendingSearchesShowcaseProps {
  terms: TrendingSearchTerm[];
  updatedDate: string;
}

function toSafeSlug(text: string, fallbackId: string): string {
  const clean = (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 75);
  return clean || fallbackId || "produto";
}

function formatSales(sales?: number): string {
  if (!sales || sales <= 0) return "";
  if (sales >= 1000) {
    return `${(sales / 1000).toFixed(1).replace(".", ",")} mil vendidos`;
  }
  return `${sales} vendidos`;
}

export function HomeTrendingSearchesShowcase({
  terms,
  updatedDate,
}: HomeTrendingSearchesShowcaseProps) {
  const tabTerms = terms.slice(0, 6);
  const [activeTerm, setActiveTerm] = useState<string>(tabTerms[0]?.term || "");
  const [products, setProducts] = useState<ShowcaseProduct[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const cacheRef = useRef<Map<string, ShowcaseProduct[]>>(new Map());

  useEffect(() => {
    if (!activeTerm) return;

    const cached = cacheRef.current.get(activeTerm);
    if (cached) {
      setProducts(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetch(`/api/shopee/live-search?q=${encodeURIComponent(activeTerm)}&page=1&limit=8`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const list: ShowcaseProduct[] = Array.isArray(data?.products)
          ? data.products.slice(0, 8)
          : [];
        cacheRef.current.set(activeTerm, list);
        setProducts(list);
      })
      .catch(() => {
        if (!cancelled) setProducts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTerm]);

  if (tabTerms.length === 0) return null;

  const formattedDate = (() => {
    const parts = updatedDate.split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
    return "hoje";
  })();

  return (
    <section
      aria-label="Buscas em alta hoje na Shopee"
      style={{
        backgroundColor: "#fff",
        padding: "1.35rem",
        borderRadius: "20px",
        marginBottom: "1.5rem",
        border: "1px solid rgba(15, 23, 42, 0.06)",
        boxShadow: "0 4px 20px -6px rgba(15, 23, 42, 0.06)",
      }}
    >
      {/* Cabeçalho */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "10px",
          flexWrap: "wrap",
          marginBottom: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span
            style={{
              width: "30px",
              height: "30px",
              borderRadius: "10px",
              background: "linear-gradient(135deg, #ee4d2d 0%, #ff7a00 100%)",
              color: "#fff",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 3px 10px rgba(238, 77, 45, 0.28)",
            }}
          >
            <Flame size={16} />
          </span>
          <h2
            style={{
              fontFamily: "var(--font-outfit)",
              fontSize: "1.15rem",
              fontWeight: 800,
              color: "#0f172a",
              margin: 0,
              letterSpacing: "-0.01em",
            }}
          >
            Buscas em alta hoje na Shopee
          </h2>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px 10px",
              borderRadius: "999px",
              backgroundColor: "#fff1ec",
              border: "1px solid rgba(255, 90, 31, 0.25)",
              color: "#ee4d2d",
              fontSize: "0.7rem",
              fontWeight: 800,
            }}
          >
            <Sparkles size={11} /> Atualizado {formattedDate}
          </span>
        </div>

        <a
          href={`/busca?q=${encodeURIComponent(activeTerm)}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            fontSize: "0.84rem",
            color: "#ff5a1f",
            fontWeight: 700,
            textDecoration: "none",
            whiteSpace: "nowrap",
          }}
        >
          Ver tudo de &ldquo;{activeTerm}&rdquo; <ArrowRight size={14} />
        </a>
      </div>

      {/* Abas dos 6 termos em alta */}
      <div
        style={{
          display: "flex",
          gap: "8px",
          overflowX: "auto",
          paddingBottom: "8px",
          marginBottom: "1rem",
          scrollbarWidth: "thin",
        }}
      >
        {tabTerms.map((item, idx) => {
          const isActive = item.term === activeTerm;
          return (
            <button
              key={item.slug || item.term}
              type="button"
              onClick={() => setActiveTerm(item.term)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                borderRadius: "999px",
                border: isActive ? "1px solid #ee4d2d" : "1px solid #e2e8f0",
                background: isActive
                  ? "linear-gradient(135deg, #ee4d2d 0%, #ff7a00 100%)"
                  : "#f8fafc",
                color: isActive ? "#fff" : "#334155",
                fontWeight: 800,
                fontSize: "0.8rem",
                whiteSpace: "nowrap",
                cursor: "pointer",
                flexShrink: 0,
                boxShadow: isActive ? "0 4px 12px rgba(238, 77, 45, 0.26)" : "none",
                transition: "all 0.15s ease",
              }}
            >
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 900,
                  opacity: isActive ? 0.95 : 0.65,
                }}
              >
                #{idx + 1}
              </span>
              <span>{item.term}</span>
              {item.badge === "hot" && (
                <TrendingUp size={12} color={isActive ? "#fde047" : "#ee4d2d"} />
              )}
            </button>
          );
        })}
      </div>

      {/* Grade de produtos da aba ativa */}
      {loading ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "10px",
            padding: "3rem 1rem",
            color: "#64748b",
            fontWeight: 700,
            fontSize: "0.9rem",
          }}
        >
          <Loader2 size={18} className="animate-spin" color="#ff5a1f" />
          Carregando ofertas em alta de &ldquo;{activeTerm}&rdquo;...
        </div>
      ) : products.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "2rem 1rem",
            color: "#64748b",
            fontSize: "0.88rem",
          }}
        >
          Nenhuma oferta encontrada agora para &ldquo;{activeTerm}&rdquo;.{" "}
          <a
            href={`/busca?q=${encodeURIComponent(activeTerm)}`}
            style={{ color: "#ee4d2d", fontWeight: 700 }}
          >
            Tentar na busca completa →
          </a>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: "14px",
          }}
        >
          {products.map((prod) => {
            const cleanTitle = formatCleanProductTitle(prod.name) || prod.name;
            const safeSlug = prod.slug || toSafeSlug(prod.name, prod.id);
            const salesLabel = formatSales(prod.sales);
            return (
              <div
                key={prod.id}
                style={{
                  background: "#fff",
                  borderRadius: "16px",
                  border: "1px solid rgba(15, 23, 42, 0.08)",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)",
                }}
              >
                <a
                  href={prod.affiliateLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    position: "relative",
                    display: "block",
                    aspectRatio: "1 / 1",
                    background: "#f8fafc",
                    overflow: "hidden",
                  }}
                >
                  {prod.discountRate && prod.discountRate > 0 ? (
                    <span
                      style={{
                        position: "absolute",
                        top: "8px",
                        right: "8px",
                        zIndex: 2,
                        background: "#ee4d2d",
                        color: "#fff",
                        fontSize: "0.7rem",
                        fontWeight: 900,
                        padding: "3px 8px",
                        borderRadius: "8px",
                        boxShadow: "0 2px 6px rgba(238, 77, 45, 0.35)",
                      }}
                    >
                      -{prod.discountRate}%
                    </span>
                  ) : null}
                  <img
                    src={prod.imageUrl}
                    alt={cleanTitle}
                    loading="lazy"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                </a>

                <div
                  style={{
                    padding: "11px 12px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "7px",
                    flex: 1,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      fontSize: "0.72rem",
                      color: "#64748b",
                      fontWeight: 700,
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", color: "#d97706" }}>
                      <Star size={12} fill="#f59e0b" color="#f59e0b" />
                      {Number(prod.ratingStar || 4.8).toFixed(1)}
                    </span>
                    {salesLabel ? <span>• {salesLabel}</span> : null}
                  </div>

                  <a
                    href={prod.affiliateLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={cleanTitle}
                    style={{
                      fontSize: "0.84rem",
                      fontWeight: 800,
                      color: "#0f172a",
                      textDecoration: "none",
                      lineHeight: 1.32,
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                      minHeight: "2.25rem",
                    }}
                  >
                    {cleanTitle}
                  </a>

                  <div style={{ marginTop: "auto" }}>
                    <PriceCompare
                      slug={safeSlug}
                      origin="trending_home"
                      shopeePrice={prod.price}
                      mlPrice={prod.mlPrice}
                      mlTitle={prod.mlTitle}
                      mlCheckedAt={prod.mlCheckedAt}
                      shopeeDirectUrl={prod.affiliateLink}
                      mlDirectUrl={prod.mlLink || undefined}
                      productName={prod.name}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CTA inferior */}
      <div style={{ textAlign: "center", marginTop: "1.1rem" }}>
        <a
          href={`/busca?q=${encodeURIComponent(activeTerm)}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 20px",
            borderRadius: "999px",
            background: "#fff1ec",
            border: "1px solid rgba(255, 90, 31, 0.28)",
            color: "#ee4d2d",
            fontWeight: 800,
            fontSize: "0.82rem",
            textDecoration: "none",
          }}
        >
          Ver todas as ofertas de &ldquo;{activeTerm}&rdquo; <ArrowRight size={14} />
        </a>
      </div>
    </section>
  );
}
