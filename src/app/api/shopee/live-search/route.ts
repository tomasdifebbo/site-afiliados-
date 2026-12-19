import { NextRequest, NextResponse } from "next/server";
import { searchProductOffers, ShopeeApiError, type ShopeeProductOffer } from "@/lib/shopee";
import { prisma } from "@/lib/prisma";
import { buildMercadoLivreAffiliateUrl } from "@/lib/mercadolivre";
import { classifySearchProduct, deduplicateSearchResults } from "@/lib/searchRelevance";
import {
  filterProductsForSearchQuery,
  getExpandedSearchQueriesForTerm,
  inferCategoryFromQuery,
  normalizeCategoryText,
} from "@/lib/categoryRelevance";

export const dynamic = "force-dynamic";

/**
 * 🔍 BUSCA PÚBLICA DIRETO DA SHOPEE COM FALLBACK INTELIGENTE NO BANCO LOCAL
 * 1. Tenta buscar em tempo real na Open API da Shopee
 * 2. Se a API da Shopee estiver instável ou sem credenciais na Vercel (System Error 10000):
 *    Busca instantaneamente entre os 12.760 produtos do catálogo local!
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";
  const sort = parseInt(searchParams.get("sort") || "2", 10); // 2 = mais vendidos
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(36, Math.max(1, parseInt(searchParams.get("limit") || "18", 10)));
  const skip = (page - 1) * limit;

  if (!q) {
    return NextResponse.json({
      success: true,
      products: [],
      total: 0,
      pageInfo: { page: 1, limit, hasNextPage: false },
    });
  }

  const mapShopeeNode = (node: ShopeeProductOffer) => {
    const priceNum = parseFloat(node.priceMin || node.price) || 0;
    const discount =
      node.priceDiscountRate && node.priceDiscountRate > 0
        ? Math.min(99, Math.round(node.priceDiscountRate))
        : null;
    const originalPriceNum =
      discount && discount < 99 && priceNum > 0
        ? +(priceNum / (1 - discount / 100)).toFixed(2)
        : null;

    // Preço e link do Mercado Livre para comparador instantâneo (palavras completas, sem cortar sílabas)
    const cleanWords = (node.productName || "")
      .replace(/\bprego\b/gi, "unha")
      .replace(/[/\\|()[\]{}+]+/g, " ")
      .replace(
        /\b(envio imediato|pronta entrega|original|promoção|promocao|oferta|alta precisão|alta precisao|frete gratis|frete grátis)\b/gi,
        " "
      )
      .replace(/[^\w\sáéíóúâêîôûãõç]/gi, " ")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .filter((w: string) => w.length >= 2 || /^\d+$/.test(w))
      .slice(0, 7);

    const mlSlug = cleanWords
      .join(" ")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9 ]/g, " ")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/^-+|-+$/g, "");

    const rawMlLink = `https://lista.mercadolivre.com.br/${mlSlug}`;
    const mlLink = buildMercadoLivreAffiliateUrl(rawMlLink);
    const salesNum = node.sales || 0;
    const ratingNum = parseFloat(node.ratingStar) || 4.8;
    const relevance = classifySearchProduct(node.productName, q, priceNum, salesNum, ratingNum);

    return {
      id: String(node.itemId),
      itemId: String(node.itemId),
      shopId: String(node.shopId),
      name: node.productName,
      price: priceNum,
      originalPrice: originalPriceNum,
      discountRate: discount,
      imageUrl: node.imageUrl,
      affiliateLink: node.offerLink || node.productLink,
      mlPrice: null,
      mlLink,
      sales: salesNum,
      ratingStar: ratingNum,
      shopName: node.shopName || "Shopee Oficial",
      isLiveShopee: true,
      productGroup: relevance.group,
      relevanceScore: relevance.relevanceScore,
      isCrossPlatformMismatch: relevance.isCrossPlatformMismatch,
    };
  };

  const inferredCategory = inferCategoryFromQuery(q);
  const expandedQueries = inferredCategory
    ? getExpandedSearchQueriesForTerm(q, inferredCategory).slice(0, 3)
    : [q];

  // Tentativa 1: Busca ao vivo na Open API da Shopee (com tolerância a falha por query)
  try {
    const minTarget = Math.min(limit, 12);
    let primaryMapped: ReturnType<typeof mapShopeeNode>[] = [];
    let primaryNoMismatch: ReturnType<typeof mapShopeeNode>[] = [];
    let collectedFiltered: ReturnType<typeof mapShopeeNode>[] = [];
    let hasNextPage = false;
    let resolvedPage = page;
    let anySucceeded = false;
    let lastApiError: unknown = null;

    for (let i = 0; i < expandedQueries.length; i++) {
      const kw = expandedQueries[i];
      try {
        const res = await searchProductOffers({
          keyword: kw,
          sortType: sort,
          page,
          limit: i === 0 ? Math.min(48, Math.max(limit, 30)) : Math.min(36, Math.max(limit, 24)),
        });
        anySucceeded = true;
        if (res.pageInfo?.page) resolvedPage = res.pageInfo.page;
        if (res.pageInfo?.hasNextPage) hasNextPage = true;

        const mapped = (res.nodes || []).map(mapShopeeNode);
        const noMismatch = mapped.filter((p) => !p.isCrossPlatformMismatch);
        if (primaryMapped.length === 0 && mapped.length > 0) {
          primaryMapped = mapped;
          primaryNoMismatch = noMismatch;
        }

        const filtered = filterProductsForSearchQuery(q, noMismatch);
        collectedFiltered = filterProductsForSearchQuery(q, [...collectedFiltered, ...filtered]);

        if (!inferredCategory || collectedFiltered.length >= (i === 0 ? minTarget : limit)) {
          break;
        }
      } catch (err) {
        lastApiError = err;
        console.warn(`[LiveSearch] Query "${kw}" falhou na Shopee API:`, (err as any)?.message);
      }
    }

    if (!anySucceeded) {
      throw lastApiError instanceof Error ? lastApiError : new Error("Shopee API indisponível.");
    }

    const basePool =
      collectedFiltered.length > 0
        ? collectedFiltered
        : primaryNoMismatch.length >= 4
        ? primaryNoMismatch
        : primaryMapped;

    const sortedProducts = deduplicateSearchResults(
      [...basePool].sort((a, b) => b.relevanceScore - a.relevanceScore)
    ).slice(0, limit);

    return NextResponse.json({
      success: true,
      keyword: q,
      products: sortedProducts,
      total: sortedProducts.length,
      pageInfo: {
        page: resolvedPage,
        limit,
        hasNextPage,
      },
      source: "shopee_api",
    });
  } catch (error: any) {
    console.warn("[LiveSearch] Shopee API falhou, acionando busca inteligente no banco local:", error.message);

    // Tentativa 2 (Fallback Instantâneo): Busca no banco local SQLite
    try {
      const words = q.split(/\s+/).filter((w) => w.length > 1);
      const strictWhere = {
        AND: words.map((w) => ({
          name: { contains: w },
        })),
      };

      let [localTotal, localProducts] = await Promise.all([
        prisma.product.count({ where: strictWhere }),
        prisma.product.findMany({
          where: strictWhere,
          orderBy: [{ sales: "desc" }, { createdAt: "desc" }],
          skip,
          take: limit,
        }),
      ]);

      // Se o AND rígido zerou (ex.: busca composta 3+ palavras ou sem acento), amplia com OR das queries expandidas
      if (localProducts.length === 0) {
        const tokenSet = new Set<string>();
        for (const phrase of [q, ...expandedQueries]) {
          for (const rawWord of phrase.split(/\s+/)) {
            if (rawWord.length >= 3) tokenSet.add(rawWord);
          }
          for (const normWord of normalizeCategoryText(phrase).split(" ")) {
            if (normWord.length >= 3) tokenSet.add(normWord);
          }
        }
        const orTokens = Array.from(tokenSet).slice(0, 12);
        if (orTokens.length > 0) {
          const relaxedWhere = {
            OR: orTokens.map((w) => ({ name: { contains: w } })),
          };
          [localTotal, localProducts] = await Promise.all([
            prisma.product.count({ where: relaxedWhere }),
            prisma.product.findMany({
              where: relaxedWhere,
              orderBy: [{ sales: "desc" }, { createdAt: "desc" }],
              skip,
              take: Math.max(limit * 2, 36),
            }),
          ]);
        }
      }

      const rawFormattedLocal = deduplicateSearchResults(
        localProducts
          .map((p) => {
            const priceNum = p.price || 0;
            const salesNum = p.sales || 120;
            const ratingNum = p.ratingStar || 4.8;
            const relevance = classifySearchProduct(p.name, q, priceNum, salesNum, ratingNum);
            return {
              id: p.id,
              itemId: p.itemId || p.id,
              shopId: p.shopId || "",
              name: p.name,
              slug: p.slug,
              price: priceNum,
              originalPrice:
                p.price && p.discountRate ? +(p.price / (1 - p.discountRate / 100)).toFixed(2) : null,
              discountRate: p.discountRate || null,
              imageUrl: p.imageUrl,
              affiliateLink: `/go/${p.slug}?origin=search`,
              mlPrice: p.mlPrice,
              mlLink: p.mlLink,
              mlCheckedAt: p.mlCheckedAt ? p.mlCheckedAt.toISOString() : null,
              sales: salesNum,
              ratingStar: ratingNum,
              shopName: "Shopee Oficial",
              isLiveShopee: false,
              productGroup: relevance.group,
              relevanceScore: relevance.relevanceScore,
              isCrossPlatformMismatch: relevance.isCrossPlatformMismatch,
            };
          })
          .filter((p) => !p.isCrossPlatformMismatch)
          .sort((a, b) => b.relevanceScore - a.relevanceScore)
      );

      const queryFilteredLocal = filterProductsForSearchQuery(q, rawFormattedLocal);
      const formattedLocal = queryFilteredLocal.length > 0 ? queryFilteredLocal : rawFormattedLocal;

      return NextResponse.json({
        success: true,
        keyword: q,
        products: formattedLocal,
        total: localTotal,
        pageInfo: {
          page,
          limit,
          hasNextPage: skip + localProducts.length < localTotal,
        },
        source: "local_database",
      });
    } catch (dbErr: any) {
      console.error("[LiveSearch] Erro ao buscar no banco local:", dbErr);
      return NextResponse.json({
        success: false,
        error: "Nenhum resultado encontrado para essa busca.",
      }, { status: 404 });
    }
  }
}
