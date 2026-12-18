import { DEFAULT_SITE_URL } from "./youtubeVideoConfig";

const NUMERIC_ID_RE = /^\d{5,20}$/;

/**
 * Extrai itemId e shopId numéricos do final do slug (ex.: "...-i49368850144")
 * ou dos parâmetros de query (?i=...&s=... / ?itemId=...&shopId=...).
 */
export function extractShopeeIdsFromSlugOrParams(
  slug: string,
  searchParams: URLSearchParams
): { itemId: string | null; shopId: string | null } {
  const cleanSlug = (slug || "").trim();

  const paramItem = (searchParams.get("i") || searchParams.get("itemId") || "").trim();
  const paramShop = (searchParams.get("s") || searchParams.get("shopId") || "").trim();

  let itemId: string | null = NUMERIC_ID_RE.test(paramItem) ? paramItem : null;
  let shopId: string | null = NUMERIC_ID_RE.test(paramShop) ? paramShop : null;

  if (!itemId) {
    const slugItemMatch = cleanSlug.match(/-i(\d{6,20})$/i);
    if (slugItemMatch) {
      itemId = slugItemMatch[1];
    } else if (NUMERIC_ID_RE.test(cleanSlug)) {
      itemId = cleanSlug;
    }
  }

  return { itemId, shopId };
}

/**
 * Limpa um slug para busca de produto (remove sufixo aleatório de 4 letras, -i<itemId> e prefixos genéricos).
 */
export function cleanSlugForProductSearch(slug: string): string {
  let cleaned = (slug || "").trim();
  // Remove sufixo -i<itemId>
  cleaned = cleaned.replace(/-i\d{6,20}$/i, "");
  // Remove sufixo timestamp/aleatório curto de 4 caracteres no fim (ex.: -tzoo, -npoy, -8owd)
  cleaned = cleaned.replace(/-[a-z0-9]{4}$/i, "");
  cleaned = cleaned.replace(/[-_]+/g, " ").trim();
  cleaned = cleaned.replace(/^(kit \d+x?|kit|par de|jogo de|mini|super)\s+/i, "").trim();
  return cleaned;
}

/**
 * Constrói uma URL mascarada /go/<slug> que SEMPRE consegue localizar o produto exato
 * mesmo em produção na Vercel antes de sincronizar o banco SQLite local.
 */
export function buildDirectMaskedProductUrl(params: {
  siteUrl?: string;
  slug: string;
  itemId?: string | number | null;
  shopId?: string | number | null;
}): string {
  const base = (params.siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const slug = params.slug.trim();
  const cleanItem = params.itemId ? String(params.itemId).trim() : "";
  const cleanShop = params.shopId ? String(params.shopId).trim() : "";

  const urlBase = `${base}/go/${slug}`;

  // Se o próprio slug já embute -i<itemId>, mantém URL super limpa
  if (cleanItem && NUMERIC_ID_RE.test(cleanItem) && slug.endsWith(`-i${cleanItem}`)) {
    return urlBase;
  }

  if (cleanItem && NUMERIC_ID_RE.test(cleanItem)) {
    const qs = new URLSearchParams({ i: cleanItem });
    if (cleanShop && NUMERIC_ID_RE.test(cleanShop)) {
      qs.set("s", cleanShop);
    }
    return `${urlBase}?${qs.toString()}`;
  }

  return urlBase;
}
