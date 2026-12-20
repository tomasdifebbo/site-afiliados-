import crypto from "crypto";

/**
 * Server-only client for the Shopee Affiliate Open API (GraphQL).
 * Credentials come from env vars and must never be exposed to the browser.
 *
 * Auth: Authorization: SHA256 Credential={appId},Timestamp={ts},Signature={sha256(appId+ts+payload+secret)}
 */

const API_URL = process.env.SHOPEE_API_URL || "https://open-api.affiliate.shopee.com.br/graphql";

export class ShopeeApiError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.name = "ShopeeApiError";
    this.code = code;
  }
}

function getCredentials() {
  const appId = process.env.SHOPEE_APP_ID;
  const secret = process.env.SHOPEE_APP_SECRET;
  if (!appId || !secret) {
    throw new ShopeeApiError("Credenciais da Shopee ausentes: defina SHOPEE_APP_ID e SHOPEE_APP_SECRET no .env");
  }
  return { appId, secret };
}

export function buildSignature(appId: string, timestamp: number, payload: string, secret: string): string {
  return crypto.createHash("sha256").update(`${appId}${timestamp}${payload}${secret}`).digest("hex");
}

export async function shopeeGraphQL<T = any>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const { appId, secret } = getCredentials();
  // The exact same string must be signed and sent as body.
  const payload = JSON.stringify(variables ? { query, variables } : { query });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = buildSignature(appId, timestamp, payload, secret);

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `SHA256 Credential=${appId},Timestamp=${timestamp},Signature=${signature}`,
    },
    body: payload,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new ShopeeApiError(`Shopee API respondeu HTTP ${res.status}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    const err = json.errors[0];
    throw new ShopeeApiError(err.extensions?.message || err.message || "Erro desconhecido da Shopee API", err.extensions?.code);
  }
  return json.data as T;
}

// ---------- Product offers ----------

export interface ShopeeProductOffer {
  itemId: number;
  shopId: number;
  productName: string;
  price: string;
  priceMin: string;
  priceMax: string;
  imageUrl: string;
  productLink: string;
  offerLink: string;
  commissionRate: string;
  commission: string;
  sales: number;
  ratingStar: string;
  priceDiscountRate: number;
  shopName: string;
}

export interface SearchOffersParams {
  keyword?: string;
  productCatId?: number;
  itemId?: string | number;
  shopId?: string | number;
  /** 0 = all, 1 = highest commission, 2 = top performing / best deals */
  listType?: number;
  /** 1 = relevance, 2 = item sold (desc), 3 = price desc, 4 = price asc, 5 = commission desc */
  sortType?: number;
  page?: number;
  limit?: number;
}

export interface SearchOffersResult {
  nodes: ShopeeProductOffer[];
  pageInfo: { page: number; limit: number; hasNextPage: boolean };
}

const OFFER_FIELDS = `
  itemId shopId productName price priceMax imageUrl productLink offerLink
  sales ratingStar priceDiscountRate shopName
`;

const offerSearchCache = new Map<string, { result: SearchOffersResult; expiresAt: number }>();
const OFFER_CACHE_TTL_MS = 3 * 60 * 1000;

export function clearOfferSearchCache(): void {
  offerSearchCache.clear();
}

export function buildProductOfferQuery(params: {
  keyword?: string;
  productCatId?: number;
  itemId?: string | number;
  shopId?: string | number;
  listType?: number;
  sortType?: number;
  page: number;
  limit: number;
}): { query: string; variables: Record<string, unknown> } {
  const varDefs: string[] = [];
  const argPairs: string[] = [];
  const variables: Record<string, unknown> = {};

  const add = (name: string, gqlType: string, value: unknown) => {
    varDefs.push(`$${name}: ${gqlType}`);
    argPairs.push(`${name}: $${name}`);
    variables[name] = value;
  };

  if (params.keyword) add("keyword", "String", params.keyword);
  if (params.productCatId !== undefined && params.productCatId !== null) add("productCatId", "Int", params.productCatId);
  if (params.itemId !== undefined && params.itemId !== null && String(params.itemId).trim() !== "") {
    add("itemId", "Int64", String(params.itemId));
  }
  if (params.shopId !== undefined && params.shopId !== null && String(params.shopId).trim() !== "") {
    add("shopId", "Int64", String(params.shopId));
  }
  if (params.listType !== undefined && params.listType !== null) add("listType", "Int", params.listType);
  if (params.sortType !== undefined && params.sortType !== null) add("sortType", "Int", params.sortType);
  add("page", "Int", params.page);
  add("limit", "Int", params.limit);

  const query = `
    query (${varDefs.join(", ")}) {
      productOfferV2(${argPairs.join(", ")}) {
        nodes { ${OFFER_FIELDS} }
        pageInfo { page limit hasNextPage }
      }
    }
  `;

  return { query, variables };
}

export async function searchProductOffers(params: SearchOffersParams): Promise<SearchOffersResult> {
  const kw = params.keyword?.trim() || "";
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const cacheKey = JSON.stringify({
    kw: kw.toLowerCase(),
    productCatId: params.productCatId,
    itemId: params.itemId,
    shopId: params.shopId,
    listType: params.listType,
    sortType: params.sortType,
    page,
    limit,
  });

  const cached = offerSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  let emptyResult: SearchOffersResult | null = null;
  let lastError: any = null;

  const attempt = async (term: string, sortType?: number): Promise<SearchOffersResult> => {
    const { query, variables } = buildProductOfferQuery({
      keyword: term || undefined,
      productCatId: params.productCatId,
      itemId: params.itemId,
      shopId: params.shopId,
      listType: params.listType,
      sortType,
      page,
      limit,
    });

    const data = await shopeeGraphQL<{ productOfferV2: SearchOffersResult }>(query, variables);
    const result = data?.productOfferV2;
    if (result?.nodes?.length) {
      return result;
    }
    if (result && !emptyResult) {
      emptyResult = result;
    }
    throw new ShopeeApiError("Sem resultados nesta tentativa");
  };

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const trySequential = async (term: string, sortType?: number): Promise<SearchOffersResult | null> => {
    try {
      const res = await attempt(term, sortType);
      offerSearchCache.set(cacheKey, { result: res, expiresAt: Date.now() + OFFER_CACHE_TTL_MS });
      return res;
    } catch (err) {
      if (err instanceof Error && err.message !== "Sem resultados nesta tentativa") {
        lastError = err;
      }
      return null;
    }
  };

  if (params.itemId !== undefined) {
    for (let tryIdx = 0; tryIdx < 2; tryIdx++) {
      if (tryIdx > 0) await pause(350);
      const res = await trySequential(kw, params.sortType);
      if (res) return res;
    }
  } else {
    const sortOrder = Array.from(new Set([params.sortType ?? 2, 2, 1, 5]));

    for (let i = 0; i < sortOrder.length; i++) {
      const st = sortOrder[i];
      const maxAttempts = i === 0 ? 2 : 1;

      for (let tryIdx = 0; tryIdx < maxAttempts; tryIdx++) {
        if (i > 0 || tryIdx > 0) {
          await pause(i === 0 ? 350 : 300);
        }
        const res = await trySequential(kw, st);
        if (res) return res;
      }
    }

    const altKw =
      kw && !kw.includes(" ") && kw.length > 3
        ? kw.endsWith("s")
          ? kw.slice(0, -1)
          : kw + "s"
        : null;

    if (altKw) {
      await pause(300);
      const res2 = await trySequential(altKw, 2);
      if (res2) return res2;

      await pause(300);
      const res1 = await trySequential(altKw, 1);
      if (res1) return res1;
    }
  }

  if (emptyResult) return emptyResult;
  if (lastError) throw lastError;
  return { nodes: [], pageInfo: { page: 1, limit, hasNextPage: false } };
}

/** Fetches fresh data for a specific Shopee product by its itemId. Returns null if not found. */
export async function getProductOfferById(itemId: string | number): Promise<ShopeeProductOffer | null> {
  try {
    const res = await searchProductOffers({ itemId: String(itemId), limit: 1 });
    return res.nodes[0] || null;
  } catch (error) {
    console.error(`Erro ao buscar oferta Shopee para itemId ${itemId}:`, error);
    return null;
  }
}

// ---------- Short links ----------

export async function generateShortLink(originUrl: string): Promise<string> {
  const query = `mutation ($originUrl: String!) { generateShortLink(input: { originUrl: $originUrl }) { shortLink } }`;
  const data = await shopeeGraphQL<{ generateShortLink: { shortLink: string } }>(query, { originUrl });
  return data.generateShortLink.shortLink;
}

// ---------- Official Shopee & Shop Offers (Campaigns / Extra Commission) ----------

export interface ShopeeOfficialOfferNode {
  offerName: string;
  offerType: number;
  commissionRate: string;
  imageUrl: string;
  offerLink: string;
  originalLink: string;
  periodStartTime?: number;
  periodEndTime?: number;
}

export interface ShopeeShopOfferNode {
  shopId: number;
  shopName: string;
  commissionRate: string;
  ratingStar: string;
  shopType?: number[];
  remainingBudget?: number;
  sellerCommCoveRatio?: string;
  imageUrl: string;
  offerLink: string;
  originalLink: string;
  periodStartTime?: number;
  periodEndTime?: number;
}

export interface SearchShopOffersParams {
  keyword?: string;
  /** 1 = Shopee Mall (Loja Oficial), 2 = Indicada (Preferred), 4 = Preferred+ */
  shopType?: number[];
  /** 1 = Mais recentes / destaque, 2 = Maior comissão, 3 = Mais populares */
  sortType?: number;
  shopId?: string | number;
  isKeySeller?: boolean;
  limit?: number;
  page?: number;
}

export async function getShopeeOfficialOffers(limit = 20, page = 1): Promise<ShopeeOfficialOfferNode[]> {
  const safeLimit = Math.min(50, Math.max(1, limit));
  const safePage = Math.max(1, page);
  const query = `
    query ($limit: Int, $page: Int) {
      shopeeOfferV2(limit: $limit, page: $page) {
        nodes {
          offerName
          offerType
          commissionRate
          imageUrl
          offerLink
          originalLink
          periodStartTime
          periodEndTime
        }
      }
    }
  `;
  const data = await shopeeGraphQL<{ shopeeOfferV2?: { nodes?: ShopeeOfficialOfferNode[] } }>(query, {
    limit: safeLimit,
    page: safePage,
  });
  return data?.shopeeOfferV2?.nodes ?? [];
}

export async function getShopOffers(
  limitOrParams: number | SearchShopOffersParams = 15,
  pageArg = 1
): Promise<ShopeeShopOfferNode[]> {
  const params: SearchShopOffersParams =
    typeof limitOrParams === "number"
      ? { limit: limitOrParams, page: pageArg }
      : limitOrParams;

  const safeLimit = Math.min(50, Math.max(1, params.limit ?? 20));
  const safePage = Math.max(1, params.page ?? 1);

  const varDefs: string[] = [];
  const argPairs: string[] = [];
  const variables: Record<string, unknown> = {};

  const add = (name: string, gqlType: string, value: unknown) => {
    varDefs.push(`$${name}: ${gqlType}`);
    argPairs.push(`${name}: $${name}`);
    variables[name] = value;
  };

  if (params.keyword?.trim()) add("keyword", "String", params.keyword.trim());
  if (params.shopType && params.shopType.length > 0) add("shopType", "[Int!]", params.shopType);
  if (params.sortType !== undefined && params.sortType !== null) add("sortType", "Int", params.sortType);
  if (params.shopId !== undefined && params.shopId !== null && String(params.shopId).trim() !== "") {
    add("shopId", "Int64", String(params.shopId));
  }
  if (typeof params.isKeySeller === "boolean") add("isKeySeller", "Boolean", params.isKeySeller);
  add("limit", "Int", safeLimit);
  add("page", "Int", safePage);

  const query = `
    query (${varDefs.join(", ")}) {
      shopOfferV2(${argPairs.join(", ")}) {
        nodes {
          shopId
          shopName
          commissionRate
          ratingStar
          shopType
          remainingBudget
          sellerCommCoveRatio
          imageUrl
          offerLink
          originalLink
          periodStartTime
          periodEndTime
        }
      }
    }
  `;
  const data = await shopeeGraphQL<{ shopOfferV2?: { nodes?: ShopeeShopOfferNode[] } }>(
    query,
    variables
  );
  return data?.shopOfferV2?.nodes ?? [];
}

// ---------- Conversion Reports ----------

export interface ShopeeConversionItem {
  conversionId: string;
  clickTime: number;
  purchaseTime: number;
  conversionStatus: string;
  estimatedTotalCommission: string;
  totalCommission: string;
  netCommission: string;
  device?: string;
}

export interface ConversionReportResult {
  nodes: ShopeeConversionItem[];
  pageInfo: {
    page: number | null;
    limit: number;
    hasNextPage: boolean;
    scrollId: string;
  };
}

export interface ConversionReportParams {
  purchaseTimeStart?: number; // unix timestamp in seconds
  purchaseTimeEnd?: number;   // unix timestamp in seconds
  limit?: number;
  scrollId?: string;
}

export async function getConversionReport(params: ConversionReportParams): Promise<ConversionReportResult> {
  const scrollVarDef = params.scrollId ? ", $scrollId: String" : "";
  const scrollArg = params.scrollId ? ", scrollId: $scrollId" : "";

  const query = `
    query ($purchaseTimeStart: Int64, $purchaseTimeEnd: Int64, $limit: Int${scrollVarDef}) {
      conversionReport(purchaseTimeStart: $purchaseTimeStart, purchaseTimeEnd: $purchaseTimeEnd, limit: $limit${scrollArg}) {
        nodes {
          conversionId
          clickTime
          purchaseTime
          conversionStatus
          estimatedTotalCommission
          totalCommission
          netCommission
          device
        }
        pageInfo {
          page
          limit
          hasNextPage
          scrollId
        }
      }
    }
  `;

  const now = Math.floor(Date.now() / 1000);
  const thirtyDaysAgo = now - 30 * 24 * 3600;

  const variables: Record<string, unknown> = {
    purchaseTimeStart: String(params.purchaseTimeStart ?? thirtyDaysAgo),
    purchaseTimeEnd: String(params.purchaseTimeEnd ?? now),
    limit: Math.min(100, Math.max(1, params.limit ?? 20)),
  };

  if (params.scrollId) variables.scrollId = params.scrollId;

  const data = await shopeeGraphQL<{ conversionReport: ConversionReportResult }>(query, variables);
  return data.conversionReport;
}

// ---------- Mapping helpers ----------

export function slugify(text: string, maxLen = 40): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
}

// ---------- Live Shopee Flash Sale Scraping ----------

export interface FlashSaleCategory {
  id: number;
  name: string;
}

export interface FlashSaleSessionInfo {
  promotionId: string;
  startTime: number;
  endTime: number;
  isOngoing: boolean;
  categories: FlashSaleCategory[];
}

export interface FlashSaleItemData {
  itemId: string;
  shopId: string;
  name: string;
  price: number;
  originalPrice: number;
  discountRate: number;
  imageUrl: string;
  sales: number;
  productUrl: string;
  promotionId: string;
  ratingStar?: number;
  isOfficial?: boolean;
  isPreferred?: boolean;
  stock?: number;
  flashSaleStock?: number;
  categoryId?: number;
}

const SHOPEE_FLASH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json",
  "Referer": "https://shopee.com.br/flash_sale",
  "x-api-source": "pc",
};

/** Obtém as sessões ativas e do dia das Ofertas Relâmpago da Shopee */
export async function fetchShopeeFlashSaleSessions() {
  const url = "https://shopee.com.br/api/v4/flash_sale/get_all_sessions";
  const res = await fetch(url, {
    headers: SHOPEE_FLASH_HEADERS,
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Falha ao obter sessões de oferta relâmpago: HTTP ${res.status}`);
  const json = await res.json();
  const sessions = Array.isArray(json?.data?.sessions) ? json.data.sessions : [];
  const ongoing = sessions.find((s: { is_ongoing?: boolean }) => s.is_ongoing) || sessions[0] || null;

  const ongoingMeta: FlashSaleSessionInfo | null = ongoing?.promotionid
    ? {
        promotionId: String(ongoing.promotionid),
        startTime: Number(ongoing.start_time) || 0,
        endTime: Number(ongoing.end_time) || 0,
        isOngoing: Boolean(ongoing.is_ongoing),
        categories: Array.isArray(ongoing.categories)
          ? ongoing.categories
              .filter(
                (c: { catid?: number; catname?: string }) =>
                  typeof c?.catid === "number" && Boolean(c?.catname)
              )
              .map((c: { catid: number; catname: string }) => ({
                id: c.catid,
                name: c.catname.trim(),
              }))
          : [],
      }
    : null;

  return {
    sessions,
    ongoingSession: ongoing,
    ongoingMeta,
    currentPromotionId: ongoing?.promotionid ? String(ongoing.promotionid) : null,
  };
}

/** Puxa os produtos oficiais diretamente da página de Ofertas Relâmpago da Shopee */
export async function fetchShopeeFlashSaleItems(
  promotionId: string,
  limit = 40,
  categoryId = 0
): Promise<FlashSaleItemData[]> {
  const safeLimit = Math.min(60, Math.max(1, limit));
  const safeCategoryId = Number.isFinite(categoryId) && categoryId >= 0 ? Math.floor(categoryId) : 0;
  const url = `https://shopee.com.br/api/v4/flash_sale/flash_sale_get_items?promotionid=${encodeURIComponent(promotionId)}&categoryid=${safeCategoryId}&limit=${safeLimit}&sort_soldout=true`;
  const res = await fetch(url, {
    headers: SHOPEE_FLASH_HEADERS,
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Falha ao buscar itens da oferta relâmpago: HTTP ${res.status}`);
  const json = await res.json();
  const rawItems = Array.isArray(json?.data?.items) ? json.data.items : [];

  return rawItems
    .filter((item: { itemid?: number | string; shopid?: number | string; name?: string }) => item?.itemid && item?.shopid && item?.name)
    .map((item: {
      itemid: number | string;
      shopid: number | string;
      name?: string;
      price?: number;
      price_before_discount?: number;
      raw_discount?: number;
      image?: string;
      images?: string[];
      historical_sold?: number;
      flash_sale_stock?: number;
      stock?: number;
      is_shop_official?: boolean;
      is_shop_preferred?: boolean;
      is_shop_preferred_plus?: boolean;
      item_rating?: { rating_star?: number };
    }) => {
      const rawPrice = item.price ? Number(item.price) / 100000 : 0;
      const rawBefore = item.price_before_discount ? Number(item.price_before_discount) / 100000 : rawPrice;
      const discount =
        item.raw_discount ||
        (rawBefore > rawPrice ? Math.round(((rawBefore - rawPrice) / rawBefore) * 100) : 0);
      const imgName = item.image || item.images?.[0] || "";
      const imageUrl = imgName.startsWith("http")
        ? imgName
        : `https://down-br.img.susercontent.com/file/${imgName}`;
      const ratingRaw = Number(item.item_rating?.rating_star || 0);

      return {
        itemId: String(item.itemid),
        shopId: String(item.shopid),
        name: (item.name || "").trim(),
        price: Math.round(rawPrice * 100) / 100,
        originalPrice: Math.round(rawBefore * 100) / 100,
        discountRate: discount,
        imageUrl,
        sales: Number(item.historical_sold) || Number(item.flash_sale_stock) || 0,
        productUrl: `https://shopee.com.br/product/${item.shopid}/${item.itemid}`,
        promotionId,
        ratingStar: ratingRaw > 0 ? Math.round(ratingRaw * 10) / 10 : undefined,
        isOfficial: Boolean(item.is_shop_official),
        isPreferred: Boolean(item.is_shop_preferred || item.is_shop_preferred_plus),
        stock: typeof item.stock === "number" ? item.stock : undefined,
        flashSaleStock: typeof item.flash_sale_stock === "number" ? item.flash_sale_stock : undefined,
        categoryId: safeCategoryId,
      };
    });
}

/** Converts an API offer into the shape stored in prisma.product (without categoryId). */
export function offerToProductData(offer: ShopeeProductOffer) {
  const name = offer.productName.trim();
  const uniqueSuffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const price = parseFloat(offer.priceMin || offer.price) || 0;
  return {
    name,
    slug: `${slugify(name)}-${uniqueSuffix}`,
    description: `Oferta imperdível: ${name}. Garanta o melhor preço e procedência na Shopee pelo Achadinhos do Dia!`,
    price,
    affiliateLink: offer.offerLink,
    imageUrl: offer.imageUrl,
    itemId: String(offer.itemId),
    shopId: String(offer.shopId),
    commissionRate: parseFloat(offer.commissionRate) || null,
    sales: typeof offer.sales === "number" ? offer.sales : null,
    ratingStar: parseFloat(offer.ratingStar) || null,
    discountRate: typeof offer.priceDiscountRate === "number" ? offer.priceDiscountRate : null,
    priceUpdatedAt: new Date(),
  };
}
