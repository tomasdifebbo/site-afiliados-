import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildMercadoLivreAffiliateUrl,
  isStrictSameProduct,
  MIN_EXACT_MATCH_SCORE,
  verifyMercadoLivreProductInStock,
} from "@/lib/mercadolivre";
import { resolveMercadoLivreWithAI } from "@/lib/mercadolivreAI";

const DB_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function isDirectMlProductUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.includes("/p/MLB") || url.includes("produto.mercadolivre.com.br");
}

function hasVerifiedScore(product: {
  mlAffiliateLink?: string | null;
  mlMatchScore?: number | null;
} | null): boolean {
  if (!product) return false;
  if (product.mlAffiliateLink && product.mlAffiliateLink.startsWith("http")) return true;
  return typeof product.mlMatchScore === "number" && product.mlMatchScore >= MIN_EXACT_MATCH_SCORE;
}

/**
 * GET /api/mercadolivre/resolve?slug=...&q=...&price=...
 * 1. Reaproveita cache do banco (24h) apenas quando há match EXATO verificado (score >= 0.72) + preço real.
 * 2. Busca no Mercado Livre exclusivamente o MESMO produto exato em estoque com preço real da API.
 * 3. Nunca inventa preço estimado nem persiste item similar como match exato.
 */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim() || "";
  const queryName = request.nextUrl.searchParams.get("q")?.trim() || "";
  const rawPrice = Number(request.nextUrl.searchParams.get("price") || 0);

  const productSelect = {
    id: true,
    name: true,
    price: true,
    imageUrl: true,
    mlItemId: true,
    mlTitle: true,
    mlPrice: true,
    mlLink: true,
    mlAffiliateLink: true,
    mlMatchScore: true,
    mlCheckedAt: true,
  };

  let product = slug
    ? await prisma.product
        .findUnique({
          where: { slug },
          select: productSelect,
        })
        .catch(() => null)
    : null;

  if (!product && slug) {
    try {
      const decodedSlug = decodeURIComponent(slug);
      product = await prisma.product.findFirst({
        where: {
          OR: [{ slug: decodedSlug }, { itemId: slug }, { id: slug }],
        },
        select: productSelect,
      });
    } catch {}
  }

  let decodedSlugFallback = slug;
  try {
    decodedSlugFallback = decodeURIComponent(slug);
  } catch {}
  const searchName =
    product?.name || queryName || decodedSlugFallback.replace(/[-_]+/g, " ").trim();
  const shopeePrice = product?.price || (rawPrice > 0 ? rawPrice : undefined);

  if (!searchName) {
    return NextResponse.json({ success: false, error: "Produto não informado" }, { status: 400 });
  }

  const existingUrl = product?.mlAffiliateLink || product?.mlLink;
  const existingHasDirectUrl = isDirectMlProductUrl(existingUrl);
  const existingHasPrice = Boolean(product?.mlPrice && product.mlPrice > 0);
  const existingIsFresh = Boolean(
    product?.mlCheckedAt && Date.now() - product.mlCheckedAt.getTime() < DB_CACHE_TTL_MS
  );
  const existingVerified = hasVerifiedScore(product);

  // Fast-path DB cache (24h): somente quando o match exato já está verificado com preço real
  if (existingUrl && existingHasDirectUrl && existingHasPrice && existingIsFresh && existingVerified) {
    const mlbMatch = existingUrl.match(/MLB\d{6,12}/);

    return NextResponse.json({
      success: true,
      type: "direct_product",
      matchType: "exact",
      priceSource: "api",
      matchScore: product?.mlMatchScore ?? MIN_EXACT_MATCH_SCORE,
      url: buildMercadoLivreAffiliateUrl(existingUrl, product?.mlAffiliateLink),
      matchedId: product?.mlItemId || mlbMatch?.[0] || null,
      matchedTitle: product?.mlTitle || searchName,
      price: product?.mlPrice ?? null,
      checkedAt: product?.mlCheckedAt?.toISOString() || new Date().toISOString(),
    });
  }

  // Revalidação de match exato salvo há mais de 24h: exige estoque + mesmo produto estrito
  if (existingUrl && existingUrl.includes("/p/MLB") && existingHasPrice && existingVerified) {
    const [inStock, exactProd] = await Promise.all([
      verifyMercadoLivreProductInStock(existingUrl),
      Promise.resolve(Boolean(product?.mlTitle && isStrictSameProduct(searchName, product.mlTitle))),
    ]);

    if (inStock && exactProd) {
      const mlbMatch = existingUrl.match(/MLB\d{6,12}/);
      const checkedAt = new Date();

      if (product) {
        await prisma.product
          .update({
            where: { id: product.id },
            data: { mlCheckedAt: checkedAt },
          })
          .catch(() => {});
      }

      return NextResponse.json({
        success: true,
        type: "direct_product",
        matchType: "exact",
        priceSource: "api",
        matchScore: product?.mlMatchScore ?? MIN_EXACT_MATCH_SCORE,
        url: buildMercadoLivreAffiliateUrl(existingUrl, product?.mlAffiliateLink),
        matchedId: product?.mlItemId || mlbMatch?.[0] || null,
        matchedTitle: product?.mlTitle || searchName,
        price: product?.mlPrice ?? null,
        checkedAt: checkedAt.toISOString(),
      });
    }
  }

  // Resolve exclusivamente para MESMO produto exato com preço real da API (com auditoria visual quando disponível)
  const aiResult = await resolveMercadoLivreWithAI(searchName, shopeePrice, product?.imageUrl);
  const checkedAt = new Date();
  const isVerifiedExact =
    aiResult.type === "direct_product" &&
    aiResult.matchType === "exact" &&
    typeof aiResult.matchedPrice === "number" &&
    aiResult.matchedPrice > 0 &&
    (aiResult.matchScore ?? 0) >= MIN_EXACT_MATCH_SCORE;

  if (product && isVerifiedExact && aiResult.url) {
    await prisma.product
      .update({
        where: { id: product.id },
        data: {
          mlLink: aiResult.url,
          mlItemId: aiResult.matchedId || null,
          mlTitle: aiResult.matchedTitle || null,
          mlPrice: aiResult.matchedPrice,
          mlMatchScore: aiResult.matchScore ?? MIN_EXACT_MATCH_SCORE,
          mlCheckedAt: checkedAt,
        },
      })
      .catch(() => {});

    return NextResponse.json({
      success: true,
      type: "direct_product",
      matchType: "exact",
      priceSource: "api",
      matchScore: aiResult.matchScore ?? MIN_EXACT_MATCH_SCORE,
      url: buildMercadoLivreAffiliateUrl(aiResult.url, product.mlAffiliateLink),
      matchedId: aiResult.matchedId || null,
      matchedTitle: aiResult.matchedTitle || null,
      price: aiResult.matchedPrice,
      checkedAt: checkedAt.toISOString(),
    });
  }

  return NextResponse.json({
    success: true,
    type: "clean_search",
    matchType: "search",
    priceSource: null,
    matchScore: null,
    url: buildMercadoLivreAffiliateUrl(aiResult.url, null),
    matchedId: null,
    matchedTitle: null,
    price: null,
    checkedAt: checkedAt.toISOString(),
  });
}
