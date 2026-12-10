import { NextRequest, NextResponse } from "next/server";
import { generateShortLink } from "@/lib/shopee";
import { isAllowedAffiliateUrl, resolveProductAffiliateUrl } from "@/lib/affiliateUrl";

const NUMERIC_ID_RE = /^\d{1,20}$/;
const SHORT_LINK_TTL_MS = 12 * 60 * 60 * 1000;
const shortLinkCache = new Map<string, { url: string; expiresAt: number }>();

/**
 * Redirecionamento seguro de afiliado para itens de Oferta Relâmpago ao vivo da Shopee.
 * Aceita apenas shopId e itemId numéricos (proteção contra Open Redirect / SSRF),
 * gera link curto oficial (s.shopee.com.br) sob demanda com cache de 12h,
 * e cai com segurança nos parâmetros mmp_pid/utm_source caso a API de encurtamento falhe.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shopId: string; itemId: string }> }
) {
  const { shopId, itemId } = await params;
  const cleanShopId = (shopId || "").trim();
  const cleanItemId = (itemId || "").trim();
  const queryName = request.nextUrl.searchParams.get("q")?.trim() || "oferta relampago";

  if (!NUMERIC_ID_RE.test(cleanShopId) || !NUMERIC_ID_RE.test(cleanItemId)) {
    return NextResponse.redirect(new URL("/ofertas-relampago", request.url));
  }

  const productUrl = `https://shopee.com.br/product/${cleanShopId}/${cleanItemId}`;
  const cacheKey = `${cleanShopId}_${cleanItemId}`;
  const cached = shortLinkCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && isAllowedAffiliateUrl(cached.url)) {
    return NextResponse.redirect(cached.url);
  }

  try {
    const shortUrl = await generateShortLink(productUrl);
    if (shortUrl && isAllowedAffiliateUrl(shortUrl)) {
      shortLinkCache.set(cacheKey, { url: shortUrl, expiresAt: Date.now() + SHORT_LINK_TTL_MS });
      return NextResponse.redirect(shortUrl);
    }
  } catch {
    // Fallback para URL de produto com parâmetros oficiais de afiliado
  }

  const fallbackUrl = resolveProductAffiliateUrl(queryName, productUrl, null);
  return NextResponse.redirect(fallbackUrl);
}
