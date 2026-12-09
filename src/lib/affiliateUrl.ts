export const AFFILIATE_ID = process.env.SHOPEE_AFFILIATE_ID || "an_18370270013";

const GENERIC_CATEGORY_LINKS = new Set([
  "https://s.shopee.com.br/1BGX4gLZZ",
  "https://s.shopee.com.br/4AvSPosErb",
  "https://shope.ee/example",
]);

const ALLOWED_AFFILIATE_DOMAINS = [
  "shopee.com.br",
  "s.shopee.com.br",
  "shope.ee",
  "mercadolivre.com.br",
  "mercadolivre.com",
  "meli.la",
  "amazon.com.br",
  "amzn.to",
];

/**
 * Valida se a URL de destino usa HTTPS e pertence a um domínio afiliado permitido,
 * prevenindo vulnerabilidades de Open Redirect e esquemas maliciosos (javascript:, data:).
 */
export function isAllowedAffiliateUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_AFFILIATE_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

export function buildShopeeSearchAffiliateUrl(query: string): string {
  const keyword = encodeURIComponent(query.trim());
  return `https://shopee.com.br/search?keyword=${keyword}&mmp_pid=${AFFILIATE_ID}&utm_source=${AFFILIATE_ID}&utm_medium=affiliates`;
}

export function resolveProductAffiliateUrl(
  productName: string,
  rawLink: string | null | undefined,
  categoryLink: string | null | undefined
): string {
  const link = (rawLink || "").trim();

  const isGenericCategoryLink =
    !link ||
    GENERIC_CATEGORY_LINKS.has(link) ||
    Boolean(categoryLink && link === categoryLink.trim()) ||
    link.includes("-cat.");

  if (isGenericCategoryLink) {
    return buildShopeeSearchAffiliateUrl(productName);
  }

  let candidate = link;

  // If it's a direct shopee.com.br link without affiliate tracking, attach affiliate params
  if (
    candidate.includes("shopee.com.br/") &&
    !candidate.includes("s.shopee.com.br") &&
    !candidate.includes("mmp_pid=")
  ) {
    try {
      const url = new URL(candidate);
      url.searchParams.set("mmp_pid", AFFILIATE_ID);
      url.searchParams.set("utm_source", AFFILIATE_ID);
      url.searchParams.set("utm_medium", "affiliates");
      candidate = url.toString();
    } catch {
      return buildShopeeSearchAffiliateUrl(productName);
    }
  }

  if (!isAllowedAffiliateUrl(candidate)) {
    return buildShopeeSearchAffiliateUrl(productName);
  }

  return candidate;
}
