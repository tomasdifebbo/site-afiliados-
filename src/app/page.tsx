import { prisma } from "@/lib/prisma";
import { Flame, TrendingUp } from "lucide-react";
import InfiniteProductGrid from "@/components/InfiniteProductGrid";
import { ShopeeHeroBanner, CategoryTopProduct } from "@/components/ShopeeHeroBanner";
import { ShopeeFlashDeals, FlashDealProduct } from "@/components/ShopeeFlashDeals";
import { ShopeeSearchBar } from "@/components/ShopeeSearchBar";
import { HomeCouponsStrip } from "@/components/HomeCouponsStrip";
import { HomeTrendingSearchesShowcase } from "@/components/HomeTrendingSearchesShowcase";
import { getWeeklyTrendingShopeeCategories } from "@/lib/trendingCategories";
import { getDailyTrendingSearches } from "@/lib/trendingSearches";
import { listPublicCouponShops } from "@/lib/couponShopStorage";

export const dynamic = "force-dynamic";

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default async function Home() {
  // 1. Buscar categorias com contagem, foto de referência e vendas dos itens de topo
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [categories, weeklyClicksRaw] = await Promise.all([
    prisma.category.findMany({
      orderBy: { products: { _count: "desc" } },
      include: {
        _count: { select: { products: true } },
        products: {
          where: { imageUrl: { not: "" } },
          orderBy: [{ sales: "desc" }, { ratingStar: "desc" }, { createdAt: "desc" }],
          take: 3,
          select: { imageUrl: true, sales: true },
        },
      },
    }),
    prisma.click
      .findMany({
        where: { timestamp: { gte: sevenDaysAgo } },
        select: { product: { select: { categoryId: true } } },
        take: 2000,
      })
      .catch(() => [] as Array<{ product: { categoryId: string } }>),
  ]);

  const weeklyClicksByCat = new Map<string, number>();
  for (const row of weeklyClicksRaw) {
    const cid = row.product?.categoryId;
    if (cid) weeklyClicksByCat.set(cid, (weeklyClicksByCat.get(cid) || 0) + 1);
  }

  const trendingCategoriesPromise = getWeeklyTrendingShopeeCategories(
    categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      productCount: cat._count.products,
      thumbUrl: cat.products[0]?.imageUrl || null,
      topSalesSum: cat.products.reduce((sum, p) => sum + (p.sales ?? 0), 0),
      weeklyClicks: weeklyClicksByCat.get(cat.id) || 0,
    })),
    12
  );

  // 2. Buscar o produto mais procurado/vendido de cada categoria principal para o Hero Banner
  const mainCategories = categories.filter((c) => c._count.products > 0).slice(0, 8);
  const bannerProductsPromises = mainCategories.map(async (cat) => {
    const topProd = await prisma.product.findFirst({
      where: { categoryId: cat.id, price: { gt: 0 } },
      orderBy: [{ sales: "desc" }, { ratingStar: "desc" }, { createdAt: "desc" }],
      select: {
        name: true,
        slug: true,
        price: true,
        imageUrl: true,
        sales: true,
        ratingStar: true,
        discountRate: true,
      },
    });

    if (!topProd || !topProd.price) return null;

    return {
      categoryName: cat.name,
      categorySlug: cat.slug,
      productName: topProd.name,
      productSlug: topProd.slug,
      price: topProd.price,
      imageUrl: topProd.imageUrl,
      sales: topProd.sales,
      ratingStar: topProd.ratingStar,
      discountRate: topProd.discountRate,
    } as CategoryTopProduct;
  });

  // 3. Buscar produtos para as Ofertas Relâmpago (produtos com maior desconto e vendas)
  const flashDealsPromise = prisma.product.findMany({
    where: {
      price: { gt: 0 },
      imageUrl: { not: "" },
    },
    orderBy: [
      { discountRate: "desc" },
      { sales: "desc" },
      { createdAt: "desc" },
    ],
    take: 96,
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      imageUrl: true,
      videoUrl: true,
      discountRate: true,
      sales: true,
    },
  });

  // 4. Catálogo Geral Inicial (12 itens)
  const totalProductsPromise = prisma.product.count();
  const initialProductsPromise = prisma.product.findMany({
    take: 12,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      imageUrl: true,
      videoUrl: true,
      discountRate: true,
      sales: true,
      ratingStar: true,
      mlTitle: true,
      mlPrice: true,
      mlLink: true,
      mlAffiliateLink: true,
      mlMatchScore: true,
      mlCheckedAt: true,
      category: {
        select: { name: true, slug: true },
      },
    },
  });

  const couponShopsPromise = listPublicCouponShops().catch(() => []);
  const trendingSearchesPromise = getDailyTrendingSearches(12).catch(() => ({
    terms: [],
    updatedDate: new Date().toISOString().slice(0, 10),
    source: "curated",
  }));

  const [
    bannerProductsRaw,
    flashDealsRaw,
    totalProducts,
    initialProducts,
    trendingCatsResult,
    couponShops,
    trendingSearches,
  ] = await Promise.all([
    Promise.all(bannerProductsPromises),
    flashDealsPromise,
    totalProductsPromise,
    initialProductsPromise,
    trendingCategoriesPromise,
    couponShopsPromise,
    trendingSearchesPromise,
  ]);

  const topProductsByCategory: CategoryTopProduct[] = bannerProductsRaw.filter(
    (p): p is CategoryTopProduct => p !== null
  );

  const flashDealsProducts: FlashDealProduct[] = shuffleArray(flashDealsRaw)
    .slice(0, 36)
    .map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      price: p.price ?? 0,
      imageUrl: p.imageUrl,
      videoUrl: p.videoUrl,
      discountRate: p.discountRate,
      sales: p.sales,
    }));

  return (
    <div
      style={{
        background: "linear-gradient(180deg, #fff7f2 0%, #f6f7fb 280px, #f6f7fb 100%)",
        minHeight: "100vh",
        paddingBottom: "4rem",
      }}
    >
      {/* Container Principal */}
      <div className="container" style={{ paddingTop: "1.5rem" }}>
        {/* Barra de Busca em Destaque + Faixa de Confiança */}
        <div style={{ marginBottom: "1.5rem" }}>
          <ShopeeSearchBar trendingTerms={trendingSearches.terms.slice(0, 7).map((t) => t.term)} />
          <div className="trust-strip" role="list" aria-label="Diferenciais do Achadinhos do Dia">
            <span className="trust-pill" role="listitem">
              Ofertas verificadas diariamente
            </span>
            <span className="trust-pill" role="listitem">
              Comparação Shopee × Mercado Livre
            </span>
            <span className="trust-pill" role="listitem">
              Links oficiais de lojas
            </span>
          </div>
        </div>

        {/* Banner Hero com Produtos Mais Procurados por Categoria (Largura Total) */}
        <ShopeeHeroBanner topProductsByCategory={topProductsByCategory} />

        {/* Seção Ofertas Relâmpago com Timer Regressivo */}
        <ShopeeFlashDeals products={flashDealsProducts} />

        {/* Faixa de Lojas Oficiais com Cupom na Shopee */}
        <HomeCouponsStrip shops={couponShops} />

        {/* Grade de Categorias Mais Buscadas na Shopee da Semana (6 colunas) */}
        <div
          style={{
            backgroundColor: "#fff",
            padding: "1.25rem 1.35rem",
            borderRadius: "20px",
            marginBottom: "1.5rem",
            border: "1px solid rgba(15, 23, 42, 0.06)",
            boxShadow: "0 4px 20px -6px rgba(15, 23, 42, 0.05)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
              marginBottom: "1.1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "9px",
                  background: "linear-gradient(135deg, #ff5a1f 0%, #f59e0b 100%)",
                  color: "#fff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <TrendingUp size={15} />
              </span>
              <span
                style={{
                  fontFamily: "var(--font-outfit)",
                  fontSize: "1.1rem",
                  fontWeight: 800,
                  color: "#0f172a",
                  letterSpacing: "-0.01em",
                }}
              >
                Mais buscadas na Shopee na semana
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "3px 9px",
                  borderRadius: "999px",
                  backgroundColor: "#fff1ec",
                  border: "1px solid rgba(255, 90, 31, 0.22)",
                  color: "#ee4d2d",
                  fontSize: "0.7rem",
                  fontWeight: 800,
                }}
              >
                <Flame size={12} /> Em alta
              </span>
            </div>
            <a
              href="/categorias"
              style={{ fontSize: "0.84rem", color: "#ff5a1f", fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}
            >
              Ver todas ({categories.length}) →
            </a>
          </div>

          <div className="trending-cats-grid">
            {trendingCatsResult.items.map((cat) => (
              <a key={cat.id} href={`/categoria/${cat.slug}`} className="trending-cat-card">
                {cat.rank <= 3 && (
                  <span className="trending-cat-rank">#{cat.rank}</span>
                )}
                <div className="trending-cat-thumb-wrap">
                  {cat.thumbUrl ? (
                    <img src={cat.thumbUrl} alt={cat.name} loading="lazy" className="trending-cat-thumb" />
                  ) : (
                    <Flame size={24} color="#ff5a1f" />
                  )}
                </div>
                <span className="trending-cat-name">{cat.name}</span>
                <span className="trending-cat-count">
                  {cat.productCount.toLocaleString("pt-BR")} ofertas
                </span>
              </a>
            ))}
          </div>
        </div>

        {/* Vitrine Interativa: Buscas em Alta Hoje na Shopee */}
        <HomeTrendingSearchesShowcase
          terms={trendingSearches.terms.slice(0, 6)}
          updatedDate={trendingSearches.updatedDate}
        />

        {/* Vitrine Geral com Rolagem Infinita e Filtros Inteligentes */}
        <div className="vitrine-wrapper">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              marginBottom: "1.25rem",
              paddingBottom: "0.9rem",
              borderBottom: "1px solid rgba(15, 23, 42, 0.08)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  width: "10px",
                  height: "24px",
                  borderRadius: "999px",
                  background: "linear-gradient(180deg, #ff5a1f 0%, #f59e0b 100%)",
                  display: "inline-block",
                }}
              />
              <h2
                style={{
                  fontFamily: "var(--font-outfit)",
                  color: "#0f172a",
                  fontWeight: 900,
                  fontSize: "1.3rem",
                  letterSpacing: "-0.02em",
                  margin: 0,
                }}
              >
                Descobertas do Dia
              </h2>
              <span
                style={{
                  backgroundColor: "#fff1ec",
                  color: "#ee4d2d",
                  border: "1px solid rgba(238, 77, 45, 0.2)",
                  fontSize: "0.68rem",
                  fontWeight: 800,
                  padding: "3px 9px",
                  borderRadius: "999px",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
              >
                Curadoria
              </span>
            </div>
            <span
              style={{
                fontSize: "0.8rem",
                color: "#475569",
                fontWeight: 700,
                background: "#f1f5f9",
                padding: "5px 12px",
                borderRadius: "999px",
              }}
            >
              {totalProducts.toLocaleString("pt-BR")} achadinhos disponíveis
            </span>
          </div>

          <InfiniteProductGrid
            initialProducts={initialProducts.map((p) => ({
              ...p,
              mlCheckedAt: p.mlCheckedAt ? p.mlCheckedAt.toISOString() : null,
            }))}
            initialTotal={totalProducts}
            limit={12}
          />
        </div>
      </div>
    </div>
  );
}
