"use client";

import { useEffect, useRef, useState } from "react";

interface PriceCompareProps {
  slug: string;
  origin: string;
  shopeePrice: number;
  mlPrice: number;
  size?: "card" | "large";
  shopeeDirectUrl?: string;
  mlDirectUrl?: string;
  productName?: string;
}

const fmt = (n: number) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Fila global em segundo plano (máx 2 verificações simultâneas para não sobrecarregar a API)
const bgQueue: Array<() => Promise<void>> = [];
let activeWorkers = 0;
const MAX_CONCURRENT_BG = 2;
const resolvedClientCache = new Map<
  string,
  { price?: number | null; matchedId?: string | null; url?: string | null; type?: string }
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

/**
 * Dois botões lado a lado (Shopee x Mercado Livre) com selo "Mais barato" no menor preço.
 * Executa verificação em segundo plano no Mercado Livre para identificar o anúncio disponível
 * mais barato, atualizar o preço exibido no card e abrir diretamente a página do produto ao clicar.
 */
export default function PriceCompare({
  slug,
  origin,
  shopeePrice,
  mlPrice,
  size = "card",
  shopeeDirectUrl,
  mlDirectUrl,
  productName,
}: PriceCompareProps) {
  const [currentMlPrice, setCurrentMlPrice] = useState<number>(mlPrice);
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
    setCurrentMlPrice(mlPrice);
  }, [mlPrice]);

  useEffect(() => {
    if (!slug) return;
    const cacheKey = `${slug}::${productName || ""}`;
    const cached = resolvedClientCache.get(cacheKey);
    if (cached) {
      if (cached.price && cached.price > 0) setCurrentMlPrice(cached.price);
      if (cached.matchedId) setMatchedMlbId(cached.matchedId);
      if (cached.url && cached.type === "direct_product") setVerifiedDirectUrl(cached.url);
      return;
    }

    let cancelled = false;
    let triggered = false;

    const triggerResolve = () => {
      if (triggered || cancelled) return;
      triggered = true;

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
          }
        } catch {
          // Mantém valores iniciais em caso de falha de rede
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

  const effectiveMlPrice = currentMlPrice > 0 ? currentMlPrice : mlPrice;
  const shopeeCheaper = shopeePrice <= effectiveMlPrice;
  const diff = Math.abs(shopeePrice - effectiveMlPrice);
  const pct = Math.round((diff / Math.max(shopeePrice, effectiveMlPrice)) * 100);

  const isLarge = size === "large";
  const shopeeHref = shopeeDirectUrl || `/go/${slug}?origin=${origin}`;

  // Passa o matchedMlbId já resolvido em segundo plano para que o clique abra a página do produto instantaneamente
  const mlParams = new URLSearchParams({ origin });
  if (productName) mlParams.set("q", productName);
  if (matchedMlbId) mlParams.set("mlb", matchedMlbId);
  const mlHref = verifiedDirectUrl && origin === "search" ? verifiedDirectUrl : `/go-ml/${slug}?${mlParams.toString()}`;

  return (
    <div ref={containerRef} className={`price-compare ${isLarge ? "price-compare-lg" : ""}`}>
      <div className="price-compare-grid">
        <a
          href={shopeeHref}
          target="_blank"
          rel="nofollow sponsored noopener"
          className={`price-compare-option price-compare-shopee ${shopeeCheaper ? "is-cheaper" : ""}`}
        >
          {shopeeCheaper && <span className="price-compare-badge">MAIS BARATO</span>}
          <span className="price-compare-store">
            <span className="store-dot store-dot-shopee" /> Shopee
          </span>
          <span className="price-compare-value">R$ {fmt(shopeePrice)}</span>
          <span className="price-compare-cta">Comprar na Shopee →</span>
        </a>

        <a
          href={mlHref}
          target="_blank"
          rel="nofollow sponsored noopener"
          className={`price-compare-option price-compare-ml ${!shopeeCheaper ? "is-cheaper" : ""}`}
        >
          {!shopeeCheaper && <span className="price-compare-badge">MAIS BARATO</span>}
          <span className="price-compare-store">
            <span className="store-dot store-dot-ml" /> Mercado Livre
          </span>
          <span className="price-compare-value">R$ {fmt(effectiveMlPrice)}</span>
          <span className="price-compare-cta">Ver no Mercado Livre →</span>
        </a>
      </div>

      {diff >= 1 && pct >= 2 && (
        <div className="price-compare-savings">
          💰 Economize <strong>R$ {fmt(diff)} ({pct}%)</strong> comprando no{" "}
          <strong>{shopeeCheaper ? "Shopee" : "Mercado Livre"}</strong>
        </div>
      )}
    </div>
  );
}
