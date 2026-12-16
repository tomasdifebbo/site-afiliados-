import { NextRequest, NextResponse } from "next/server";
import { searchProductOffers, ShopeeApiError, type ShopeeProductOffer } from "@/lib/shopee";
import { prisma } from "@/lib/prisma";
import { buildMercadoLivreAffiliateUrl } from "@/lib/mercadolivre";
import { classifySearchProduct, deduplicateSearchResults } from "@/lib/searchRelevance";
import {
  filterProductsForSearchQuery,
  getExpandedSearchQueriesForTerm,
  inferCategoryFromQuery,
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
    const priceNum = parseFloat(node.price) || 0;
    const originalPriceNum = node.priceMax ? parseFloat(node.priceMax) : null;
    const discount =
      node.priceDiscountRate ||
      (originalPriceNum && originalPriceNum > priceNum
        ? Math.round((1 - priceNum / originalPriceNum) * 100)
        : null);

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

  // Tentativa 1: Busca ao vivo na Open API da Shopee
  try {
    const inferredCategory = inferCategoryFromQuery(q);
    const expandedQueries = inferredCategory
      ? getExpandedSearchQueriesForTerm(q, inferredCategory).slice(0, 3)
      : [q];

    const result = await searchProductOffers({
      keyword: expandedQueries[0],
      sortType: sort,
      page,
      limit: Math.min(48, Math.max(limit, 30)),
    });

    const primaryMapped = (result.nodes || []).map(mapShopeeNode);
    const primaryNoMismatch = primaryMapped.filter((p) => !p.isCrossPlatformMismatch);
    let collectedFiltered = filterProductsForSearchQuery(q, primaryNoMismatch);
    let hasNextPage = Boolean(result.pageInfo?.hasNextPage);

    // Se a query mapeia para uma categoria (ex.: "ferramentas") e o filtro reduziu para poucos itens,
    // complementa automaticamente com os termos expandidos (ex.: "furadeira parafusadeira", "esmerilhadeira")
    const minTarget = Math.min(limit, 12);
    if (inferredCategory && collectedFiltered.length < minTarget && expandedQueries.length > 1) {
      for (const extraKw of expandedQueries.slice(1)) {
        try {
          const extraRes = await searchProductOffers({
            keyword: extraKw,
            sortType: sort,
            page,
            limit: Math.min(36, Math.max(limit, 24)),
          });
          if (extraRes.pageInfo?.hasNextPage) hasNextPage = true;
          const extraMapped = (extraRes.nodes || [])
            .map(mapShopeeNode)
            .filter((p) => !p.isCrossPlatformMismatch);
          const extraFiltered = filterProductsForSearchQuery(q, extraMapped);
          collectedFiltered = filterProductsForSearchQuery(q, [...collectedFiltered, ...extraFiltered]);
          if (collectedFiltered.length >= limit) break;
        } catch {
          // Mantém resultados já coletados se a query complementar falhar
        }
      }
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
        page: result.pageInfo?.page ?? page,
        limit,
        hasNextPage,
      },
      source: "shopee_api",
    });
  } catch (error: any) {
    console.warn("[LiveSearch] Shopee API falhou, acionando busca inteligente no banco local:", error.message);

    // Tentativa 2 (Fallback Instantâneo): Busca no banco local SQLite
    try {
      const words = q.split(/\s+/).filter(w => w.length > 1);
      const whereCondition = {
        AND: words.map(w => ({
          name: { contains: w }
        }))
      };

      const [localTotal, localProducts] = await Promise.all([
        prisma.product.count({ where: whereCondition }),
        prisma.product.findMany({
          where: whereCondition,
          orderBy: [{ sales: "desc" }, { createdAt: "desc" }],
          skip,
          take: limit,
        }),
      ]);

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
