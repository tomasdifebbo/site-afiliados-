import { formatBRLValue } from "./priceFormat";

const MIN_EXACT_MATCH_SCORE = 0.72;

interface PriceCompareProps {
  slug: string;
  origin: string;
  shopeePrice: number;
  mlPrice?: number | null;
  mlTitle?: string | null;
  mlCheckedAt?: string | null;
  mlMatchScore?: number | null;
  mlAffiliateLink?: string | null;
  size?: "card" | "large";
  shopeeDirectUrl?: string;
  mlDirectUrl?: string;
  productName?: string;
}

function isDirectProductLink(url?: string | null): boolean {
  if (!url) return false;
  return url.includes("/p/MLB") || url.includes("produto.mercadolivre.com.br");
}

function hasVerifiedExactMatch(params: {
  mlPrice?: number | null;
  mlDirectUrl?: string | null;
  mlAffiliateLink?: string | null;
  mlMatchScore?: number | null;
}): boolean {
  if (!params.mlPrice || params.mlPrice <= 0) return false;
  if (params.mlAffiliateLink && params.mlAffiliateLink.startsWith("http")) return true;
  return (
    isDirectProductLink(params.mlDirectUrl) &&
    typeof params.mlMatchScore === "number" &&
    params.mlMatchScore >= MIN_EXACT_MATCH_SCORE
  );
}

/**
 * Modo híbrido:
 * - Quando há match EXATO verificado (score >= 0.72 ou link manual) + preço real do ML:
 *   exibe comparação real de preço lado a lado com selo "Mais barato" e economia.
 * - Caso contrário: exibe "Produtos similares" abrindo a busca limpa no Mercado Livre com afiliado.
 */
export default function PriceCompare({
  slug,
  origin,
  shopeePrice,
  mlPrice = null,
  mlTitle = null,
  mlMatchScore = null,
  mlAffiliateLink = null,
  size = "card",
  shopeeDirectUrl,
  mlDirectUrl,
  productName,
}: PriceCompareProps) {
  const shopeeHref = shopeeDirectUrl || `/go/${slug}?origin=${origin}`;

  const mlParams = new URLSearchParams({ origin });
  if (productName) mlParams.set("q", productName);
  const mlHref = `/go-ml/${slug}?${mlParams.toString()}`;

  const isExactVerified = hasVerifiedExactMatch({
    mlPrice,
    mlDirectUrl,
    mlAffiliateLink,
    mlMatchScore,
  });

  const effectiveMlPrice = isExactVerified && mlPrice ? mlPrice : null;
  const shopeeCheaper = effectiveMlPrice !== null ? shopeePrice <= effectiveMlPrice : true;
  const diff = effectiveMlPrice !== null ? Math.abs(shopeePrice - effectiveMlPrice) : 0;
  const pct =
    effectiveMlPrice !== null
      ? Math.round((diff / Math.max(shopeePrice, effectiveMlPrice)) * 100)
      : 0;

  const mlButtonTitle = isExactVerified
    ? mlTitle
      ? `Mesmo produto no Mercado Livre: ${mlTitle}`
      : "Ver mesmo produto no Mercado Livre"
    : "Ver produtos similares no Mercado Livre";

  return (
    <div className={`price-compare ${size === "large" ? "price-compare-lg" : ""}`}>
      <a
        href={shopeeHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`pc-option pc-shopee ${!isExactVerified || shopeeCheaper ? "pc-best" : ""}`}
        title="Ver oferta na Shopee"
      >
        {isExactVerified && shopeeCheaper && <span className="pc-badge">Mais barato</span>}
        <span className="pc-store">Shopee</span>
        <span className="pc-price">R$ {formatBRLValue(shopeePrice)}</span>
      </a>
      <a
        href={mlHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`pc-option pc-ml ${isExactVerified && !shopeeCheaper ? "pc-best" : ""}`}
        title={mlButtonTitle}
      >
        {isExactVerified && !shopeeCheaper && <span className="pc-badge">Mais barato</span>}
        <span className="pc-store">Mercado Livre</span>
        <span className={`pc-price ${isExactVerified ? "" : "pc-price-label"}`}>
          {effectiveMlPrice !== null ? `R$ ${formatBRLValue(effectiveMlPrice)}` : "Produtos similares"}
        </span>
      </a>
      {isExactVerified && effectiveMlPrice !== null && diff >= 0.5 ? (
        <div className="pc-saving">
          Economize R$ {formatBRLValue(diff)} ({pct}%) {shopeeCheaper ? "na Shopee" : "no Mercado Livre"}
        </div>
      ) : (
        <div className="pc-saving pc-saving-neutral">
          {isExactVerified ? "Mesmo produto no Mercado Livre" : "Ver produtos similares no Mercado Livre"}
        </div>
      )}
    </div>
  );
}
