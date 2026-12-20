/**
 * Helpers puros para montar e decodificar URLs de detalhes de produtos (/produto/[slug]),
 * suportando tanto itens salvos no banco Prisma quanto ofertas ao vivo da Shopee Open API.
 */

export function buildLiveProductSlug(name: string, itemId: string): string {
  const safeName = String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");

  const digits = String(itemId || "").replace(/\D+/g, "");

  if (digits.length >= 5) {
    return safeName ? `${safeName}-i${digits}` : `shopee-${digits}`;
  }

  return safeName || "produto";
}

export function extractShopeeItemIdFromSlug(slug: string): string | null {
  const clean = String(slug || "").trim();
  if (!clean) return null;

  const suffixMatch = /-i(\d{5,})$/.exec(clean);
  if (suffixMatch) return suffixMatch[1];

  const prefixMatch = /^shopee-(\d{5,})$/i.exec(clean);
  if (prefixMatch) return prefixMatch[1];

  const numericMatch = /^(\d{6,})$/.exec(clean);
  if (numericMatch) return numericMatch[1];

  return null;
}

export function extractKeywordFromLiveSlug(slug: string): string {
  const stripped = String(slug || "")
    .trim()
    .replace(/-i\d{5,}$/, "")
    .replace(/^shopee-\d{5,}$/i, "")
    .replace(/^shopee-/i, "")
    .replace(/^\d{6,}$/, "");

  const tokens = stripped
    .split(/[^a-zA-Z0-9]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 6);

  while (tokens.length > 1) {
    const last = tokens[tokens.length - 1];
    if (last.length <= 2 && !/^\d+$/.test(last)) {
      tokens.pop();
    } else {
      break;
    }
  }

  return tokens.join(" ");
}

export function buildSearchProductDetailHref(
  product: {
    slug?: string | null;
    itemId?: string | null;
    id?: string | null;
    name: string;
  },
  searchQuery?: string | null
): string {
  const resolvedSlug =
    (typeof product.slug === "string" && product.slug.trim()) ||
    buildLiveProductSlug(product.name, product.itemId || product.id || "");

  const base = `/produto/${encodeURIComponent(resolvedSlug)}`;
  const trimmedQuery = typeof searchQuery === "string" ? searchQuery.trim() : "";

  return trimmedQuery ? `${base}?q=${encodeURIComponent(trimmedQuery)}` : base;
}
