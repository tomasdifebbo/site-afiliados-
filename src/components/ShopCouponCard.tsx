"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Scissors, ShieldCheck, ShoppingBag, Star, Store, Ticket } from "lucide-react";
import type { PublicCouponShopItem } from "@/lib/couponShops";

interface ShopCouponCardProps {
  shop: PublicCouponShopItem;
}

function formatPriceBrl(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function ShopCouponCard({ shop }: ShopCouponCardProps) {
  const [copied, setCopied] = useState(false);
  const [logoBroken, setLogoBroken] = useState(false);
  const [productImgBroken, setProductImgBroken] = useState(false);
  const internalShopHref = `/loja/${encodeURIComponent(shop.shopId)}`;
  const goShopHref = `/go-loja/${encodeURIComponent(shop.shopId)}`;

  const copyCodeNow = () => {
    if (!shop.couponCode) return;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shop.couponCode).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 4000);
  };

  return (
    <article className="shop-coupon-card">
      {/* Cabeçalho clicável levando para os produtos da loja no nosso site */}
      <Link
        href={internalShopHref}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          marginBottom: "0.75rem",
          textDecoration: "none",
          color: "inherit",
        }}
      >
        <div className="shop-coupon-logo-wrap">
          {shop.imageUrl && !logoBroken ? (
            <img
              src={shop.imageUrl}
              alt={shop.shopName}
              loading="lazy"
              onError={() => setLogoBroken(true)}
              className="shop-coupon-logo"
            />
          ) : (
            <Store size={24} color="#ee4d2d" />
          )}
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginBottom: "3px" }}>
            {shop.isOfficialMall ? (
              <span className="shop-badge-mall">
                <ShieldCheck size={11} /> Shopee Oficial
              </span>
            ) : shop.isPreferred ? (
              <span className="shop-badge-preferred">Indicada</span>
            ) : (
              <span className="shop-badge-verified">Verificada</span>
            )}

            {shop.ratingStar > 0 && (
              <span className="shop-badge-rating">
                <Star size={11} fill="#f59e0b" color="#f59e0b" /> {shop.ratingStar.toFixed(1)}
              </span>
            )}
          </div>

          <h3 className="shop-coupon-name">{shop.shopName}</h3>
          <span className="shop-coupon-category">{shop.category}</span>
        </div>
      </Link>

      {/* Imagem do Produto Destaque da Loja */}
      {shop.featuredProductImage && !productImgBroken && (
        <Link href={internalShopHref} className="shop-featured-product-box">
          {shop.featuredProductDiscount && shop.featuredProductDiscount > 0 && (
            <span className="shop-featured-discount">
              -{shop.featuredProductDiscount}% OFF
            </span>
          )}
          <img
            src={shop.featuredProductImage}
            alt={shop.featuredProductName || `Produto destaque da loja ${shop.shopName}`}
            loading="lazy"
            onError={() => setProductImgBroken(true)}
            className="shop-featured-product-img"
          />
          {(shop.featuredProductName || shop.featuredProductPrice) && (
            <div className="shop-featured-caption">
              {shop.featuredProductName && (
                <span className="shop-featured-name">{shop.featuredProductName}</span>
              )}
              {shop.featuredProductPrice && shop.featuredProductPrice > 0 && (
                <span className="shop-featured-price">
                  {formatPriceBrl(shop.featuredProductPrice)}
                </span>
              )}
            </div>
          )}
        </Link>
      )}

      {/* Info de Cupons da Loja */}
      <div className="shop-voucher-summary">
        <Ticket size={14} color="#ee4d2d" style={{ flexShrink: 0, marginTop: "2px" }} />
        <span>{shop.voucherSummary}</span>
      </div>

      <div className="coupon-ticket-divider" aria-hidden="true" />

      {/* Rodapé: Código (se houver) + Ver Produtos no Site + Ir direto pra Loja na Shopee */}
      <div className="coupon-ticket-footer">
        {shop.couponCode && (
          <button
            type="button"
            onClick={copyCodeNow}
            className="coupon-code-box"
            title="Clique para copiar o código do cupom desta loja"
          >
            <span className="coupon-code-label">
              <Scissors size={12} /> CÓDIGO
            </span>
            <span className="coupon-code-text">{shop.couponCode}</span>
            <span className="coupon-code-copy-chip">
              {copied ? (
                <>
                  <Check size={12} /> Copiado
                </>
              ) : (
                <>
                  <Copy size={12} /> Copiar
                </>
              )}
            </span>
          </button>
        )}

        <Link
          href={internalShopHref}
          className="coupon-cta-btn is-shopee"
          style={{ textDecoration: "none" }}
        >
          <ShoppingBag size={14} /> Ver Produtos da Loja
        </Link>

        <a
          href={goShopHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={copyCodeNow}
          className="shop-direct-link-btn"
        >
          {shop.couponCode ? "Copiar Cupom e Ir pra Loja Oficial" : "Ir direto para a Loja na Shopee"} <ExternalLink size={13} />
        </a>
      </div>
    </article>
  );
}
