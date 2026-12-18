import { ArrowRight, Sparkles, Store } from "lucide-react";
import { selectTopSearchedCouponShops, type PublicCouponShopItem } from "@/lib/couponShops";
import { ShopCouponCard } from "./ShopCouponCard";

interface HomeCouponsStripProps {
  shops: PublicCouponShopItem[];
}

export function HomeCouponsStrip({ shops }: HomeCouponsStripProps) {
  if (!shops || shops.length === 0) {
    return null;
  }

  const displayed = selectTopSearchedCouponShops(shops, 5);

  return (
    <section
      className="home-coupons-section"
      style={{
        backgroundColor: "#ffffff",
        marginBottom: "1.5rem",
        border: "1px solid rgba(255, 90, 31, 0.14)",
        boxShadow: "0 8px 26px -12px rgba(255, 90, 31, 0.16)",
      }}
      aria-label="Lojas oficiais com cupom na Shopee"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "10px",
          flexWrap: "wrap",
          marginBottom: "1.1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "9px", flexWrap: "wrap" }}>
          <span
            style={{
              width: "30px",
              height: "30px",
              borderRadius: "10px",
              background: "linear-gradient(135deg, #ee4d2d 0%, #f59e0b 100%)",
              color: "#fff",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Store size={16} />
          </span>
          <h2
            style={{
              fontFamily: "var(--font-outfit)",
              fontSize: "1.18rem",
              fontWeight: 900,
              color: "#0f172a",
              margin: 0,
              letterSpacing: "-0.02em",
            }}
          >
            Lojas Oficiais com Cupom
          </h2>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px 10px",
              borderRadius: "999px",
              background: "#fff1ec",
              border: "1px solid rgba(238, 77, 45, 0.22)",
              color: "#ee4d2d",
              fontSize: "0.7rem",
              fontWeight: 800,
            }}
          >
            <Sparkles size={11} /> Top 5 Mais Procuradas
          </span>
        </div>

        <a
          href="/lojas-com-cupom"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontSize: "0.84rem",
            color: "#ff5a1f",
            fontWeight: 800,
            textDecoration: "none",
            whiteSpace: "nowrap",
          }}
        >
          Ver todas as lojas ({shops.length}) <ArrowRight size={15} />
        </a>
      </div>

      <div className="home-coupons-grid">
        {displayed.map((shop) => (
          <ShopCouponCard key={shop.shopId} shop={shop} />
        ))}
      </div>
    </section>
  );
}
