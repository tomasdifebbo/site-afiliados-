"use client";

import { useState, useEffect } from "react";
import { ShieldCheck, Lock, Star, ArrowRight, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { formatBRLValue } from "./priceFormat";

export interface CategoryTopProduct {
  categoryName: string;
  categorySlug: string;
  productName: string;
  productSlug: string;
  price: number;
  imageUrl: string;
  sales?: number | null;
  ratingStar?: number | null;
  discountRate?: number | null;
}

interface ShopeeHeroBannerProps {
  topProductsByCategory: CategoryTopProduct[];
}

function formatCompactSales(sales: number): string {
  if (sales >= 1000) {
    return `+${(sales / 1000).toFixed(1).replace(".", ",")}k vendidos`;
  }
  return `+${sales} vendidos`;
}

export function ShopeeHeroBanner({ topProductsByCategory }: ShopeeHeroBannerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (!topProductsByCategory || topProductsByCategory.length === 0) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % topProductsByCategory.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [topProductsByCategory]);

  if (!topProductsByCategory || topProductsByCategory.length === 0) return null;

  const current = topProductsByCategory[currentIndex];
  const hasRealDiscount = Boolean(current.discountRate && current.discountRate > 0);
  const oldPrice = hasRealDiscount
    ? current.price / (1 - Math.min(current.discountRate!, 85) / 100)
    : null;

  const prevSlide = () => {
    setCurrentIndex((prev) => (prev === 0 ? topProductsByCategory.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    setCurrentIndex((prev) => (prev + 1) % topProductsByCategory.length);
  };

  return (
    <div style={{ width: "100%", marginBottom: "1.25rem" }}>
      <div className="shopee-hero-container">
        <div className="shopee-hero-inner">
          {/* Produto em Destaque */}
          <div className="shopee-hero-product">
            <div className="shopee-hero-img-box">
              <img
                src={current.imageUrl}
                alt={current.productName}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  borderRadius: "10px",
                }}
              />
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="shopee-hero-badge">
                <Sparkles size={12} />
                <span>{current.categoryName} · Destaque verificado</span>
              </div>

              <h2 className="shopee-hero-title">{current.productName}</h2>

              {/* Provas reais de confiança (avaliação e vendas) */}
              {(current.ratingStar || (current.sales && current.sales > 0)) && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                    marginBottom: "0.55rem",
                    fontSize: "0.78rem",
                    color: "#cbd5e1",
                    fontWeight: 600,
                  }}
                >
                  {current.ratingStar && current.ratingStar > 0 ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#fbbf24", fontWeight: 800 }}>
                      <Star size={13} fill="#fbbf24" color="#fbbf24" />
                      {current.ratingStar.toFixed(1)}
                    </span>
                  ) : null}
                  {current.sales && current.sales > 0 ? (
                    <span>{formatCompactSales(current.sales)}</span>
                  ) : null}
                </div>
              )}

              {/* Preço limpo e legível */}
              <div style={{ display: "flex", alignItems: "baseline", gap: "10px", flexWrap: "wrap" }}>
                {oldPrice && (
                  <span style={{ fontSize: "0.85rem", textDecoration: "line-through", color: "#94a3b8", fontWeight: 600 }}>
                    De R$ {formatBRLValue(oldPrice)}
                  </span>
                )}
                <span
                  style={{
                    fontFamily: "var(--font-outfit)",
                    fontSize: "1.65rem",
                    fontWeight: 900,
                    color: "#ffffff",
                    letterSpacing: "-0.02em",
                  }}
                >
                  R$ {formatBRLValue(current.price)}
                </span>
                {hasRealDiscount && (
                  <span
                    style={{
                      backgroundColor: "rgba(16, 185, 129, 0.2)",
                      color: "#6ee7b7",
                      border: "1px solid rgba(16, 185, 129, 0.4)",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      padding: "2px 8px",
                      borderRadius: "999px",
                    }}
                  >
                    -{current.discountRate}% OFF
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Card de Segurança e Botão de Ação */}
          <div className="shopee-hero-actions">
            <div className="shopee-hero-trust-card">
              <div className="shopee-hero-verified">
                <ShieldCheck size={15} color="#34d399" />
                <span>Loja Oficial Verificada</span>
              </div>
              <div className="shopee-hero-subtrust">
                <Lock size={12} color="#94a3b8" />
                <span>Compra 100% protegida na plataforma</span>
              </div>
            </div>

            <a
              href={`/go/${current.productSlug}?origin=hero_banner`}
              target="_blank"
              rel="noopener noreferrer"
              className="shopee-hero-btn"
            >
              <span>Ver Oferta Segura</span>
              <ArrowRight size={16} />
            </a>
          </div>
        </div>

        {/* Botão Slide Anterior */}
        <button onClick={prevSlide} className="shopee-hero-nav shopee-hero-nav-left" title="Anterior" aria-label="Oferta anterior">
          <ChevronLeft size={18} />
        </button>

        {/* Botão Próximo Slide */}
        <button onClick={nextSlide} className="shopee-hero-nav shopee-hero-nav-right" title="Próximo" aria-label="Próxima oferta">
          <ChevronRight size={18} />
        </button>

        {/* Paginação */}
        <div
          style={{
            position: "absolute",
            bottom: "12px",
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            gap: "6px",
            zIndex: 3,
          }}
        >
          {topProductsByCategory.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setCurrentIndex(idx)}
              style={{
                width: currentIndex === idx ? "24px" : "7px",
                height: "7px",
                borderRadius: "999px",
                backgroundColor: currentIndex === idx ? "#34d399" : "rgba(255,255,255,0.28)",
                border: "none",
                cursor: "pointer",
                padding: 0,
                transition: "all 0.25s ease",
              }}
              title={`Ir para categoria ${topProductsByCategory[idx].categoryName}`}
              aria-label={`Slide ${idx + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
