import { prisma } from "@/lib/prisma";
import {
  clearOfferSearchCache,
  fetchShopeeFlashSaleItems,
  fetchShopeeFlashSaleSessions,
  FlashSaleCategory,
  searchProductOffers,
  slugify,
} from "@/lib/shopee";
import { isAllowedAffiliateUrl, resolveProductAffiliateUrl } from "@/lib/affiliateUrl";

export type FlashDealsSource = "shopee_flash_live" | "shopee_affiliate_api" | "catalog_fallback";
export type FlashDealsSort = "popular" | "discount" | "price_asc" | "price_desc" | "sales";

export interface LiveFlashDealItem {
  id: string;
  itemId: string;
  shopId: string;
  slug: string;
  name: string;
  price: number;
  originalPrice: number | null;
  discountRate: number | null;
  imageUrl: string;
  shopeeHref: string;
  sales: number;
  ratingStar: number | null;
  isOfficial: boolean;
  isPreferred: boolean;
  shopName: string;
  mlPrice: number | null;
  mlTitle: string | null;
  mlLink: string | null;
  mlAffiliateLink: string | null;
  mlMatchScore: number | null;
}

export interface LiveFlashDealsPayload {
  source: FlashDealsSource;
  promotionId: string | null;
  sessionEndTime: number | null;
  categories: FlashSaleCategory[];
  activeCategoryId: number;
  fetchedAt: string;
  page: number;
  hasNextPage: boolean;
  items: LiveFlashDealItem[];
}

const CACHE_TTL_MS = 2 * 60 * 1000;
const liveCache = new Map<string, { payload: LiveFlashDealsPayload; expiresAt: number }>();

export function clearFlashDealsCache(): void {
  liveCache.clear();
  clearOfferSearchCache();
}

export function sortFlashDealItems(
  items: readonly LiveFlashDealItem[],
  sort: FlashDealsSort
): LiveFlashDealItem[] {
  const copy = [...items];
  switch (sort) {
    case "discount":
      return copy.sort(
        (a, b) => (b.discountRate ?? 0) - (a.discountRate ?? 0) || b.sales - a.sales
      );
    case "price_asc":
      return copy.sort((a, b) => a.price - b.price || (b.discountRate ?? 0) - (a.discountRate ?? 0));
    case "price_desc":
      return copy.sort((a, b) => b.price - a.price || (b.discountRate ?? 0) - (a.discountRate ?? 0));
    case "sales":
      return copy.sort((a, b) => b.sales - a.sales || (b.discountRate ?? 0) - (a.discountRate ?? 0));
    case "popular":
    default:
      return copy;
  }
}

function buildSafeSlug(name: string, idSuffix: string): string {
  const base = slugify(name, 60);
  return base ? `${base}-${idSuffix.slice(-6)}` : `oferta-${idSuffix}`;
}

function mapAffiliateNodeToFlashItem(node: {
  itemId: string | number;
  shopId: string | number;
  productName: string;
  price: string;
  priceMax?: string;
  priceDiscountRate?: number;
  imageUrl: string;
  offerLink?: string;
  productLink?: string;
  sales?: number;
  ratingStar?: string;
  shopName?: string;
}): LiveFlashDealItem {
  const price = Math.round((parseFloat(node.price) || 0) * 100) / 100;
  const priceMax = node.priceMax ? parseFloat(node.priceMax) : 0;
  const discount =
    node.priceDiscountRate && node.priceDiscountRate > 0
      ? node.priceDiscountRate
      : priceMax > price
      ? Math.round((1 - price / priceMax) * 100)
      : null;
  const originalPrice =
    priceMax > price
      ? Math.round(priceMax * 100) / 100
      : discount && discount > 0 && discount < 90
      ? Math.round((price / (1 - discount / 100)) * 100) / 100
      : null;
  const rawOffer = node.offerLink || node.productLink || "";
  const shopeeHref = isAllowedAffiliateUrl(rawOffer)
    ? rawOffer
    : resolveProductAffiliateUrl(node.productName, rawOffer, null);
  const rating = parseFloat(node.ratingStar || "");

  return {
    id: `api_${node.itemId}`,
    itemId: String(node.itemId),
    shopId: String(node.shopId),
    slug: buildSafeSlug(node.productName, String(node.itemId)),
    name: node.productName.trim(),
    price,
    originalPrice,
    discountRate: discount,
    imageUrl: node.imageUrl,
    shopeeHref,
    sales: Number(node.sales) || 0,
    ratingStar: Number.isFinite(rating) && rating > 0 ? Math.round(rating * 10) / 10 : null,
    isOfficial: false,
    isPreferred: true,
    shopName: node.shopName || "Shopee Oficial",
    mlPrice: null,
    mlTitle: null,
    mlLink: null,
    mlAffiliateLink: null,
    mlMatchScore: null,
  };
}

async function fetchAffiliateFlashPages(params: {
  startPage: number;
  targetCount: number;
  excludeItemIds?: Set<string>;
  maxPages?: number;
}): Promise<{ items: LiveFlashDealItem[]; hasNextPage: boolean }> {
  const seen = new Set<string>(params.excludeItemIds || []);
  const collected: LiveFlashDealItem[] = [];
  const maxPages = Math.min(5, Math.max(1, params.maxPages ?? Math.ceil(params.targetCount / 50)));
  let apiPage = Math.max(1, params.startPage);
  let hasNextPage = false;

  for (let step = 0; step < maxPages; step++) {
    const perPage = Math.min(50, Math.max(20, params.targetCount - collected.length));
    const apiRes = await searchProductOffers({
      listType: 2,
      sortType: 2,
      page: apiPage,
      limit: perPage,
    });
    const rawNodes = Array.isArray(apiRes.nodes) ? apiRes.nodes : [];
    const validNodes = rawNodes.filter((n) => parseFloat(n.price) > 0 && Boolean(n.imageUrl));
    for (const node of validNodes) {
      const key = String(node.itemId);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      collected.push(mapAffiliateNodeToFlashItem(node));
    }
    hasNextPage = Boolean(apiRes.pageInfo?.hasNextPage);
    if (!hasNextPage || rawNodes.length === 0 || collected.length >= params.targetCount) {
      break;
    }
    apiPage += 1;
  }

  return { items: collected.slice(0, params.targetCount), hasNextPage };
}

export async function loadLiveFlashDeals(options?: {
  categoryId?: number;
  limit?: number;
  page?: number;
  sort?: FlashDealsSort;
  bypassCache?: boolean;
}): Promise<LiveFlashDealsPayload> {
  const categoryId =
    typeof options?.categoryId === "number" && Number.isFinite(options.categoryId) && options.categoryId >= 0
      ? Math.floor(options.categoryId)
      : 0;
  const page =
    typeof options?.page === "number" && Number.isFinite(options.page) && options.page >= 1
      ? Math.floor(options.page)
      : 1;
  const limit = Math.min(200, Math.max(8, options?.limit ?? 60));
  const sort: FlashDealsSort = options?.sort || "popular";
  const cacheKey = `cat=${categoryId}&limit=${limit}&page=${page}`;

  if (options?.bypassCache) {
    clearOfferSearchCache();
  } else {
    const cached = liveCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.payload,
        items: sortFlashDealItems(cached.payload.items, sort),
      };
    }
  }

  // Nível 1: Ofertas Relâmpago oficiais ao vivo da página flash_sale da Shopee (somente página 1)
  if (page === 1) {
    try {
      const sessionRes = await fetchShopeeFlashSaleSessions();
      const promotionId = sessionRes.currentPromotionId;
      if (promotionId) {
        const liveItems = await fetchShopeeFlashSaleItems(promotionId, Math.min(60, Math.max(limit, 60)), categoryId);
        const validItems = liveItems.filter((item) => item.price > 0 && Boolean(item.imageUrl));
        if (validItems.length > 0) {
          const seenIds = new Set<string>();
          const mapped: LiveFlashDealItem[] = [];
          for (const item of validItems) {
            const key = String(item.itemId);
            if (!key || seenIds.has(key)) continue;
            seenIds.add(key);
            mapped.push({
              id: `flash_${item.itemId}`,
              itemId: item.itemId,
              shopId: item.shopId,
              slug: buildSafeSlug(item.name, item.itemId),
              name: item.name,
              price: item.price,
              originalPrice: item.originalPrice > item.price ? item.originalPrice : null,
              discountRate: item.discountRate > 0 ? item.discountRate : null,
              imageUrl: item.imageUrl,
              shopeeHref: `/go-flash/${item.shopId}/${item.itemId}?q=${encodeURIComponent(item.name.slice(0, 120))}`,
              sales: item.sales,
              ratingStar: item.ratingStar ?? null,
              isOfficial: Boolean(item.isOfficial),
              isPreferred: Boolean(item.isPreferred),
              shopName: item.isOfficial ? "Loja Oficial Shopee" : item.isPreferred ? "Indicado Shopee" : "Shopee Brasil",
              mlPrice: null,
              mlTitle: null,
              mlLink: null,
              mlAffiliateLink: null,
              mlMatchScore: null,
            });
          }

          let hasNextPage = true;
          if (limit > 60 && mapped.length < limit) {
            try {
              const extra = await fetchAffiliateFlashPages({
                startPage: 1,
                targetCount: limit - mapped.length,
                excludeItemIds: seenIds,
                maxPages: Math.min(5, Math.ceil((limit - mapped.length) / 50)),
              });
              mapped.push(...extra.items);
              hasNextPage = extra.hasNextPage;
            } catch (extraErr) {
              console.warn("[FlashDeals] Complemento Open API indisponível:", extraErr instanceof Error ? extraErr.message : extraErr);
            }
          }

          const finalItems = mapped.slice(0, limit);
          const payload: LiveFlashDealsPayload = {
            source: "shopee_flash_live",
            promotionId,
            sessionEndTime: sessionRes.ongoingMeta?.endTime || null,
            categories: sessionRes.ongoingMeta?.categories || [],
            activeCategoryId: categoryId,
            fetchedAt: new Date().toISOString(),
            page: 1,
            hasNextPage,
            items: finalItems,
          };

          liveCache.set(cacheKey, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
          return { ...payload, items: sortFlashDealItems(finalItems, sort) };
        }
      }
    } catch (err) {
      console.warn("[FlashDeals] Nível 1 (shopee flash_sale v4) indisponível:", err instanceof Error ? err.message : err);
    }
  }

  // Nível 2: Open API oficial de Afiliados da Shopee (listType: 2 = maiores ofertas/descontos)
  try {
    const startApiPage = page >= 2 ? page - 1 : 1;
    const targetCount = Math.max(limit, 36);
    const { items: apiItems, hasNextPage } = await fetchAffiliateFlashPages({
      startPage: startApiPage,
      targetCount,
      maxPages: Math.min(5, Math.ceil(limit / 50)),
    });
    if (apiItems.length > 0) {
      const mapped = apiItems
        .sort((a, b) => (b.discountRate ?? 0) - (a.discountRate ?? 0) || b.sales - a.sales)
        .slice(0, limit);

      const payload: LiveFlashDealsPayload = {
        source: "shopee_affiliate_api",
        promotionId: null,
        sessionEndTime: null,
        categories: [],
        activeCategoryId: 0,
        fetchedAt: new Date().toISOString(),
        page,
        hasNextPage,
        items: mapped,
      };

      liveCache.set(cacheKey, { payload, expiresAt: Date.now() + CACHE_TTL_MS });
      return { ...payload, items: sortFlashDealItems(mapped, sort) };
    }
  } catch (err) {
    console.warn("[FlashDeals] Nível 2 (Shopee Open API) indisponível:", err instanceof Error ? err.message : err);
  }

  // Nível 3: Fallback seguro no catálogo local do Achadinhos do Dia (maiores descontos)
  const localProducts = await prisma.product.findMany({
    where: {
      price: { gt: 0 },
      imageUrl: { not: "" },
    },
    orderBy: [{ discountRate: "desc" }, { sales: "desc" }, { createdAt: "desc" }],
    skip: (page - 1) * limit,
    take: limit + 1,
    select: {
      id: true,
      itemId: true,
      shopId: true,
      slug: true,
      name: true,
      price: true,
      discountRate: true,
      imageUrl: true,
      sales: true,
      ratingStar: true,
      mlPrice: true,
      mlTitle: true,
      mlLink: true,
      mlAffiliateLink: true,
      mlMatchScore: true,
    },
  });

  const hasNextLocal = localProducts.length > limit;
  const pageLocalProducts = localProducts.slice(0, limit);

  const mappedLocal: LiveFlashDealItem[] = pageLocalProducts.map((p) => {
    const price = p.price ?? 0;
    const discount = p.discountRate && p.discountRate > 0 ? p.discountRate : null;
    const originalPrice =
      discount && discount < 90 ? Math.round((price / (1 - discount / 100)) * 100) / 100 : null;
    return {
      id: p.id,
      itemId: p.itemId || p.id,
      shopId: p.shopId || "",
      slug: p.slug,
      name: p.name,
      price,
      originalPrice,
      discountRate: discount,
      imageUrl: p.imageUrl,
      shopeeHref: `/go/${p.slug}?origin=flash_landing`,
      sales: p.sales ?? 0,
      ratingStar: p.ratingStar ?? null,
      isOfficial: false,
      isPreferred: true,
      shopName: "Curadoria Achadinhos",
      mlPrice: p.mlPrice ?? null,
      mlTitle: p.mlTitle ?? null,
      mlLink: p.mlLink ?? null,
      mlAffiliateLink: p.mlAffiliateLink ?? null,
      mlMatchScore: p.mlMatchScore ?? null,
    };
  });

  const fallbackPayload: LiveFlashDealsPayload = {
    source: "catalog_fallback",
    promotionId: null,
    sessionEndTime: null,
    categories: [],
    activeCategoryId: 0,
    fetchedAt: new Date().toISOString(),
    page,
    hasNextPage: hasNextLocal,
    items: mappedLocal,
  };

  return { ...fallbackPayload, items: sortFlashDealItems(mappedLocal, sort) };
}
