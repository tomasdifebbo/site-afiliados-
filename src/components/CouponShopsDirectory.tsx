"use client";

import { useMemo, useState } from "react";
import { Search, Store, ShieldCheck, Sparkles } from "lucide-react";
import type { PublicCouponShopItem } from "@/lib/couponShops";
import { ShopCouponCard } from "./ShopCouponCard";

interface CouponShopsDirectoryProps {
  initialShops: PublicCouponShopItem[];
}

export function CouponShopsDirectory({ initialShops }: CouponShopsDirectoryProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [onlyMall, setOnlyMall] = useState(false);
  const [onlyCoded, setOnlyCoded] = useState(false);
  const [query, setQuery] = useState("");

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of initialShops) {
      map.set(s.category, (map.get(s.category) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [initialShops]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialShops.filter((s) => {
      if (onlyMall && !s.isOfficialMall) return false;
      if (onlyCoded && !s.couponCode) return false;
      if (selectedCategory !== "all" && s.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        s.shopName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.voucherSummary.toLowerCase().includes(q) ||
        (s.couponCode || "").toLowerCase().includes(q)
      );
    });
  }, [initialShops, selectedCategory, onlyMall, onlyCoded, query]);

  const codedCount = useMemo(
    () => initialShops.filter((s) => Boolean(s.couponCode)).length,
    [initialShops]
  );

  return (
    <div style={{ background: "linear-gradient(180deg, #fff7f2 0%, #f6f7fb 260px, #f6f7fb 100%)", minHeight: "100vh", paddingBottom: "4rem" }}>
      <div className="container" style={{ paddingTop: "1.5rem" }}>
        {/* Hero */}
        <section
          style={{
            background: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #3b1d14 100%)",
            color: "#fff",
            borderRadius: "22px",
            padding: "1.75rem 1.5rem",
            marginBottom: "1.5rem",
            boxShadow: "0 18px 36px -16px rgba(15, 23, 42, 0.35)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "0.6rem", flexWrap: "wrap" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "4px 11px",
                borderRadius: "999px",
                background: "rgba(255, 90, 31, 0.2)",
                border: "1px solid rgba(255, 90, 31, 0.45)",
                color: "#fed7aa",
                fontSize: "0.72rem",
                fontWeight: 800,
                textTransform: "uppercase",
              }}
            >
              <Sparkles size={12} /> Lojas Oficiais Shopee Mall &amp; Indicadas
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "0.74rem", color: "#6ee7b7", fontWeight: 700 }}>
              <ShieldCheck size={14} /> Avaliação mínima 4.7★
            </span>
          </div>

          <h1
            style={{
              fontFamily: "var(--font-outfit)",
              fontSize: "clamp(1.45rem, 3vw, 2.15rem)",
              fontWeight: 900,
              margin: "0 0 0.5rem",
              letterSpacing: "-0.025em",
              lineHeight: 1.15,
            }}
          >
            Lojas com Cupom de Desconto na Shopee Hoje
          </h1>
          <p style={{ color: "#cbd5e1", fontSize: "0.92rem", maxWidth: "740px", margin: 0, lineHeight: 1.55 }}>
            Escolha sua marca oficial favorita, clique em <strong>Ver Cupons na Loja Oficial</strong> e resgate os cupons exclusivos da loja e de seguidor (combináveis com Frete Grátis da Shopee!).
          </p>
        </section>

        {/* Filtros + Busca */}
        <div
          style={{
            background: "#fff",
            borderRadius: "16px",
            padding: "0.95rem 1.1rem",
            marginBottom: "1.25rem",
            border: "1px solid rgba(15, 23, 42, 0.06)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: "7px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                style={{
                  padding: "6px 12px",
                  borderRadius: "999px",
                  border: selectedCategory === "all" ? "1px solid #ee4d2d" : "1px solid #e2e8f0",
                  background: selectedCategory === "all" ? "#fff1ec" : "#f8fafc",
                  color: selectedCategory === "all" ? "#ee4d2d" : "#475569",
                  fontWeight: 800,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                }}
              >
                Todas ({initialShops.length})
              </button>
              {categories.map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "999px",
                    border: selectedCategory === cat ? "1px solid #ee4d2d" : "1px solid #e2e8f0",
                    background: selectedCategory === cat ? "#fff1ec" : "#f8fafc",
                    color: selectedCategory === cat ? "#ee4d2d" : "#475569",
                    fontWeight: 700,
                    fontSize: "0.78rem",
                    cursor: "pointer",
                  }}
                >
                  {cat} ({count})
                </button>
              ))}
            </div>

            <div style={{ position: "relative", flex: "1 1 210px", maxWidth: "280px" }}>
              <Search size={15} style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar marca ou loja..."
                style={{
                  width: "100%",
                  padding: "8px 12px 8px 34px",
                  borderRadius: "12px",
                  border: "1px solid #cbd5e1",
                  fontSize: "0.84rem",
                  background: "#f8fafc",
                }}
              />
            </div>
          </div>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", fontSize: "0.78rem", fontWeight: 700, color: "#334155" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
              <input type="checkbox" checked={onlyMall} onChange={(e) => setOnlyMall(e.target.checked)} />
              Só Shopee Oficial (Mall)
            </label>
            {codedCount > 0 && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                <input type="checkbox" checked={onlyCoded} onChange={(e) => setOnlyCoded(e.target.checked)} />
                Só com código de cupom ({codedCount})
              </label>
            )}
          </div>
        </div>

        {/* Grade de Lojas */}
        {filtered.length === 0 ? (
          <div
            style={{
              background: "#fff",
              borderRadius: "20px",
              padding: "3rem 1.5rem",
              textAlign: "center",
              border: "1px solid rgba(15, 23, 42, 0.06)",
            }}
          >
            <Store size={40} color="#cbd5e1" style={{ margin: "0 auto 10px" }} />
            <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.12rem", fontWeight: 800, color: "#0f172a", margin: "0 0 6px" }}>
              Nenhuma loja encontrada para esse filtro
            </h2>
            <p style={{ color: "#64748b", fontSize: "0.86rem", margin: 0 }}>
              Limpe a busca para ver todas as lojas oficiais com cupom ativo.
            </p>
          </div>
        ) : (
          <div className="coupons-directory-grid">
            {filtered.map((shop) => (
              <ShopCouponCard key={shop.shopId} shop={shop} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
