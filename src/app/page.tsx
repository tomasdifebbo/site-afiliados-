import { prisma } from "@/lib/prisma";
import { Flame, ShieldCheck, ArrowLeftRight } from "lucide-react";
import InfiniteProductGrid from "@/components/InfiniteProductGrid";
import { ShopeeHeroBanner, CategoryTopProduct } from "@/components/ShopeeHeroBanner";
import { ShopeeFlashDeals, FlashDealProduct } from "@/components/ShopeeFlashDeals";
import { ShopeeSearchBar } from "@/components/ShopeeSearchBar";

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
  // 1. Buscar categorias com contagem e foto de referência do item mais vendido
  const categories = await prisma.category.findMany({
    orderBy: { products: { _count: "desc" } },
    include: {
      _count: { select: { products: true } },
      products: {
        where: { imageUrl: { not: "" } },
        orderBy: [{ sales: "desc" }, { ratingStar: "desc" }, { createdAt: "desc" }],
        take: 1,
        select: { imageUrl: true },
      },
    },
  });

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

  const [bannerProductsRaw, flashDealsRaw, totalProducts, initialProducts] = await Promise.all([
    Promise.all(bannerProductsPromises),
    flashDealsPromise,
    totalProductsPromise,
    initialProductsPromise,
  ]);

  const topProductsByCategory: CategoryTopProduct[] = bannerProductsRaw.filter(
    (p): p is CategoryTopProduct => p !== null
  );

  const flashDealsProducts: FlashDealProduct[] = shuffleArray(flashDealsRaw)
    .slice(0, 24)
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
          <ShopeeSearchBar />
          <div className="trust-strip">
            <span className="trust-pill">
              <Flame size={13} color="#ff5a1f" /> Ofertas verificadas diariamente
            </span>
            <span className="trust-pill">
              <ArrowLeftRight size={13} color="#2d3277" /> Comparação Shopee × Mercado Livre
            </span>
            <span className="trust-pill">
              <ShieldCheck size={13} color="#16a34a" /> Links oficiais de lojas
            </span>
          </div>
        </div>

        {/* Banner Hero com Produtos Mais Procurados por Categoria (Largura Total) */}
        <ShopeeHeroBanner topProductsByCategory={topProductsByCategory} />

        {/* Seção Ofertas Relâmpago com Timer Regressivo */}
        <ShopeeFlashDeals products={flashDealsProducts} />

        {/* Barra de Categorias Rápidas */}
        <div
          style={{
            backgroundColor: "#fff",
            padding: "1rem 1.15rem",
            borderRadius: "18px",
            marginBottom: "1.25rem",
            border: "1px solid rgba(15, 23, 42, 0.06)",
            boxShadow: "0 4px 20px -6px rgba(15, 23, 42, 0.05)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.85rem",
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-outfit)",
                fontSize: "1rem",
                fontWeight: 800,
                color: "#0f172a",
                letterSpacing: "-0.01em",
              }}
            >
              Navegar por Categorias
            </span>
            <a
              href="/categorias"
              style={{ fontSize: "0.82rem", color: "#ff5a1f", fontWeight: 700, textDecoration: "none" }}
            >
              Ver todas ({categories.length}) →
            </a>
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
            {categories.map((cat) => {
              const thumb = cat.products[0]?.imageUrl;
              return (
                <a key={cat.id} href={`/categoria/${cat.slug}`} className="cat-chip">
                  {thumb ? (
                    <img src={thumb} alt="" loading="lazy" className="cat-chip-thumb" />
                  ) : null}
                  <span>{cat.name}</span>
                  <span style={{ fontSize: "0.7rem", color: "#94a3b8", fontWeight: 600 }}>
                    {cat._count.products}
                  </span>
                </a>
              );
            })}
          </div>
        </div>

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
