import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { FolderOpen, ChevronRight, Sparkles } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Categorias de Ofertas | Achadinhos do Dia",
  description:
    "Explore todas as categorias de ofertas com fotos de referência reais dos produtos mais vendidos na Shopee e comparação no Mercado Livre.",
};

export default async function CategoriesPage() {
  const categories = await prisma.category.findMany({
    include: {
      _count: {
        select: { products: true },
      },
      products: {
        where: { imageUrl: { not: "" } },
        orderBy: [{ sales: "desc" }, { ratingStar: "desc" }, { createdAt: "desc" }],
        take: 3,
        select: {
          id: true,
          name: true,
          imageUrl: true,
        },
      },
    },
    orderBy: [{ products: { _count: "desc" } }, { name: "asc" }],
  });

  const totalProducts = categories.reduce((acc, c) => acc + c._count.products, 0);

  return (
    <div
      style={{
        background: "linear-gradient(180deg, #fff7f2 0%, #f6f7fb 260px, #f6f7fb 100%)",
        minHeight: "100vh",
        paddingBottom: "5rem",
      }}
    >
      <div className="container" style={{ paddingTop: "2rem" }}>
        <div style={{ textAlign: "center", marginBottom: "2.25rem" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "5px 14px",
              borderRadius: "999px",
              backgroundColor: "#fff1ec",
              border: "1px solid rgba(255, 90, 31, 0.2)",
              color: "#ee4d2d",
              fontSize: "0.78rem",
              fontWeight: 800,
              marginBottom: "0.85rem",
            }}
          >
            <Sparkles size={14} /> {categories.length} categorias · {totalProducts.toLocaleString("pt-BR")} ofertas
          </div>

          <h1
            style={{
              fontFamily: "var(--font-outfit)",
              fontSize: "clamp(1.85rem, 5vw, 3rem)",
              fontWeight: 900,
              marginBottom: "0.65rem",
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              color: "#0f172a",
            }}
          >
            Explore por <span style={{ color: "#ff5a1f" }}>Categorias</span>
          </h1>
          <p
            style={{
              color: "#475569",
              fontSize: "0.98rem",
              maxWidth: "560px",
              margin: "0 auto",
              lineHeight: 1.55,
            }}
          >
            Encontre os achadinhos mais vendidos organizados visualmente pelos nichos que você mais ama.
          </p>
        </div>

        <div className="categories-grid">
          {categories.map((cat) => {
            const mainPhoto = cat.products[0]?.imageUrl || null;
            const extraPhotos = cat.products.slice(1, 3);

            return (
              <Link key={cat.id} href={`/categoria/${cat.slug}`} className="category-card">
                <div className="category-card-media">
                  {mainPhoto ? (
                    <img
                      src={mainPhoto}
                      alt={`Produtos de ${cat.name}`}
                      loading="lazy"
                      className="category-card-main-img"
                    />
                  ) : (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#ff5a1f",
                      }}
                    >
                      <FolderOpen size={40} />
                    </div>
                  )}

                  <span className="category-card-count-badge">
                    {cat._count.products.toLocaleString("pt-BR")} itens
                  </span>

                  {extraPhotos.length > 0 && (
                    <div className="category-card-thumbs" aria-hidden="true">
                      {extraPhotos.map((prod) => (
                        <img
                          key={prod.id}
                          src={prod.imageUrl}
                          alt=""
                          loading="lazy"
                          className="category-card-mini"
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="category-card-body">
                  <div style={{ minWidth: 0 }}>
                    <h2
                      style={{
                        fontFamily: "var(--font-outfit)",
                        fontSize: "0.98rem",
                        fontWeight: 800,
                        color: "#0f172a",
                        lineHeight: 1.25,
                        margin: "0 0 2px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {cat.name}
                    </h2>
                    <p style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 600, margin: 0 }}>
                      Ver ofertas verificadas
                    </p>
                  </div>
                  <span
                    style={{
                      width: "28px",
                      height: "28px",
                      borderRadius: "50%",
                      backgroundColor: "#f8fafc",
                      border: "1px solid rgba(15, 23, 42, 0.08)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#475569",
                      flexShrink: 0,
                    }}
                  >
                    <ChevronRight size={16} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
