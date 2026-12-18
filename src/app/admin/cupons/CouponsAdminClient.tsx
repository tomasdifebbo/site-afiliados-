"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Cloud, ExternalLink, Store } from "lucide-react";
import type { CouponShopItem } from "@/lib/couponShops";
import { CouponShopsAdminTab } from "./components/CouponShopsAdminTab";

interface CouponsAdminClientProps {
  initialShops: CouponShopItem[];
  cloudStorageConfigured: boolean;
}

export default function CouponsAdminClient({
  initialShops,
  cloudStorageConfigured,
}: CouponsAdminClientProps) {
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 5000);
  }, []);

  return (
    <div style={{ padding: "1.5rem", maxWidth: "1260px", margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "1.25rem",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #ee4d2d 0%, #f59e0b 100%)",
                color: "#fff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Store size={20} />
            </span>
            <h1 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.65rem", fontWeight: 900, color: "#0f172a", margin: 0 }}>
              Lojas Oficiais com Cupom (Shopee)
            </h1>
            {cloudStorageConfigured && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "4px 10px",
                  borderRadius: "999px",
                  background: "#ecfdf5",
                  border: "1px solid #a7f3d0",
                  color: "#065f46",
                  fontSize: "0.72rem",
                  fontWeight: 800,
                }}
              >
                <Cloud size={13} /> Publicação Instantânea na Nuvem
              </span>
            )}
          </div>
          <p style={{ color: "#64748b", fontSize: "0.86rem", margin: "6px 0 0" }}>
            Gerencie as lojas oficiais Shopee com link de afiliado por loja, códigos de cupom e vitrine de produtos em <strong>/lojas-com-cupom</strong>.
          </p>
        </div>

        <Link
          href="/lojas-com-cupom"
          target="_blank"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 14px",
            borderRadius: "10px",
            background: "#0f172a",
            color: "#fff",
            fontWeight: 700,
            fontSize: "0.84rem",
            textDecoration: "none",
          }}
        >
          Ver /lojas-com-cupom <ExternalLink size={14} />
        </Link>
      </div>

      {toast && (
        <div
          style={{
            marginBottom: "1rem",
            padding: "10px 14px",
            borderRadius: "12px",
            background: "#0f172a",
            color: "#f8fafc",
            fontSize: "0.85rem",
            fontWeight: 700,
          }}
        >
          {toast}
        </div>
      )}

      <CouponShopsAdminTab initialShops={initialShops} onToast={showToast} />
    </div>
  );
}
