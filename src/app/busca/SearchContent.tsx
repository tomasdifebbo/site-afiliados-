"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { ShoppingBag, Star, Loader2, ExternalLink, ChevronDown, CheckCircle2, Flame } from "lucide-react";
import { ShopeeSearchBar } from "@/components/ShopeeSearchBar";
import PriceCompare from "@/components/PriceCompare";
import { detectProductCondition } from "@/lib/productCondition";
import {
  classifySearchProduct,
  formatCleanProductTitle,
  SearchProductGroup,
} from "@/lib/searchRelevance";
import { buildSearchProductDetailHref } from "@/lib/liveProductSlug";

interface LiveShopeeProduct {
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
  mlAffiliateLink?: string | null;
  mlMatchScore?: number | null;
  mlCheckedAt?: string | null;
  sales: number;
  ratingStar: number;
  shopName: string;
  productGroup?: SearchProductGroup;
  relevanceScore?: number;
}

function toSafeUrlSlug(text: string, fallbackId?: string): string {
  const clean = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return clean || fallbackId || "produto";
}

export default function SearchContent() {
  const searchParams = useSearchParams();
  const q = searchParams.get("q") || "";

  const [products, setProducts] = useState<LiveShopeeProduct[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [groupFilter, setGroupFilter] = useState<"all" | "main" | "accessory">("all");
  const [hideModifiedOrUsed, setHideModifiedOrUsed] = useState(false);
  const [sortBy, setSortBy] = useState<"relevance" | "price_asc" | "sales">("relevance");
  const [trendingTerms, setTrendingTerms] = useState<string[]>([]);

  const observerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/shopee/trending-searches?limit=16")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.success || !Array.isArray(data.terms)) return;
        const list = data.terms
          .map((t: { term?: string }) => t?.term)
          .filter((t: unknown): t is string => typeof t === "string" && t.length > 0);
        if (list.length > 0) setTrendingTerms(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // 1. Busca inicial da página 1 ao pesquisar ou mudar a busca
  useEffect(() => {
    if (!q.trim()) {
      setProducts([]);
      setHasNextPage(false);
      return;
    }

    let isMounted = true;
    const fetchPage1 = async () => {
      setLoadingInitial(true);
      setError("");
      setPage(1);
      setHasNextPage(true);

      try {
        const res = await fetch(`/api/shopee/live-search?q=${encodeURIComponent(q.trim())}&page=1&limit=24`);
        const data = await res.json();
        if (!isMounted) return;

        if (data.success) {
          setProducts(data.products || []);
          setHasNextPage(Boolean(data.pageInfo?.hasNextPage));
        } else {
          setError(data.error || "Não foi possível carregar os resultados.");
        }
      } catch {
        if (isMounted) setError("Erro ao se conectar com a Shopee.");
      } finally {
        if (isMounted) setLoadingInitial(false);
      }
    };

    fetchPage1();
    return () => { isMounted = false; };
  }, [q]);

  // 2. Carrega a próxima página conforme o usuário rola a tela
  const loadMore = useCallback(async () => {
    if (loadingInitial || loadingMore || !hasNextPage || !q.trim()) return;

    const nextPage = page + 1;
    setLoadingMore(true);

    try {
      const res = await fetch(`/api/shopee/live-search?q=${encodeURIComponent(q.trim())}&page=${nextPage}&limit=24`);
      const data = await res.json();

      if (data.success && Array.isArray(data.products)) {
        setProducts((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = data.products.filter((p: LiveShopeeProduct) => !existingIds.has(p.id));
          return [...prev, ...uniqueNew];
        });
        setPage(nextPage);
        setHasNextPage(Boolean(data.pageInfo?.hasNextPage));
      } else {
        setHasNextPage(false);
      }
    } catch {
      // Em caso de instabilidade, mantém o estado para permitir nova tentativa
    } finally {
      setLoadingMore(false);
    }
  }, [loadingInitial, loadingMore, hasNextPage, page, q]);

  // 3. IntersectionObserver para rolagem infinita automática ao chegar perto do fim da página
  useEffect(() => {
    const sentinel = observerRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: "500px 0px" } // Dispara 500px antes do fim para rolagem contínua e sem paradas
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore]);

  const formatBRL = (val?: number | null) => {
    if (!val) return "Consulte";
    return val.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <div style={{ backgroundColor: "#f5f5f5", minHeight: "100vh", padding: "2rem 0 5rem 0" }}>
      <div className="container">
        {/* Barra de Busca Topo */}
        <div style={{ marginBottom: "2rem" }}>
          <ShopeeSearchBar initialQuery={q} trendingTerms={trendingTerms.slice(0, 7)} />
        </div>

        {/* Cabeçalho de Resultados */}
        <div style={{ marginBottom: "1.5rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <h1 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#0f172a", margin: "0 0 4px 0" }}>
              {q ? (
                <>Resultados para <span style={{ color: "#FF5722" }}>&ldquo;{q}&rdquo;</span> direto da Shopee</>
              ) : (
                "Busca Direta na Shopee"
              )}
            </h1>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "#64748b" }}>
              Produtos atualizados em tempo real com links oficiais de afiliados com desconto. Role para baixo para ver mais!
            </p>
          </div>

          {products.length > 0 && (
            <div style={{ fontSize: "0.82rem", background: "#fff", padding: "6px 14px", borderRadius: "100px", border: "1px solid #e2e8f0", color: "#475569", fontWeight: 700 }}>
              ⚡ {products.length} ofertas carregadas {hasNextPage ? "(rolagem contínua ativa)" : ""}
            </div>
          )}
        </div>

        {/* Busca vazia: exibe painel de Buscas em Alta Hoje */}
        {!loadingInitial && !q.trim() && trendingTerms.length > 0 && (
          <div
            style={{
              background: "#fff",
              borderRadius: "18px",
              padding: "1.5rem",
              border: "1px solid #e2e8f0",
              boxShadow: "0 4px 16px rgba(15, 23, 42, 0.04)",
              marginBottom: "1.5rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1rem" }}>
              <Flame size={18} color="#ee4d2d" />
              <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800, color: "#0f172a" }}>
                Buscas em alta hoje na Shopee
              </h2>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {trendingTerms.map((term) => (
                <a
                  key={term}
                  href={`/busca?q=${encodeURIComponent(term)}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "8px 14px",
                    borderRadius: "999px",
                    background: "#fff7f2",
                    border: "1px solid rgba(255, 90, 31, 0.25)",
                    color: "#0f172a",
                    fontSize: "0.84rem",
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  🔥 {term}
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Loading Inicial */}
        {loadingInitial && (
          <div style={{ textAlign: "center", padding: "5rem 1rem", background: "#fff", borderRadius: "16px", border: "1px solid #e2e8f0" }}>
            <Loader2 size={40} className="animate-spin" style={{ color: "#FF5722", margin: "0 auto 14px auto" }} />
            <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "#1e293b", margin: "0 0 6px 0" }}>
              Buscando na Shopee e gerando seus links de desconto...
            </h3>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "#64748b" }}>
              Consultando os produtos mais vendidos e com melhor avaliação para você.
            </p>
          </div>
        )}

        {/* Error State */}
        {!loadingInitial && error && (
          <div style={{ textAlign: "center", padding: "4rem 1rem", background: "#fef2f2", borderRadius: "16px", border: "1px solid #fecaca", color: "#991b1b" }}>
            <p style={{ fontWeight: 700, margin: 0 }}>⚠️ {error}</p>
          </div>
        )}

        {/* Empty State */}
        {!loadingInitial && !error && q && products.length === 0 && (
          <div style={{ textAlign: "center", padding: "4rem 1rem", background: "#fff", borderRadius: "16px", border: "1px solid #e2e8f0" }}>
            <ShoppingBag size={48} style={{ color: "#94a3b8", margin: "0 auto 12px auto" }} />
            <h3 style={{ fontSize: "1.1rem", fontWeight: 800, color: "#1e293b", marginBottom: "6px" }}>
              Nenhum produto encontrado para &ldquo;{q}&rdquo;
            </h3>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "#64748b" }}>
              Tente buscar por termos mais genéricos, como &ldquo;relogio&rdquo;, &ldquo;fone&rdquo; ou &ldquo;luminaria&rdquo;.
            </p>
          </div>
        )}

        {/* Filtros Rápidos de Relevância & Condição */}
        {!loadingInitial && products.length > 0 && (() => {
          const classified = products.map((item) => {
            const rel = classifySearchProduct(item.name, q, item.price, item.sales, item.ratingStar);
            const cond = detectProductCondition(item.name);
            return {
              ...item,
              displayName: formatCleanProductTitle(item.name),
              _group: item.productGroup || rel.group,
              _score: item.relevanceScore ?? rel.relevanceScore,
              _cond: cond,
            };
          });

          const mainCount = classified.filter((p) => p._group === "main").length;
          const accCount = classified.filter((p) => p._group === "accessory").length;

          const filteredList = classified
            .filter((p) => (groupFilter === "all" ? true : p._group === groupFilter))
            .filter((p) =>
              hideModifiedOrUsed ? p._cond.type !== "unlocked" && p._cond.type !== "used" : true
            );

          // Mantém a ordem de chegada (cada página já vem ordenada e deduplicada pela API)
          // para que novos itens na rolagem infinita sempre entrem ABAIXO, sem empurrar a lista para cima.
          const visibleProducts =
            sortBy === "relevance"
              ? filteredList
              : [...filteredList].sort((a, b) => {
                  if (sortBy === "price_asc") return (a.price || 0) - (b.price || 0);
                  return (b.sales || 0) - (a.sales || 0);
                });

          return (
            <>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  marginBottom: "1rem",
                  background: "#fff",
                  padding: "0.75rem 1rem",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {[
                    { id: "all" as const, label: `Todos (${classified.length})` },
                    { id: "main" as const, label: `Principais / Aparelhos (${mainCount})` },
                    { id: "accessory" as const, label: `Acessórios & Proteção (${accCount})` },
                  ].map((tab) => {
                    const active = groupFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setGroupFilter(tab.id)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "999px",
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          border: active ? "1px solid #FF5722" : "1px solid #cbd5e1",
                          background: active ? "#fff4f1" : "#f8fafc",
                          color: active ? "#ea580c" : "#334155",
                          cursor: "pointer",
                        }}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      color: "#334155",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={hideModifiedOrUsed}
                      onChange={(e) => setHideModifiedOrUsed(e.target.checked)}
                    />
                    Ocultar desbloqueados/usados
                  </label>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as "relevance" | "price_asc" | "sales")}
                    style={{
                      padding: "6px 10px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      color: "#1e293b",
                      background: "#fff",
                    }}
                  >
                    <option value="relevance">Ordenar: Relevância</option>
                    <option value="price_asc">Menor Preço</option>
                    <option value="sales">Mais Vendidos</option>
                  </select>
                </div>
              </div>

              <div className="product-grid">
                {visibleProducts.map((item) => {
                  const salesStr = item.sales >= 1000 ? `${(item.sales / 1000).toFixed(1)} mil` : String(item.sales);
                  const detailHref = buildSearchProductDetailHref(item, q);
                  return (
                    <div
                      key={item.id}
                      className="product-card"
                      style={{
                        backgroundColor: "#fff",
                        borderRadius: "12px",
                        overflow: "hidden",
                        border: "1px solid #e2e8f0",
                        display: "flex",
                        flexDirection: "column",
                        boxShadow: "0 2px 10px rgba(0,0,0,0.03)",
                      }}
                    >
                      {/* Foto do Produto clicável para abrir os detalhes */}
                      <a
                        href={detailHref}
                        aria-label={`Ver detalhes de ${item.displayName}`}
                        style={{
                          display: "block",
                          position: "relative",
                          width: "100%",
                          aspectRatio: "1/1",
                          backgroundColor: "#f8fafc",
                          overflow: "hidden",
                        }}
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          style={{ width: "100%", height: "100%", objectFit: "cover", transition: "transform 0.3s ease" }}
                          loading="lazy"
                        />

                        {item.discountRate && item.discountRate > 0 && (
                          <span className="product-card-badge-right" style={{ background: "#FF5722", color: "#fff", fontWeight: 800 }}>
                            -{item.discountRate}%
                          </span>
                        )}
                      </a>

                      {/* Detalhes */}
                      <div className="product-card-body" style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                        <div>
                          {/* Vendas e Avaliação */}
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.72rem", color: "#64748b", marginBottom: "6px", minHeight: "18px" }}>
                            {item.ratingStar >= 4.5 ? (
                              <span style={{ display: "inline-flex", alignItems: "center", color: "#b45309", fontWeight: 700 }}>
                                <Star size={11} fill="#f59e0b" color="#f59e0b" style={{ marginRight: "2px" }} />
                                {item.ratingStar.toFixed(1)}
                              </span>
                            ) : item.ratingStar > 0 && item.ratingStar < 4.0 ? (
                              <span style={{ display: "inline-flex", alignItems: "center", color: "#94a3b8", fontWeight: 600 }}>
                                Nota {item.ratingStar.toFixed(1)}
                              </span>
                            ) : item.ratingStar > 0 ? (
                              <span style={{ display: "inline-flex", alignItems: "center", color: "#64748b", fontWeight: 600 }}>
                                ★ {item.ratingStar.toFixed(1)}
                              </span>
                            ) : null}
                            {item.sales > 0 && <span>• {salesStr} vendidos</span>}
                          </div>

                          {/* Nome padronizado clicável em até 2 linhas */}
                          <a
                            href={detailHref}
                            style={{ textDecoration: "none", color: "inherit", display: "block" }}
                          >
                            <h3
                              className="product-card-title"
                              title={item.name}
                              style={{
                                fontSize: "0.82rem",
                                fontWeight: 700,
                                lineHeight: 1.4,
                                minHeight: "2.8em",
                                color: "#1e293b",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                                marginBottom: "6px",
                                cursor: "pointer",
                              }}
                            >
                              {item.displayName}
                            </h3>
                          </a>

                          {item._cond.label && (
                            <div
                              className={`pc-condition-badge pc-condition-${item._cond.type}`}
                              title={item._cond.warning || item._cond.label}
                            >
                              {item._cond.label}
                            </div>
                          )}
                        </div>

                        {/* Preço e Comparador / Botão */}
                        {item.price > 0 ? (
                          <div style={{ marginTop: "auto", paddingTop: "0.5rem" }}>
                            <PriceCompare
                              slug={item.slug || toSafeUrlSlug(item.name, item.itemId || item.id)}
                              origin="search"
                              shopeePrice={item.price}
                              mlPrice={item.mlPrice ?? null}
                              mlTitle={item.mlTitle ?? null}
                              mlMatchScore={item.mlMatchScore ?? null}
                              mlAffiliateLink={item.mlAffiliateLink ?? null}
                              mlDirectUrl={item.mlLink || undefined}
                              mlCheckedAt={item.mlCheckedAt || null}
                              productName={item.name}
                              shopeeDirectUrl={item.affiliateLink || undefined}
                            />
                          </div>
                        ) : (
                    <div className="product-card-bottom" style={{ marginTop: "auto" }}>
                      <div className="product-card-price-block">
                        <div className="product-card-price-header">
                          {item.originalPrice && item.originalPrice > item.price ? (
                            <span className="product-card-old-price">
                              De R$ {formatBRL(item.originalPrice)}
                            </span>
                          ) : (
                            <span className="product-card-price-label">Melhor Preço</span>
                          )}

                          {item.discountRate && item.discountRate > 0 ? (
                            <span className="product-card-discount-pill">
                              -{item.discountRate}% OFF
                            </span>
                          ) : null}
                        </div>

                        <div className="product-card-price">
                          <span className="product-card-currency">R$</span>
                          <span className="product-card-price-value" style={{ fontSize: "1.25rem", fontWeight: 900, color: "#FF5722" }}>
                            {formatBRL(item.price)}
                          </span>
                        </div>
                      </div>

                      <a
                        href={item.affiliateLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="product-card-btn"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "6px",
                          background: "linear-gradient(135deg, #FF5722 0%, #FF7A00 100%)",
                          color: "#fff",
                          padding: "10px 14px",
                          borderRadius: "10px",
                          fontWeight: 800,
                          fontSize: "0.85rem",
                          textDecoration: "none",
                          boxShadow: "0 2px 8px rgba(255,87,34,0.3)",
                          width: "100%",
                          boxSizing: "border-box",
                        }}
                      >
                        Ver na Shopee <ExternalLink size={14} />
                      </a>
                    </div>
                    )}

                    <a
                      href={detailHref}
                      style={{
                        display: "block",
                        textAlign: "center",
                        marginTop: "8px",
                        padding: "5px 8px",
                        borderRadius: "8px",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        fontSize: "0.74rem",
                        fontWeight: 700,
                        color: "#475569",
                        textDecoration: "none",
                      }}
                    >
                      Ver detalhes do produto
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
          </>
          );
        })()}

        {/* Loading Mais Produtos (Infinite Scroll) */}
        {loadingMore && (
          <div style={{ textAlign: "center", padding: "2.5rem 1rem", marginTop: "1.5rem" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "10px", background: "#fff", padding: "10px 24px", borderRadius: "100px", border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
              <Loader2 size={18} className="animate-spin" style={{ color: "#FF5722" }} />
              <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "#1e293b" }}>
                Carregando mais produtos da Shopee...
              </span>
            </div>
          </div>
        )}

        {/* Sentinel para o IntersectionObserver disparar a próxima página */}
        <div ref={observerRef} style={{ height: "40px", marginTop: "10px" }} />

        {/* Botão de fallback caso queira carregar manualmente */}
        {!loadingInitial && !loadingMore && hasNextPage && products.length > 0 && (
          <div style={{ textAlign: "center", marginTop: "1rem" }}>
            <button
              onClick={loadMore}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                background: "#fff",
                color: "#FF5722",
                border: "2px solid #FF5722",
                borderRadius: "100px",
                padding: "10px 28px",
                fontSize: "0.9rem",
                fontWeight: 800,
                cursor: "pointer",
                boxShadow: "0 4px 12px rgba(255,87,34,0.12)",
                transition: "all 0.2s ease",
              }}
            >
              <span>Carregar Mais Produtos</span>
              <ChevronDown size={18} />
            </button>
          </div>
        )}

        {/* Fim dos resultados */}
        {!loadingInitial && !hasNextPage && products.length > 0 && (
          <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "#64748b", fontSize: "0.9rem", fontWeight: 600 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "#f8fafc", padding: "8px 20px", borderRadius: "100px", border: "1px solid #e2e8f0" }}>
              <CheckCircle2 size={16} style={{ color: "#10b981" }} />
              <span>Você viu todas as ofertas disponíveis para &ldquo;{q}&rdquo;!</span>
            </div>
          </div>
        )}

        {/* Retenção de sessão: Buscas em alta relacionadas */}
        {!loadingInitial && q.trim() && trendingTerms.length > 0 && (
          <div
            style={{
              marginTop: "2rem",
              background: "#fff",
              borderRadius: "18px",
              padding: "1.25rem 1.4rem",
              border: "1px solid #e2e8f0",
              boxShadow: "0 2px 12px rgba(15, 23, 42, 0.04)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "7px", marginBottom: "0.85rem" }}>
              <Flame size={17} color="#ee4d2d" />
              <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800, color: "#0f172a" }}>
                Quem buscou &ldquo;{q}&rdquo; também está procurando hoje
              </h3>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {trendingTerms
                .filter((term) => term.toLowerCase() !== q.trim().toLowerCase())
                .slice(0, 10)
                .map((term) => (
                  <a
                    key={term}
                    href={`/busca?q=${encodeURIComponent(term)}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "6px 13px",
                      borderRadius: "999px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      color: "#334155",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    {term}
                  </a>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
