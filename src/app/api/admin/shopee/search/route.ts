import { NextRequest, NextResponse } from "next/server";
import { searchProductOffers, ShopeeApiError, type ShopeeProductOffer } from "@/lib/shopee";
import { prisma } from "@/lib/prisma";
import {
  deduplicateProductsByTitle,
  filterProductsForCategory,
  filterProductsForSearchQuery,
  getExpandedSearchQueriesForTerm,
  inferCategoryFromQuery,
} from "@/lib/categoryRelevance";

interface CategoryConfig {
  keywords: string[];
  dbSlugs: string[];
}

const CATEGORY_SEARCH_CONFIG: Record<string, CategoryConfig> = {
  top_geral: { keywords: [""], dbSlugs: [] },
  natal: {
    keywords: ["pisca pisca natal", "arvore de natal", "decoracao natal"],
    dbSlugs: ["casa---eletro"],
  },
  tecnologia: {
    keywords: ["celular", "caixa de som", "carregador"],
    dbSlugs: ["celulares---gadgets", "games---consoles"],
  },
  fone_smart: {
    keywords: ["smartwatch", "fone bluetooth"],
    dbSlugs: ["relogios", "audio", "celulares---gadgets"],
  },
  casa: {
    keywords: ["organizador", "luminaria", "decoracao"],
    dbSlugs: ["casa---eletro", "eletrodomesticos"],
  },
  cozinha: {
    keywords: ["utensilios cozinha", "panela", "air fryer", "cozinha"],
    dbSlugs: ["eletrodomesticos", "casa---eletro"],
  },
  beleza: {
    keywords: ["maquiagem", "perfume", "skincare"],
    dbSlugs: ["beleza---cuidados"],
  },
  moda: {
    keywords: ["tenis", "bolsa feminina", "vestido"],
    dbSlugs: [
      "moda-feminina",
      "moda-masculina",
      "calcados-femininos",
      "calcados-masculinos",
      "bolsas-femininas",
      "moda---acessorios",
    ],
  },
  infantil: {
    keywords: ["brinquedo", "brinquedo educativo", "boneca carrinho brinquedo", "jogo infantil"],
    dbSlugs: ["brinquedos", "mamae---bebe", "moda-infantil"],
  },
  ferramentas: {
    keywords: ["furadeira", "parafusadeira", "ferramentas"],
    dbSlugs: ["casa---eletro"],
  },
  fitness: {
    keywords: ["academia", "garrafa termica", "suplemento"],
    dbSlugs: ["saude", "calcados-masculinos", "calcados-femininos"],
  },
  techzone: {
    keywords: [
      "mini bomba de ar portatil",
      "ventilador pescoco portatil",
      "fechadura digital biometrica",
      "lanterna led camping solar",
      "torneira articulada giratoria",
    ],
    dbSlugs: ["celulares---gadgets", "casa---eletro", "eletrodomesticos"],
  },
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const keyword = searchParams.get("keyword")?.trim() || undefined;
    const category = searchParams.get("category")?.trim() || undefined;
    const sortType = parseInt(searchParams.get("sortType") || "2", 10);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));

    const config = category ? CATEGORY_SEARCH_CONFIG[category] : undefined;
    const isCustomSearch = Boolean(keyword && (!config || !config.keywords.includes(keyword)));

    let candidateKeywords: string[];
    if (isCustomSearch && keyword) {
      const inferred = inferCategoryFromQuery(keyword);
      candidateKeywords = getExpandedSearchQueriesForTerm(keyword, inferred).slice(0, 4);
    } else if (config) {
      candidateKeywords = Array.from(new Set([...(keyword ? [keyword] : []), ...config.keywords]));
    } else {
      candidateKeywords = [keyword || ""];
    }

    const activeCategoryForFilter = isCustomSearch ? undefined : category;
    const minTargetNodes = Math.min(limit, 12);
    const filteredBatches: ShopeeProductOffer[][] = [];
    let lastPageInfo: { page: number; limit: number; hasNextPage: boolean } = {
      page,
      limit,
      hasNextPage: false,
    };
    let lastError: any = null;

    const perQueryLimit =
      isCustomSearch && candidateKeywords.length > 1
        ? Math.min(25, Math.max(12, Math.ceil(limit / 2) + 4))
        : limit;

    for (const kw of candidateKeywords) {
      try {
        const res = await searchProductOffers({
          keyword: kw || undefined,
          sortType,
          page,
          limit: perQueryLimit,
        });
        if (res.nodes && res.nodes.length > 0) {
          const filtered =
            isCustomSearch && keyword
              ? filterProductsForSearchQuery(keyword, res.nodes)
              : filterProductsForCategory(activeCategoryForFilter, res.nodes);
          if (filtered.length > 0) {
            filteredBatches.push(filtered);
          }
          lastPageInfo = {
            page: res.pageInfo?.page ?? page,
            limit: res.pageInfo?.limit ?? limit,
            hasNextPage: Boolean(res.pageInfo?.hasNextPage),
          };
          const runningTotal = filteredBatches.reduce((sum, b) => sum + b.length, 0);
          if (!isCustomSearch && runningTotal >= minTargetNodes) {
            break;
          }
          if (isCustomSearch && filteredBatches.length >= 2 && runningTotal >= limit) {
            break;
          }
        }
      } catch (err) {
        lastError = err;
        console.warn(`[Shopee Search] Tentativa para kw="${kw}" category="${category || ""}" falhou:`, (err as any)?.message);
      }
    }

    // Intercala (round-robin) os lotes quando há múltiplas queries para manter variedade real
    const interleaved: ShopeeProductOffer[] = [];
    const maxBatchLen = filteredBatches.reduce((acc, b) => Math.max(acc, b.length), 0);
    for (let idx = 0; idx < maxBatchLen; idx++) {
      for (const batch of filteredBatches) {
        if (batch[idx]) interleaved.push(batch[idx]);
      }
    }

    const collectedNodes = deduplicateProductsByTitle(interleaved);
    const finalApiNodes = collectedNodes.slice(0, limit);

    if (finalApiNodes.length > 0) {
      const itemIds = finalApiNodes.map((n) => String(n.itemId));
      const names = finalApiNodes.map((n) => n.productName.trim().toLowerCase());

      const existing = await prisma.product.findMany({
        where: {
          OR: [
            { itemId: { in: itemIds } },
            { name: { in: names } },
          ],
        },
        select: {
          id: true,
          itemId: true,
          name: true,
          category: { select: { name: true, slug: true } },
        },
      });

      const existingItemIds = new Set(existing.map((e) => e.itemId).filter(Boolean));
      const existingNames = new Set(existing.map((e) => e.name.trim().toLowerCase()));

      const enrichedNodes = finalApiNodes.map((node) => ({
        ...node,
        alreadyImported:
          existingItemIds.has(String(node.itemId)) ||
          existingNames.has(node.productName.trim().toLowerCase()),
      }));

      return NextResponse.json({
        success: true,
        nodes: enrichedNodes,
        pageInfo: lastPageInfo,
        source: "shopee_api",
      });
    }

    // Fallback para o catálogo local no SQLite quando a API da Shopee não retornar resultados
    const words = isCustomSearch && keyword
      ? keyword.split(/\s+/).filter((w) => w.length > 1)
      : [];

    const dbWhere: any = {};
    if (config && config.dbSlugs.length > 0 && !isCustomSearch) {
      dbWhere.category = { slug: { in: config.dbSlugs } };
    } else if (config && config.dbSlugs.length > 0 && words.length > 0) {
      dbWhere.AND = [
        { category: { slug: { in: config.dbSlugs } } },
        { OR: words.map((w) => ({ name: { contains: w } })) },
      ];
    } else if (keyword) {
      const kwWords = keyword.split(/\s+/).filter((w) => w.length > 1);
      if (kwWords.length > 0) {
        dbWhere.OR = kwWords.map((w) => ({ name: { contains: w } }));
      }
    }

    const dbProducts = await prisma.product.findMany({
      where: dbWhere,
      orderBy: [{ sales: "desc" }, { ratingStar: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit * 2,
    });

    const mappedDbNodes = dbProducts.map((p) => ({
      itemId: p.itemId || p.id,
      shopId: p.shopId || "shopee",
      productName: p.name,
      price: String(p.price || 0),
      priceMin: String(p.price || 0),
      priceMax: String(p.price || 0),
      imageUrl: p.imageUrl,
      productLink: p.affiliateLink,
      offerLink: p.affiliateLink,
      commissionRate: String(p.commissionRate || 0.1),
      commission: "0",
      sales: p.sales || 100,
      ratingStar: String(p.ratingStar || 4.8),
      priceDiscountRate: p.discountRate || 0,
      shopName: "Shopee Oficial",
      alreadyImported: true,
      slug: p.slug,
    }));

    const filteredDbNodes = (
      isCustomSearch && keyword
        ? filterProductsForSearchQuery(keyword, mappedDbNodes)
        : filterProductsForCategory(activeCategoryForFilter, mappedDbNodes)
    ).slice(0, limit);

    if (filteredDbNodes.length > 0) {
      return NextResponse.json({
        success: true,
        nodes: filteredDbNodes,
        pageInfo: { page, limit, hasNextPage: filteredDbNodes.length === limit },
        source: "local_fallback",
      });
    }

    if (lastError instanceof ShopeeApiError) {
      return NextResponse.json({ success: true, nodes: [], pageInfo: { page, limit, hasNextPage: false }, source: "empty" });
    }

    return NextResponse.json({
      success: true,
      nodes: [],
      pageInfo: { page, limit, hasNextPage: false },
      source: "empty",
    });
  } catch (error: any) {
    console.error("Erro na busca da Shopee API:", error);
    if (error instanceof ShopeeApiError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 502 });
    }
    return NextResponse.json({ error: error.message || "Erro interno ao buscar na Shopee API." }, { status: 500 });
  }
}
