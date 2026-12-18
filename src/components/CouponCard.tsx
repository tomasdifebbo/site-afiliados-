"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Clock, ShieldCheck, Scissors } from "lucide-react";
import type { CouponItem } from "@/lib/coupons";

interface CouponCardProps {
  coupon: CouponItem;
  compact?: boolean;
}

const BR_DAY_MONTH_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "America/Sao_Paulo",
});

function formatExpiryLabel(expiresAt?: string | null): string | null {
  if (!expiresAt) return null;
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return null;
  if (new Date(ts).getUTCFullYear() > 2035) return null;
  return `Até ${BR_DAY_MONTH_FORMATTER.format(new Date(ts))}`;
}

export function CouponCard({ coupon, compact = false }: CouponCardProps) {
  const [copied, setCopied] = useState(false);
  const isML = coupon.store === "mercadolivre";
  const expiryLabel = formatExpiryLabel(coupon.expiresAt);
  const goHref = `/go-cupom/${encodeURIComponent(coupon.id)}`;

  const copyCodeNow = () => {
    if (!coupon.code) return;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(coupon.code).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 4000);
  };

  const handleCopyOnly = (e: React.MouseEvent) => {
    e.stopPropagation();
    copyCodeNow();
  };

  return (
    <article
      className={`coupon-ticket-card ${isML ? "is-ml" : "is-shopee"}${compact ? " is-compact" : ""}`}
    >
      {/* Topo: Loja + Desconto + Validade */}
      <div className="coupon-ticket-top">
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <span className={`coupon-store-pill ${isML ? "is-ml" : "is-shopee"}`}>
            {isML ? "Mercado Livre" : "Shopee"}
          </span>
          {expiryLabel && (
            <span className="coupon-expiry-pill">
              <Clock size={11} /> {expiryLabel}
            </span>
          )}
        </div>

        <span className={`coupon-discount-badge ${isML ? "is-ml" : "is-shopee"}`}>
          {coupon.discountLabel}
        </span>
      </div>

      {/* Corpo: Título + Regras */}
      <div className="coupon-ticket-body">
        <h3 className="coupon-ticket-title">{coupon.title}</h3>
        <div className="coupon-ticket-meta">
          {coupon.minSpend && <span>{coupon.minSpend}</span>}
          {!compact && coupon.rules && <span className="coupon-ticket-rules">{coupon.rules}</span>}
        </div>
      </div>

      {/* Linha pontilhada estilo cupom */}
      <div className="coupon-ticket-divider" aria-hidden="true" />

      {/* Rodapé: Código em destaque + Link /go-cupom/[id] */}
      <div className="coupon-ticket-footer">
        {coupon.code ? (
          <>
            <button
              type="button"
              onClick={handleCopyOnly}
              className="coupon-code-box"
              title="Clique para copiar o código do cupom"
            >
              <span className="coupon-code-label">
                <Scissors size={12} /> CÓDIGO
              </span>
              <span className="coupon-code-text">{coupon.code}</span>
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

            <a
              href={goHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={copyCodeNow}
              className={`coupon-cta-btn ${isML ? "is-ml" : "is-shopee"}${copied ? " is-copied" : ""}`}
              style={{ textDecoration: "none" }}
            >
              {copied ? (
                <>
                  <Check size={15} /> Código {coupon.code} Copiado! Ir pra Loja
                </>
              ) : (
                <>
                  <Copy size={14} /> Copiar Código e Ir pra Loja
                </>
              )}
            </a>
          </>
        ) : (
          <>
            <div className="coupon-official-note">
              <ShieldCheck size={14} color="#16a34a" />
              <span>Resgate direto na página oficial (sem código)</span>
            </div>
            <a
              href={goHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`coupon-cta-btn ${isML ? "is-ml" : "is-shopee"}`}
              style={{ textDecoration: "none" }}
            >
              {isML ? "Resgatar no Mercado Livre" : "Resgatar na Shopee"} <ExternalLink size={14} />
            </a>
          </>
        )}
      </div>
    </article>
  );
}
