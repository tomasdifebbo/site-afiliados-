"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Loader2,
  Scissors,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Ticket,
} from "lucide-react";
import type { PublicCouponShopItem } from "@/lib/couponShops";
import {
  sortShopProducts,
  type ShopProductCardItem,
  type ShopProductSort,
} from "@/lib/shopProductsShared";
import { safeResponseJson } from "@/lib/safeJson";

interface ShopShowcaseClientProps {
  shop: PublicCouponShopItem;
  initialProducts: ShopProductCardItem[];
  initialHasNextPage: boolean;
  relatedShops: PublicCouponShopItem[];
}

function formatBrl(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatSales(sales: number): string {
  if (sales >= 1000) {
    return `${(sales / 1000).toFixed(1).replace(".", ",")} mil vendidos`;
  }
  return `${sales} vendidos`;
}

export function ShopShowcaseClient({
  shop,
  initialProducts,
  initialHasNextPage,
  relatedShops,
}: ShopShowcaseClientProps) {
  const [products, setProducts] = useState<ShopProductCardItem[]>(initialProducts);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(initialHasNextPage);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sort, setSort] = useState<ShopProductSort>("sales");
  const [search, setSearch] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  const goShopHref = `/go-loja/${encodeURIComponent(shop.shopId)}`;

  const handleCopyCode = () => {
    if (!shop.couponCode) return;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shop.couponCode).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 4000);
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasNextPage) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await fetch(
        `/api/loja/${encodeURIComponent(shop.shopId)}/products?page=${nextPage}&limit=24`,
        { cache: "no-store" }
      );
      const data = await safeResponseJson(res);
      if (res.ok && data?.success && Array.isArray(data.items)) {
        setProducts((prev) => {
          const seen = new Set(prev.map((p) => p.itemId));
          const merged = [...prev];
          for (const item of data.items as ShopProductCardItem[]) {
            if (!seen.has(item.itemId)) {
              seen.add(item.itemId);
              merged.push(item);
            }
          }
          return merged;
        });
        setPage(nextPage);
        setHasNextPage(Boolean(data.hasNextPage));
      } else {
        setHasNextPage(false);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? products.filter((p) => p.name.toLowerCase().includes(q))
      : products;
    return sortShopProducts(filtered, sort);
  }, [products, search, sort]);

  return (
    <div style={{ background: "linear-gradient(180deg, #fff7f2 0%, #f6f7fb 260px, #f6f7fb 100%)", minHeight: "100vh", paddingBottom: "4rem" }}>
      <div className="container" style={{ paddingTop: "1.25rem" }}>
        {/* Breadcrumb */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", marginBottom: "1rem" }}>
          <Link
            href="/lojas-com-cupom"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.84rem",
              fontWeight: 800,
              color: "#334155",
              textDecoration: "none",
              background: "#fff",
              border: "1px solid #e2e8f0",
              padding: "7px 13px",
              borderRadius: "999px",
            }}
          >
            <ArrowLeft size={15} /> Todas as Lojas com Cupom
          </Link>
        </div>

        {/* Hero da Loja com Link Direto pra Página da Loja + Cupom */}
        <section className="shop-showcase-hero">
          <div className="shop-showcase-hero-main">
            <div className="shop-showcase-logo-wrap">
              {shop.imageUrl ? (
                <img
                  src={shop.imageUrl}
                  alt={shop.shopName}
                  className="shop-showcase-logo"
                />
              ) : (
                <Store size={36} color="#ff7337" />
              )}
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
                {shop.isOfficialMall ? (
                  <span className="shop-badge-mall">
                    <ShieldCheck size={12} /> Shopee Oficial (Mall)
                  </span>
                ) : shop.isPreferred ? (
                  <span className="shop-badge-preferred">Loja Indicada Shopee</span>
                ) : (
                  <span className="shop-badge-verified">Loja Verificada</span>
                )}

                {shop.ratingStar > 0 && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "3px 9px",
                      borderRadius: "999px",
                      background: "rgba(251, 191, 36, 0.16)",
                      border: "1px solid rgba(251, 191, 36, 0.35)",
                      color: "#fde68a",
                      fontSize: "0.75rem",
                      fontWeight: 800,
                    }}
                  >
                    <Star size={12} fill="#fbbf24" color="#fbbf24" /> {shop.ratingStar.toFixed(1)}
                  </span>
                )}

                <span
                  style={{
                    fontSize: "0.75rem",
                    color: "#cbd5e1",
                    fontWeight: 700,
                    background: "rgba(255,255,255,0.08)",
                    padding: "3px 10px",
                    borderRadius: "999px",
                  }}
                >
                  {shop.category}
                </span>
              </div>

              <h1
                style={{
                  fontFamily: "var(--font-outfit)",
                  fontSize: "clamp(1.45rem, 3vw, 2.15rem)",
                  fontWeight: 900,
                  margin: "0 0 6px",
                  color: "#ffffff",
                  letterSpacing: "-0.025em",
                }}
              >
                {shop.shopName}
              </h1>

              <p style={{ margin: 0, color: "#fed7aa", fontSize: "0.9rem", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <Ticket size={15} color="#fb923c" />
                <span>{shop.voucherSummary}</span>
              </p>
            </div>
          </div>

          <div className="shop-showcase-hero-actions">
            {shop.couponCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  padding: "9px 14px",
                  borderRadius: "12px",
                  border: "1.5px dashed #fb923c",
                  background: "rgba(255, 247, 237, 0.98)",
                  color: "#9a3412",
                  cursor: "pointer",
                  width: "100%",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "0.7rem", fontWeight: 800 }}>
                  <Scissors size={12} /> CUPOM
                </span>
                <span style={{ fontFamily: "monospace", fontWeight: 900, fontSize: "1rem", color: "#0f172a", letterSpacing: "0.06em" }}>
                  {shop.couponCode}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "0.72rem", fontWeight: 800, color: copiedCode ? "#15803d" : "#c2410c" }}>
                  {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                  {copiedCode ? "Copiado!" : "Copiar"}
                </span>
              </button>
            )}

            <a
              href={goShopHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleCopyCode}
              className="shop-showcase-store-cta"
            >
              <Store size={17} />
              <span>
                {shop.couponCode
                  ? "Copiar Cupom e Abrir Página da Loja"
                  : "Ir para a Página Oficial da Loja na Shopee"}
              </span>
              <ExternalLink size={15} />
            </a>

            <div style={{ fontSize: "0.73rem", color: "#94a3b8", textAlign: "center" }}>
              ✅ Link oficial da loja na Shopee · Clique em &ldquo;Seguir&rdquo; na loja para liberar cupons extras
            </div>
          </div>
        </section>

        {/* Barra de Filtros e Ordenação dos Produtos da Loja */}
        <div
          style={{
            background: "#fff",
            borderRadius: "16px",
            padding: "0.95rem 1.15rem",
            marginBottom: "1.25rem",
            border: "1px solid rgba(15, 23, 42, 0.07)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 800, color: "#0f172a", marginRight: "4px", display: "inline-flex", alignItems: "center", gap: "5px" }}>
              <ShoppingBag size={15} color="#ee4d2d" />
              Produtos de {shop.shopName} ({visibleProducts.length})
            </span>

            {(
              [
                { id: "sales", label: "🔥 Mais vendidos" },
                { id: "discount", label: "🏷️ Maior desconto" },
                { id: "price_asc", label: "⬇️ Menor preço" },
                { id: "price_desc", label: "⬆️ Maior preço" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSort(opt.id)}
                style={{
                  padding: "6px 11px",
                  borderRadius: "999px",
                  border: sort === opt.id ? "1px solid #ee4d2d" : "1px solid #e2e8f0",
                  background: sort === opt.id ? "#fff1ec" : "#f8fafc",
                  color: sort === opt.id ? "#ee4d2d" : "#475569",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div style={{ position: "relative", flex: "1 1 200px", maxWidth: "270px" }}>
            <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar em ${shop.shopName}...`}
              style={{
                width: "100%",
                padding: "7px 10px 7px 32px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                fontSize: "0.82rem",
                background: "#f8fafc",
              }}
            />
          </div>
        </div>

        {/* Grade de Produtos da Loja */}
        {visibleProducts.length === 0 ? (
          <div
            style={{
              background: "#fff",
              borderRadius: "20px",
              padding: "2.5rem 1.5rem",
              textAlign: "center",
              border: "1px solid rgba(15, 23, 42, 0.07)",
              marginBottom: "1.5rem",
            }}
          >
            <Store size={38} color="#ee4d2d" style={{ margin: "0 auto 10px", opacity: 0.7 }} />
            <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.15rem", fontWeight: 800, color: "#0f172a", margin: "0 0 6px" }}>
              {search.trim()
                ? `Nenhum item encontrado para "${search.trim()}"`
                : `Veja todos os produtos direto na loja ${shop.shopName}`}
            </h2>
            <p style={{ color: "#64748b", fontSize: "0.88rem", margin: "0 0 1.1rem" }}>
              Acesse a página oficial da loja na Shopee para ver o catálogo completo e resgatar todos os cupons ativos!
            </p>
            <a
              href={goShopHref}
              target="_blank"
              rel="noopener noreferrer"
              className="coupon-cta-btn is-shopee"
              style={{ maxWidth: "320px", margin: "0 auto", textDecoration: "none" }}
            >
              Abrir Página da Loja na Shopee <ExternalLink size={15} />
            </a>
          </div>
        ) : (
          <>
            <div className="shop-products-grid">
              {visibleProducts.map((prod) => (
                <article key={prod.itemId} className="shop-product-card">
                  <a
                    href={prod.affiliateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shop-product-img-link"
                  >
                    {prod.discountRate > 0 && (
                      <span className="shop-product-discount-badge">
                        -{prod.discountRate}% OFF
                      </span>
                    )}
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      loading="lazy"
                      className="shop-product-img"
                    />
                  </a>

                  <div className="shop-product-body">
                    <a
                      href={prod.affiliateUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shop-product-title"
                    >
                      {prod.name}
                    </a>

                    <div className="shop-product-stats">
                      {prod.ratingStar > 0 && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", color: "#b45309", fontWeight: 800 }}>
                          <Star size={11} fill="#f59e0b" color="#f59e0b" /> {prod.ratingStar.toFixed(1)}
                        </span>
                      )}
                      {prod.sales > 0 && (
                        <span style={{ color: "#64748b" }}>· {formatSales(prod.sales)}</span>
                      )}
                    </div>

                    <div className="shop-product-price-box">
                      {prod.originalPrice && prod.originalPrice > prod.price && (
                        <span className="shop-product-old-price">
                          {formatBrl(prod.originalPrice)}
                        </span>
                      )}
                      <span className="shop-product-price">
                        {prod.price > 0 ? formatBrl(prod.price) : "Ver preço"}
                      </span>
                    </div>

                    <a
                      href={prod.affiliateUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shop-product-cta"
                    >
                      <Tag size={13} /> Ver Oferta na Shopee <ExternalLink size={12} />
                    </a>
                  </div>
                </article>
              ))}
            </div>

            {hasNextPage && (
              <div style={{ textAlign: "center", marginTop: "1.5rem" }}>
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={handleLoadMore}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "11px 24px",
                    borderRadius: "999px",
                    border: "1.5px solid #ee4d2d",
                    background: "#fff",
                    color: "#ee4d2d",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    cursor: loadingMore ? "not-allowed" : "pointer",
                  }}
                >
                  {loadingMore ? <Loader2 size={16} className="animate-spin" /> : <Flame size={16} />}
                  {loadingMore ? "Carregando mais produtos..." : "Carregar mais produtos desta loja"}
                </button>
              </div>
            )}
          </>
        )}

        {/* Banner Final levando pra Página Oficial da Loja na Shopee */}
        <section
          style={{
            marginTop: "2rem",
            background: "linear-gradient(135deg, #fff1ec 0%, #fffbeb 100%)",
            border: "1.5px solid rgba(238, 77, 45, 0.25)",
            borderRadius: "20px",
            padding: "1.35rem 1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.15rem", fontWeight: 900, color: "#0f172a", margin: "0 0 4px" }}>
              Quer ver o catálogo completo e resgatar os cupons da loja {shop.shopName}?
            </h2>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "#475569" }}>
              Clique ao lado para abrir a página oficial na Shopee com seu acesso verificado e combinar com cupons de Frete Grátis.
            </p>
          </div>
          <a
            href={goShopHref}
            target="_blank"
            rel="noopener noreferrer"
            className="coupon-cta-btn is-shopee"
            style={{ width: "auto", padding: "11px 22px", textDecoration: "none", whiteSpace: "nowrap" }}
          >
            <Store size={15} /> Abrir Página da Loja na Shopee <ExternalLink size={14} />
          </a>
        </section>

        {/* Outras Lojas Oficiais com Cupom */}
        {relatedShops.length > 0 && (
          <section style={{ marginTop: "2rem" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.9rem" }}>
              <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.15rem", fontWeight: 900, color: "#0f172a", margin: 0 }}>
                Outras Lojas Oficiais com Cupom
              </h2>
              <Link href="/lojas-com-cupom" style={{ fontSize: "0.84rem", fontWeight: 800, color: "#ee4d2d", textDecoration: "none" }}>
                Ver todas →
              </Link>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: "0.8rem" }}>
              {relatedShops.map((rel) => (
                <Link
                  key={rel.shopId}
                  href={`/loja/${encodeURIComponent(rel.shopId)}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "10px 12px",
                    background: "#fff",
                    borderRadius: "14px",
                    border: "1px solid rgba(15, 23, 42, 0.08)",
                    textDecoration: "none",
                    color: "#0f172a",
                  }}
                >
                  {rel.imageUrl ? (
                    <img
                      src={rel.imageUrl}
                      alt={rel.shopName}
                      loading="lazy"
                      style={{ width: "40px", height: "40px", borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                    />
                  ) : (
                    <Store size={22} color="#ee4d2d" />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: "0.86rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {rel.shopName}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                      ★ {rel.ratingStar.toFixed(1)} · {rel.category}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
