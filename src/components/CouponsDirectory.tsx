"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Ticket, ShieldCheck, Sparkles, Store } from "lucide-react";
import type { CouponItem } from "@/lib/coupons";
import { CouponCard } from "./CouponCard";

interface CouponsDirectoryProps {
  initialCoupons: CouponItem[];
  shopsCount?: number;
}

type FilterTab = "all" | "shopee" | "mercadolivre" | "coded" | "official";

export function CouponsDirectory({ initialCoupons, shopsCount = 0 }: CouponsDirectoryProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(
    () => ({
      all: initialCoupons.length,
      shopee: initialCoupons.filter((c) => c.store === "shopee").length,
      mercadolivre: initialCoupons.filter((c) => c.store === "mercadolivre").length,
      coded: initialCoupons.filter((c) => Boolean(c.code)).length,
      official: initialCoupons.filter((c) => !c.code).length,
    }),
    [initialCoupons]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialCoupons.filter((c) => {
      if (activeTab === "shopee" && c.store !== "shopee") return false;
      if (activeTab === "mercadolivre" && c.store !== "mercadolivre") return false;
      if (activeTab === "coded" && !c.code) return false;
      if (activeTab === "official" && c.code) return false;
      if (!q) return true;
      return (
        (c.code || "").toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.discountLabel.toLowerCase().includes(q) ||
        (c.category || "").toLowerCase().includes(q) ||
        (c.rules || "").toLowerCase().includes(q)
      );
    });
  }, [initialCoupons, activeTab, query]);

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: "all", label: "Todos", count: counts.all },
    { id: "shopee", label: "🟠 Shopee", count: counts.shopee },
    { id: "mercadolivre", label: "🟡 Mercado Livre", count: counts.mercadolivre },
    { id: "coded", label: "🎟️ Com Código", count: counts.coded },
    { id: "official", label: "⚡ Links & Frete Grátis", count: counts.official },
  ];

  return (
    <div style={{ background: "linear-gradient(180deg, #fff7f2 0%, #f6f7fb 260px, #f6f7fb 100%)", minHeight: "100vh", paddingBottom: "4rem" }}>
      <div className="container" style={{ paddingTop: "1.5rem" }}>
        {/* Switcher entre /cupons e /lojas-com-cupom */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "1rem" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "9px 15px",
              borderRadius: "999px",
              background: "linear-gradient(135deg, #ee4d2d 0%, #ff7337 100%)",
              color: "#ffffff",
              fontWeight: 800,
              fontSize: "0.84rem",
              boxShadow: "0 6px 16px -6px rgba(238, 77, 45, 0.55)",
            }}
          >
            <Ticket size={15} /> Cupons de Desconto ({initialCoupons.length})
          </span>
          <Link
            href="/lojas-com-cupom"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "9px 15px",
              borderRadius: "999px",
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              color: "#334155",
              fontWeight: 800,
              fontSize: "0.84rem",
              textDecoration: "none",
            }}
          >
            <Store size={15} /> Lojas com Cupom{shopsCount > 0 ? ` (${shopsCount})` : ""}
          </Link>
        </div>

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
                letterSpacing: "0.04em",
              }}
            >
              <Sparkles size={12} /> Atualizados diariamente
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                fontSize: "0.74rem",
                color: "#6ee7b7",
                fontWeight: 700,
              }}
            >
              <ShieldCheck size={14} /> Links oficiais Shopee &amp; Mercado Livre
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
            Cupons de Desconto Shopee e Mercado Livre Hoje
          </h1>
          <p style={{ color: "#cbd5e1", fontSize: "0.92rem", maxWidth: "700px", margin: 0, lineHeight: 1.55 }}>
            Clique em <strong>Copiar e Ir pra Loja</strong> para copiar o código automaticamente e abrir a loja oficial. Cupons relâmpago podem esgotar rápido — aproveite enquanto estiverem ativos!
          </p>
        </section>

        {/* Barra de Filtros + Busca */}
        <div
          style={{
            background: "#fff",
            borderRadius: "16px",
            padding: "0.95rem 1.1rem",
            marginBottom: "1.25rem",
            border: "1px solid rgba(15, 23, 42, 0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", gap: "7px", flexWrap: "wrap" }}>
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    padding: "7px 13px",
                    borderRadius: "999px",
                    border: active ? "1px solid #ff5a1f" : "1px solid #e2e8f0",
                    background: active ? "#fff1ec" : "#f8fafc",
                    color: active ? "#ee4d2d" : "#475569",
                    fontWeight: 800,
                    fontSize: "0.8rem",
                    cursor: "pointer",
                  }}
                >
                  {tab.label} <span style={{ opacity: 0.7 }}>({tab.count})</span>
                </button>
              );
            })}
          </div>

          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: "300px" }}>
            <Search
              size={15}
              style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar cupom, loja ou categoria..."
              style={{
                width: "100%",
                padding: "8px 12px 8px 34px",
                borderRadius: "12px",
                border: "1px solid #cbd5e1",
                fontSize: "0.85rem",
                background: "#f8fafc",
              }}
            />
          </div>
        </div>

        {/* Grade de Cupons */}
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
            <Ticket size={40} color="#cbd5e1" style={{ margin: "0 auto 10px" }} />
            <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.15rem", fontWeight: 800, color: "#0f172a", margin: "0 0 6px" }}>
              Nenhum cupom encontrado para esse filtro
            </h2>
            <p style={{ color: "#64748b", fontSize: "0.88rem", margin: 0 }}>
              Tente limpar a busca ou voltar mais tarde — atualizamos novos cupons relâmpago todos os dias!
            </p>
          </div>
        ) : (
          <div className="coupons-directory-grid">
            {filtered.map((coupon) => (
              <CouponCard key={coupon.id} coupon={coupon} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
