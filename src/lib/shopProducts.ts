import { isAllowedAffiliateUrl } from "./affiliateUrl";
import { searchProductOffers, type ShopeeProductOffer } from "./shopee";
import {
  sortShopProducts,
  type ShopProductCardItem,
  type ShopProductSort,
} from "./shopProductsShared";

export { sortShopProducts, type ShopProductCardItem, type ShopProductSort };

export interface FetchShopProductsResult {
  items: ShopProductCardItem[];
  page: number;
  hasNextPage: boolean;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const shopProductsCache = new Map<string, { data: FetchShopProductsResult; expiresAt: number }>();

export function clearShopProductsCache(): void {
  shopProductsCache.clear();
}

function mapOfferToShopProduct(node: ShopeeProductOffer): ShopProductCardItem | null {
  if (!node?.itemId || !node?.productName) return null;
  const affiliateUrl = (node.offerLink || "").trim();
  if (!isAllowedAffiliateUrl(affiliateUrl)) return null;

  const priceRaw = parseFloat(node.priceMin || node.price || "0");
  const price = Number.isFinite(priceRaw) && priceRaw > 0 ? Math.round(priceRaw * 100) / 100 : 0;
  const discountRate =
    typeof node.priceDiscountRate === "number" && node.priceDiscountRate > 0 && node.priceDiscountRate < 95
      ? Math.round(node.priceDiscountRate)
      : 0;

  let originalPrice: number | null = null;
  if (price > 0 && discountRate > 0) {
    originalPrice = Math.round((price / (1 - discountRate / 100)) * 100) / 100;
  }

  const ratingRaw = parseFloat(node.ratingStar || "0");
  const ratingStar = Number.isFinite(ratingRaw) && ratingRaw > 0 ? Math.round(ratingRaw * 10) / 10 : 0;

  return {
    itemId: String(node.itemId),
    shopId: String(node.shopId || ""),
    shopName: (node.shopName || "").trim(),
    name: node.productName.trim(),
    price,
    originalPrice,
    discountRate,
    imageUrl: (node.imageUrl || "").trim(),
    affiliateUrl,
    sales: typeof node.sales === "number" && node.sales > 0 ? node.sales : 0,
    ratingStar,
  };
}

export async function fetchProductsForShop(
  rawShopId: string | number,
  options?: { page?: number; limit?: number; sortType?: number }
): Promise<FetchShopProductsResult> {
  const shopId = String(rawShopId || "").replace(/\D/g, "");
  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(48, Math.max(1, options?.limit ?? 24));
  const sortType = options?.sortType ?? 2;

  if (!shopId) {
    return { items: [], page, hasNextPage: false };
  }

  const cacheKey = `${shopId}:${page}:${limit}:${sortType}`;
  const cached = shopProductsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const res = await searchProductOffers({
      shopId,
      sortType,
      page,
      limit,
    });

    const seen = new Set<string>();
    const items: ShopProductCardItem[] = [];
    for (const node of res.nodes || []) {
      const mapped = mapOfferToShopProduct(node);
      if (!mapped || seen.has(mapped.itemId)) continue;
      seen.add(mapped.itemId);
      items.push(mapped);
    }

    const data: FetchShopProductsResult = {
      items,
      page: res.pageInfo?.page ?? page,
      hasNextPage: Boolean(res.pageInfo?.hasNextPage) && items.length > 0,
    };

    if (items.length > 0) {
      shopProductsCache.set(cacheKey, { data, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return data;
  } catch (err: any) {
    console.warn(`[shopProducts] Falha ao buscar produtos da loja ${shopId}:`, err?.message);
    return { items: [], page, hasNextPage: false };
  }
}
