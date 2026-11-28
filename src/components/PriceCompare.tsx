"use client";

import { useEffect, useRef, useState } from "react";
import { formatBRLValue } from "./priceFormat";

interface PriceCompareProps {
  slug: string;
  origin: string;
  shopeePrice: number;
  mlPrice?: number | null;
  mlCheckedAt?: string | null;
  size?: "card" | "large";
  shopeeDirectUrl?: string;
  mlDirectUrl?: string;
  productName?: string;
}

// Fila global em segundo plano (máx 2 verificações simultâneas para não sobrecarregar a API)
const bgQueue: Array<() => Promise<void>> = [];
let activeWorkers = 0;
const MAX_CONCURRENT_BG = 2;
const resolvedClientCache = new Map<
  string,
  { price?: number | null; matchedId?: string | null; url?: string | null; type?: string; checkedAt?: string | null }
>();

function enqueueBgTask(task: () => Promise<void>) {
  bgQueue.push(task);
  pumpQueue();
}

function pumpQueue() {
  while (activeWorkers < MAX_CONCURRENT_BG && bgQueue.length > 0) {
    const next = bgQueue.shift();
    if (!next) break;
    activeWorkers++;
    next().finally(() => {
      activeWorkers--;
      pumpQueue();
    });
  }
}

function formatCheckedAt(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${dd}/${mm} ${hh}:${min}`;
}

/** Dois botões lado a lado (Shopee x Mercado Livre) com selo "Mais barato" quando ambos têm preço real. */
export default function PriceCompare({
  slug,
  origin,
  shopeePrice,
  mlPrice = null,
  mlCheckedAt = null,
  size = "card",
  shopeeDirectUrl,
  mlDirectUrl,
  productName,
}: PriceCompareProps) {
  const [currentMlPrice, setCurrentMlPrice] = useState<number | null>(
    mlPrice && mlPrice > 0 ? mlPrice : null
  );
  const [checkedAt, setCheckedAt] = useState<string | null>(mlCheckedAt);
  const [resolving, setResolving] = useState<boolean>(false);
  const [matchedMlbId, setMatchedMlbId] = useState<string | null>(() => {
    const m = (mlDirectUrl || "").match(/MLB\d{6,12}/);
    return m ? m[0] : null;
  });
  const [verifiedDirectUrl, setVerifiedDirectUrl] = useState<string | null>(() => {
    if (mlDirectUrl && (mlDirectUrl.includes("/p/MLB") || mlDirectUrl.includes("produto.mercadolivre.com.br"))) {
      return mlDirectUrl;
    }
    return null;
  });
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCurrentMlPrice(mlPrice && mlPrice > 0 ? mlPrice : null);
  }, [mlPrice]);

  useEffect(() => {
    if (mlCheckedAt) setCheckedAt(mlCheckedAt);
  }, [mlCheckedAt]);

  useEffect(() => {
    if (!slug) return;
    const cacheKey = `${slug}::${productName || ""}`;
    const cached = resolvedClientCache.get(cacheKey);
    if (cached) {
      if (cached.price && cached.price > 0) setCurrentMlPrice(cached.price);
      if (cached.matchedId) setMatchedMlbId(cached.matchedId);
      if (cached.url && cached.type === "direct_product") setVerifiedDirectUrl(cached.url);
      if (cached.checkedAt) setCheckedAt(cached.checkedAt);
      return;
    }

    let cancelled = false;
    let triggered = false;

    const triggerResolve = () => {
      if (triggered || cancelled) return;
      triggered = true;
      setResolving(true);

      enqueueBgTask(async () => {
        if (cancelled) return;
        try {
          const params = new URLSearchParams({
            slug,
            price: String(shopeePrice || 0),
          });
          if (productName) params.set("q", productName);

          const res = await fetch(`/api/mercadolivre/resolve?${params.toString()}`);
          if (!res.ok) return;
          const data = await res.json();
          if (!data?.success) return;

          resolvedClientCache.set(cacheKey, {
            price: data.price,
            matchedId: data.matchedId,
            url: data.url,
            type: data.type,
            checkedAt: data.checkedAt || new Date().toISOString(),
          });

          if (!cancelled) {
            if (typeof data.price === "number" && data.price > 0) {
              setCurrentMlPrice(data.price);
            }
            if (data.matchedId) {
              setMatchedMlbId(data.matchedId);
            }
            if (data.url && data.type === "direct_product") {
              setVerifiedDirectUrl(data.url);
            }
            setCheckedAt(data.checkedAt || new Date().toISOString());
          }
        } catch {
          // Mantém valores iniciais em caso de falha de rede
        } finally {
          if (!cancelled) setResolving(false);
        }
      });
    };

    const el = containerRef.current;
    if (typeof IntersectionObserver !== "undefined" && el) {
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            obs.disconnect();
            triggerResolve();
          }
        },
        { rootMargin: "300px" }
      );
      obs.observe(el);
      return () => {
        cancelled = true;
        obs.disconnect();
      };
    } else {
      triggerResolve();
      return () => {
        cancelled = true;
      };
    }
  }, [slug, productName, shopeePrice]);

  const effectiveMlPrice = currentMlPrice && currentMlPrice > 0 ? currentMlPrice : null;
  const hasComparableMlPrice = effectiveMlPrice !== null;
  const shopeeCheaper = hasComparableMlPrice ? shopeePrice <= effectiveMlPrice : false;
  const diff = hasComparableMlPrice ? Math.abs(shopeePrice - effectiveMlPrice) : 0;
  const pct = hasComparableMlPrice
    ? Math.round((diff / Math.max(shopeePrice, effectiveMlPrice)) * 100)
    : 0;

  const shopeeHref = shopeeDirectUrl || `/go/${slug}?origin=${origin}`;

  const mlParams = new URLSearchParams({ origin });
  if (productName) mlParams.set("q", productName);
  if (matchedMlbId) mlParams.set("mlb", matchedMlbId);
  const mlHref =
    verifiedDirectUrl && origin === "search" ? verifiedDirectUrl : `/go-ml/${slug}?${mlParams.toString()}`;

  const checkedLabel = formatCheckedAt(checkedAt);

  return (
    <div ref={containerRef} className={`price-compare ${size === "large" ? "price-compare-lg" : ""}`}>
      <a
        href={shopeeHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`pc-option pc-shopee ${!hasComparableMlPrice || shopeeCheaper ? "pc-best" : ""}`}
        title="Ver oferta na Shopee"
      >
        {hasComparableMlPrice && shopeeCheaper && <span className="pc-badge">Mais barato</span>}
        <span className="pc-store">Shopee</span>
        <span className="pc-price">R$ {formatBRLValue(shopeePrice)}</span>
      </a>
      <a
        href={mlHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`pc-option pc-ml ${hasComparableMlPrice && !shopeeCheaper ? "pc-best" : ""}`}
        title="Ver oferta no Mercado Livre"
      >
        {hasComparableMlPrice && !shopeeCheaper && <span className="pc-badge">Mais barato</span>}
        <span className="pc-store">Mercado Livre</span>
        <span className="pc-price">
          {hasComparableMlPrice
            ? `R$ ${formatBRLValue(effectiveMlPrice)}`
            : resolving
              ? "Buscando..."
              : "Ver preço"}
        </span>
      </a>
      {hasComparableMlPrice && diff >= 0.5 ? (
        <div className="pc-saving">
          Economize R$ {formatBRLValue(diff)} ({pct}%) {shopeeCheaper ? "na Shopee" : "no Mercado Livre"}
          {checkedLabel ? <span className="pc-checked"> · Verif. {checkedLabel}</span> : null}
        </div>
      ) : (
        <div className="pc-saving pc-saving-neutral">
          {matchedMlbId
            ? `Anúncio verificado no ML${checkedLabel ? ` (${checkedLabel})` : ""}`
            : "Clique no ML para conferir o preço atual"}
        </div>
      )}
    </div>
  );
}
