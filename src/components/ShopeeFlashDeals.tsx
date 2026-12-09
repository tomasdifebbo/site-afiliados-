"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { ChevronRight, ChevronLeft, ShieldCheck, Zap, Video, Clock } from "lucide-react";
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

function formatSalesShort(sales: number): string {
  if (sales >= 1000) return `${(sales / 1000).toFixed(1).replace(".", ",")}k vendidos`;
  return `${sales} vendidos`;
}

export function ShopeeFlashDeals({ products }: ShopeeFlashDealsProps) {
  const [slotIndex, setSlotIndex] = useState(() => Math.floor(new Date().getHours() / 2));
  const [timeLeft, setTimeLeft] = useState<{ hours: string; minutes: string; seconds: string }>({
    hours: "01",
    minutes: "59",
    seconds: "59",
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const displayedProducts = useMemo(() => {
    if (!products || products.length <= 6) return products;
    const offset = (slotIndex * 6) % products.length;
    return [...products.slice(offset), ...products.slice(0, offset)];
  }, [products, slotIndex]);

  useEffect(() => {
    const updateTimer = () => {
      const now = new Date();
      const currentSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      const slotSeconds = 2 * 3600;
      const remainingSeconds = slotSeconds - (currentSeconds % slotSeconds);

      const currentSlot = Math.floor(now.getHours() / 2);
      setSlotIndex((prev) => (prev !== currentSlot ? currentSlot : prev));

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
          href="/categorias"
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

      {/* Carrossel Deslizável de Produtos */}
      <div style={{ position: "relative", padding: "1rem 0.65rem 1.15rem" }}>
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

        {canScrollRight && (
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
          {displayedProducts.map((item) => {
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
      </div>
    </section>
  );
}
