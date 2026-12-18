import { prisma } from "@/lib/prisma";
import { after, NextRequest, NextResponse } from "next/server";
import {
  buildShopeeSearchAffiliateUrl,
  isAllowedAffiliateUrl,
  resolveProductAffiliateUrl,
} from "@/lib/affiliateUrl";
import { generateShortLink, getProductOfferById, searchProductOffers } from "@/lib/shopee";
import {
  cleanSlugForProductSearch,
  extractShopeeIdsFromSlugOrParams,
} from "@/lib/goRedirectResolver";
import { normalizeUtmBucket, recordUtmEvent, UTM_COOKIE_NAME } from "@/lib/utmTracking";

const LIVE_REDIRECT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const liveRedirectCache = new Map<string, { url: string; expiresAt: number }>();

async function resolveDirectProductUrlFromShopee(params: {
  itemId: string | null;
  shopId: string | null;
  fallbackKeyword: string;
}): Promise<string | null> {
  const cacheKey = params.itemId
    ? `item:${params.itemId}`
    : params.fallbackKeyword
    ? `kw:${params.fallbackKeyword.toLowerCase()}`
    : "";

  if (cacheKey) {
    const cached = liveRedirectCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() && isAllowedAffiliateUrl(cached.url)) {
      return cached.url;
    }
  }

  const saveCache = (url: string) => {
    if (cacheKey && isAllowedAffiliateUrl(url)) {
      liveRedirectCache.set(cacheKey, {
        url,
        expiresAt: Date.now() + LIVE_REDIRECT_CACHE_TTL_MS,
      });
    }
  };

  // 1. Produto EXATO via Shopee Open API (itemId -> link oficial de afiliado direto do anúncio)
  if (params.itemId) {
    try {
      const offer = await getProductOfferById(params.itemId);
      const offerUrl = offer?.offerLink || offer?.productLink;
      if (offerUrl && isAllowedAffiliateUrl(offerUrl)) {
        const resolved = resolveProductAffiliateUrl(offer?.productName || params.fallbackKeyword, offerUrl, null);
        saveCache(resolved);
        return resolved;
      }
    } catch {}

    // 2. Produto EXATO via generateShortLink se temos shopId + itemId
    if (params.shopId) {
      const directProductUrl = `https://shopee.com.br/product/${params.shopId}/${params.itemId}`;
      try {
        const shortUrl = await generateShortLink(directProductUrl);
        if (shortUrl && isAllowedAffiliateUrl(shortUrl)) {
          saveCache(shortUrl);
          return shortUrl;
        }
      } catch {}
      const tracked = resolveProductAffiliateUrl(params.fallbackKeyword, directProductUrl, null);
      saveCache(tracked);
      return tracked;
    }
  }

  // 3. Para slugs antigos sem itemId: busca o produto correspondente na Shopee API
  // e redireciona DIRETO para o anúncio do produto em vez de jogar na página de busca
  if (params.fallbackKeyword && params.fallbackKeyword.length >= 4) {
    try {
      const search = await searchProductOffers({
        keyword: params.fallbackKeyword,
        sortType: 2,
        limit: 3,
      });
      const best = search.nodes?.[0];
      const offerUrl = best?.offerLink || best?.productLink;
      if (offerUrl && isAllowedAffiliateUrl(offerUrl)) {
        const resolved = resolveProductAffiliateUrl(best.productName, offerUrl, null);
        saveCache(resolved);
        return resolved;
      }
    } catch {}
  }

  return null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const { itemId: urlItemId, shopId: urlShopId } = extractShopeeIdsFromSlugOrParams(
    slug,
    request.nextUrl.searchParams
  );

  // 1. Procura o produto no banco (por slug exato, decodificado, itemId extraído ou id)
  let product = await prisma.product.findUnique({
    where: { slug },
    include: { category: true },
  });

  if (!product) {
    try {
      const decodedSlug = decodeURIComponent(slug);
      const orClauses: Array<Record<string, string>> = [
        { slug: decodedSlug },
        { itemId: slug },
        { id: slug },
      ];
      if (urlItemId) {
        orClauses.push({ itemId: urlItemId });
      }
      product = await prisma.product.findFirst({
        where: { OR: orClauses },
        include: { category: true },
      });
    } catch {}
  }

  // 2. Se o produto ainda não estiver no SQLite de produção (ex.: Short gerado no PC local),
  // resolve DIRETO para a página exata do produto na Shopee (nunca para a busca genérica!)
  if (!product) {
    const cleanKeyword = cleanSlugForProductSearch(slug);
    const directUrl = await resolveDirectProductUrlFromShopee({
      itemId: urlItemId,
      shopId: urlShopId,
      fallbackKeyword: cleanKeyword,
    });
    if (directUrl) {
      return NextResponse.redirect(directUrl);
    }
    return NextResponse.redirect(buildShopeeSearchAffiliateUrl(cleanKeyword || slug));
  }

  // 3. Produto encontrado no banco — garante link direto do anúncio (e corrige se estava salvo como /search)
  let targetUrl = resolveProductAffiliateUrl(
    product.name,
    product.affiliateLink,
    product.category?.affiliateLink
  );

  if (targetUrl.includes("shopee.com.br/search")) {
    const directFromApi = await resolveDirectProductUrlFromShopee({
      itemId: product.itemId || urlItemId,
      shopId: product.shopId || urlShopId,
      fallbackKeyword: product.name,
    });
    if (directFromApi) {
      targetUrl = directFromApi;
    }
  }

  // 4. Registra clique e persiste URL corrigida via after()
  const rawUtm =
    request.nextUrl.searchParams.get("utm_source") ||
    request.cookies.get(UTM_COOKIE_NAME)?.value ||
    null;
  const utmBucket = normalizeUtmBucket(rawUtm, request.headers.get("referer"));
  const origin =
    rawUtm ? utmBucket : request.nextUrl.searchParams.get("origin") || "direct";
  const userAgent = request.headers.get("user-agent") || "";
  const isMobile = /mobile/i.test(userAgent) ? "mobile" : "desktop";
  const productId = product.id;
  const productName = product.name;
  const shouldUpdateLink = targetUrl !== product.affiliateLink && !targetUrl.includes("shopee.com.br/search");

  after(async () => {
    try {
      await prisma.click.create({
        data: {
          productId,
          origin,
          device: isMobile,
        },
      });
    } catch (err) {
      console.error("Tracking Error:", err);
    }

    try {
      await recordUtmEvent({
        source: utmBucket,
        type: "product_click",
        label: productName,
      });
    } catch {
      // telemetria não-bloqueante
    }

    if (shouldUpdateLink) {
      try {
        await prisma.product.update({
          where: { id: productId },
          data: { affiliateLink: targetUrl },
        });
      } catch (err) {
        console.error("Affiliate link update error:", err);
      }
    }
  });

  return NextResponse.redirect(targetUrl);
}
