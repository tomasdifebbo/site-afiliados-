import { isAllowedAffiliateUrl } from "./affiliateUrl";
import { normalizeCouponCode } from "./coupons";
import { getShopOffers, type ShopeeShopOfferNode } from "./shopee";
import { fetchProductsForShop } from "./shopProducts";

export interface CouponShopItem {
  id: string;
  shopId: string;
  shopName: string;
  imageUrl: string;
  featuredProductImage?: string | null;
  featuredProductName?: string | null;
  featuredProductPrice?: number | null;
  featuredProductDiscount?: number | null;
  ratingStar: number;
  isOfficialMall: boolean;
  isPreferred: boolean;
  /** Taxa de comissão (ex.: 0.15 = 15%) — uso exclusivo no painel /admin */
  commissionRate: number;
  affiliateUrl: string;
  originalUrl: string;
  couponCode: string | null;
  voucherSummary: string;
  voucherBadges: string[];
  category: string;
  isFeatured: boolean;
  active: boolean;
  clicksCount: number;
  createdAt: string;
  updatedAt: string;
}

export type PublicCouponShopItem = Omit<CouponShopItem, "commissionRate">;

export interface CouponShopInput {
  shopId: string | number;
  shopName: string;
  imageUrl?: string | null;
  featuredProductImage?: string | null;
  featuredProductName?: string | null;
  featuredProductPrice?: number | null;
  featuredProductDiscount?: number | null;
  ratingStar?: number | string | null;
  isOfficialMall?: boolean;
  isPreferred?: boolean;
  commissionRate?: number | string | null;
  affiliateUrl?: string | null;
  originalUrl?: string | null;
  couponCode?: string | null;
  voucherSummary?: string | null;
  voucherBadges?: string[];
  category?: string | null;
  isFeatured?: boolean;
  active?: boolean;
}

const DEFAULT_VOUCHER_SUMMARY = "Cupons de Loja + Seguidor disponíveis na Shopee";

export function inferShopCategory(shopName: string): string {
  const n = shopName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (/(mobly|eurohome|home|casa|cozinha|inox|vidro|ambienta|eletro|britania|philco|mondial|tramontina|construcao|afubra)/.test(n)) {
    return "Casa & Cozinha";
  }
  if (/(beauty|beleza|seoul|natura|boticario|loreal|perfume|cosmet|desincha|saude|dellamed|farma|suplement|ajinomoto|cafe|bicafe|fruttato)/.test(n)) {
    return "Beleza & Saúde";
  }
  if (/(jeans|moda|calcad|vestuar|confecc|bolsa|chenson|plie|urbaninos|sapato|roupa|tenis|diadora|curvs|balone|elegance)/.test(n)) {
    return "Moda & Calçados";
  }
  if (/(iplace|tech|eletro|celul|game|light|audio|smart|pc|info|auto|pecas|diesel)/.test(n)) {
    return "Eletrônicos & Tech";
  }
  if (/(sport|fitness|topper|kappa|torcedor|aventura|guepardo|pesca|caca|academia|bike)/.test(n)) {
    return "Esportes & Lazer";
  }
  if (/(baby|bebe|infantil|mae|kids|crianca)/.test(n)) {
    return "Bebês & Infantil";
  }
  if (/(livro|paper|papelaria|escritorio)/.test(n)) {
    return "Livros & Papelaria";
  }
  return "Lojas Oficiais";
}

export function sanitizeCouponShopInput(
  input: CouponShopInput,
  nowIso: string = new Date().toISOString()
): CouponShopItem {
  const shopId = String(input.shopId || "").replace(/\D/g, "");
  const shopName = (input.shopName || "").trim().slice(0, 90) || `Loja ${shopId}`;
  const rawOriginal = (input.originalUrl || "").trim();
  const originalUrl =
    isAllowedAffiliateUrl(rawOriginal) && rawOriginal.includes("shopee.com.br")
      ? rawOriginal
      : `https://shopee.com.br/shop/${shopId}`;
  const rawAff = (input.affiliateUrl || "").trim();
  const affiliateUrl = isAllowedAffiliateUrl(rawAff) ? rawAff : originalUrl;

  const ratingNum = Number(input.ratingStar || 0);
  const ratingStar = Number.isFinite(ratingNum) ? Math.min(5, Math.max(0, Math.round(ratingNum * 10) / 10)) : 0;

  const commNum = Number(input.commissionRate || 0);
  const commissionRate = Number.isFinite(commNum) ? Math.max(0, commNum) : 0;

  const isOfficialMall = Boolean(input.isOfficialMall);
  const isPreferred = Boolean(input.isPreferred);
  const couponCode = normalizeCouponCode(input.couponCode);
  const voucherSummary = (input.voucherSummary || "").trim().slice(0, 140) || DEFAULT_VOUCHER_SUMMARY;

  const defaultBadges: string[] = [];
  if (isOfficialMall) defaultBadges.push("Shopee Oficial");
  else if (isPreferred) defaultBadges.push("Loja Indicada");
  if (couponCode) defaultBadges.push(`Cupom ${couponCode}`);
  else defaultBadges.push("Cupons na Loja");

  const voucherBadges =
    Array.isArray(input.voucherBadges) && input.voucherBadges.length > 0
      ? input.voucherBadges.map((b) => String(b).trim()).filter(Boolean).slice(0, 4)
      : defaultBadges;

  return {
    id: `shop_${shopId}`,
    shopId,
    shopName,
    imageUrl: typeof input.imageUrl === "string" && input.imageUrl.startsWith("https://") ? input.imageUrl : "",
    featuredProductImage:
      typeof input.featuredProductImage === "string" && input.featuredProductImage.startsWith("https://")
        ? input.featuredProductImage
        : null,
    featuredProductName:
      typeof input.featuredProductName === "string" && input.featuredProductName.trim()
        ? input.featuredProductName.trim().slice(0, 120)
        : null,
    featuredProductPrice:
      typeof input.featuredProductPrice === "number" && Number.isFinite(input.featuredProductPrice) && input.featuredProductPrice > 0
        ? Math.round(input.featuredProductPrice * 100) / 100
        : null,
    featuredProductDiscount:
      typeof input.featuredProductDiscount === "number" && Number.isFinite(input.featuredProductDiscount) && input.featuredProductDiscount > 0
        ? Math.round(input.featuredProductDiscount)
        : null,
    ratingStar,
    isOfficialMall,
    isPreferred,
    commissionRate,
    affiliateUrl,
    originalUrl,
    couponCode,
    voucherSummary,
    voucherBadges,
    category: (input.category || "").trim().slice(0, 50) || inferShopCategory(shopName),
    isFeatured: Boolean(input.isFeatured),
    active: input.active ?? true,
    clicksCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function toPublicCouponShop(shop: CouponShopItem): PublicCouponShopItem {
  const { commissionRate: _internal, ...pub } = shop;
  return pub;
}

export function sortPublicCouponShops<
  T extends Pick<CouponShopItem, "couponCode" | "isFeatured" | "isOfficialMall" | "ratingStar" | "featuredProductImage">
>(shops: readonly T[]): T[] {
  return [...shops].sort((a, b) => {
    const imgDiff = Number(Boolean(b.featuredProductImage)) - Number(Boolean(a.featuredProductImage));
    if (imgDiff !== 0) return imgDiff;
    const codeDiff = Number(Boolean(b.couponCode)) - Number(Boolean(a.couponCode));
    if (codeDiff !== 0) return codeDiff;
    const featDiff = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
    if (featDiff !== 0) return featDiff;
    const mallDiff = Number(Boolean(b.isOfficialMall)) - Number(Boolean(a.isOfficialMall));
    if (mallDiff !== 0) return mallDiff;
    return (b.ratingStar || 0) - (a.ratingStar || 0);
  });
}

export function selectTopSearchedCouponShops<
  T extends Pick<
    CouponShopItem,
    "clicksCount" | "isOfficialMall" | "isFeatured" | "featuredProductImage" | "ratingStar" | "couponCode"
  >
>(shops: readonly T[], limit = 5): T[] {
  return [...shops]
    .sort((a, b) => {
      const clicksDiff = (b.clicksCount || 0) - (a.clicksCount || 0);
      if (clicksDiff !== 0) return clicksDiff;
      const mallDiff = Number(Boolean(b.isOfficialMall)) - Number(Boolean(a.isOfficialMall));
      if (mallDiff !== 0) return mallDiff;
      const featDiff = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
      if (featDiff !== 0) return featDiff;
      const imgDiff = Number(Boolean(b.featuredProductImage)) - Number(Boolean(a.featuredProductImage));
      if (imgDiff !== 0) return imgDiff;
      const ratingDiff = (b.ratingStar || 0) - (a.ratingStar || 0);
      if (ratingDiff !== 0) return ratingDiff;
      return Number(Boolean(b.couponCode)) - Number(Boolean(a.couponCode));
    })
    .slice(0, Math.max(0, limit));
}

export function mergeCouponShopsImmutable(
  existing: readonly CouponShopItem[],
  incoming: readonly CouponShopItem[],
  nowIso: string = new Date().toISOString()
): { merged: CouponShopItem[]; addedCount: number; updatedCount: number } {
  const byShopId = new Map<string, number>();
  const next: CouponShopItem[] = existing.map((item, idx) => {
    byShopId.set(item.shopId, idx);
    return { ...item };
  });

  let addedCount = 0;
  let updatedCount = 0;

  for (const item of incoming) {
    if (!item.shopId) continue;
    const existingIdx = byShopId.get(item.shopId);
    if (existingIdx !== undefined) {
      const prev = next[existingIdx];
      const hasCustomIncomingVoucher =
        item.voucherSummary && item.voucherSummary !== DEFAULT_VOUCHER_SUMMARY;
      next[existingIdx] = {
        ...prev,
        shopName: item.shopName || prev.shopName,
        imageUrl: item.imageUrl || prev.imageUrl,
        featuredProductImage: item.featuredProductImage || prev.featuredProductImage || null,
        featuredProductName: item.featuredProductName || prev.featuredProductName || null,
        featuredProductPrice: item.featuredProductPrice ?? prev.featuredProductPrice ?? null,
        featuredProductDiscount: item.featuredProductDiscount ?? prev.featuredProductDiscount ?? null,
        ratingStar: item.ratingStar || prev.ratingStar,
        isOfficialMall: item.isOfficialMall || prev.isOfficialMall,
        isPreferred: item.isPreferred || prev.isPreferred,
        commissionRate: item.commissionRate || prev.commissionRate,
        affiliateUrl: item.affiliateUrl || prev.affiliateUrl,
        originalUrl: item.originalUrl || prev.originalUrl,
        couponCode: item.couponCode ?? prev.couponCode,
        voucherSummary: hasCustomIncomingVoucher ? item.voucherSummary : prev.voucherSummary,
        voucherBadges: hasCustomIncomingVoucher || item.couponCode ? item.voucherBadges : prev.voucherBadges,
        category: prev.category || item.category,
        isFeatured: item.isFeatured || prev.isFeatured,
        clicksCount: prev.clicksCount,
        createdAt: prev.createdAt,
        updatedAt: nowIso,
      };
      updatedCount++;
    } else {
      byShopId.set(item.shopId, next.length);
      next.push({
        ...item,
        createdAt: item.createdAt || nowIso,
        updatedAt: nowIso,
      });
      addedCount++;
    }
  }

  return { merged: next, addedCount, updatedCount };
}

export function mapShopOfferNodeToInput(node: ShopeeShopOfferNode): CouponShopInput {
  const types = Array.isArray(node.shopType) ? node.shopType : [];
  const isOfficialMall = types.includes(1);
  const isPreferred = types.includes(2) || types.includes(4);

  return {
    shopId: String(node.shopId),
    shopName: (node.shopName || "").trim(),
    imageUrl: node.imageUrl || "",
    ratingStar: Number(node.ratingStar || 0),
    isOfficialMall,
    isPreferred,
    commissionRate: Number(node.commissionRate || 0),
    affiliateUrl: node.offerLink,
    originalUrl: node.originalLink || `https://shopee.com.br/shop/${node.shopId}`,
    couponCode: null,
    voucherSummary: isOfficialMall
      ? "Loja Oficial Shopee Mall · Cupons de Loja + Seguidor"
      : "Loja Indicada Shopee · Cupons de Loja + Frete Grátis",
    voucherBadges: isOfficialMall
      ? ["Shopee Oficial", "Cupons na Loja"]
      : ["Loja Indicada", "Cupons na Loja"],
    category: inferShopCategory(node.shopName || ""),
    isFeatured: false,
    active: true,
  };
}

/**
 * Busca na API oficial da Shopee (`shopOfferV2`) as melhores lojas oficiais (Shopee Mall)
 * e Lojas Indicadas com nota alta (>= 4.7) e link de afiliado ativo por loja.
 */
export async function fetchRecommendedShopeeCouponShops(): Promise<{
  shops: CouponShopInput[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const seen = new Set<string>();
  const collected: CouponShopInput[] = [];

  const queries = [
    { label: "Shopee Mall Destaque", params: { shopType: [1], sortType: 1, limit: 25, page: 1 } },
    { label: "Shopee Mall Alta Comissão", params: { shopType: [1], sortType: 2, limit: 15, page: 1 } },
    { label: "Lojas Indicadas Destaque", params: { shopType: [2], sortType: 2, limit: 12, page: 1 } },
  ];

  for (const q of queries) {
    try {
      const nodes = await getShopOffers(q.params);
      for (const n of nodes) {
        const sid = String(n.shopId || "");
        if (!sid || seen.has(sid)) continue;
        if (!n.offerLink || !n.shopName) continue;
        const rating = Number(n.ratingStar || 0);
        if (rating < 4.7) continue;
        // Prefere lojas com logo real
        if (!n.imageUrl || !n.imageUrl.startsWith("https://")) continue;

        seen.add(sid);
        const mapped = mapShopOfferNodeToInput(n);
        if (collected.length < 6 && mapped.isOfficialMall) {
          mapped.isFeatured = true;
        }
        collected.push(mapped);
      }
    } catch (err: any) {
      warnings.push(`Falha ao consultar ${q.label}: ${err?.message || "erro de API"}`);
    }
  }

  const enriched = await enrichShopsWithFeaturedProducts(collected.slice(0, 36));
  return { shops: enriched, warnings };
}

/**
 * Busca a foto e dados do produto mais vendido de cada loja na API oficial da Shopee
 * para exibir como imagem padrão de destaque nos cards de /lojas-com-cupom e da Home.
 */
export async function enrichShopsWithFeaturedProducts<T extends CouponShopInput>(
  shops: readonly T[],
  options?: { onlyMissing?: boolean; batchSize?: number }
): Promise<T[]> {
  const batchSize = Math.max(1, Math.min(5, options?.batchSize ?? 3));
  const result: T[] = [];

  for (let i = 0; i < shops.length; i += batchSize) {
    const batch = shops.slice(i, i + batchSize);
    const enrichedBatch = await Promise.all(
      batch.map(async (shop) => {
        if (options?.onlyMissing && shop.featuredProductImage) {
          return { ...shop };
        }
        try {
          let res = await fetchProductsForShop(shop.shopId, { page: 1, limit: 5, sortType: 2 });
          if (res.items.length === 0) {
            await new Promise((r) => setTimeout(r, 600));
            res = await fetchProductsForShop(shop.shopId, { page: 1, limit: 5, sortType: 1 });
          }
          const top = res.items.find((p) => p.imageUrl && p.imageUrl.startsWith("https://")) || res.items[0];
          if (!top) return { ...shop };
          return {
            ...shop,
            featuredProductImage: top.imageUrl || shop.featuredProductImage || null,
            featuredProductName: top.name || shop.featuredProductName || null,
            featuredProductPrice: top.price > 0 ? top.price : shop.featuredProductPrice ?? null,
            featuredProductDiscount: top.discountRate > 0 ? top.discountRate : shop.featuredProductDiscount ?? null,
          };
        } catch {
          return { ...shop };
        }
      })
    );
    result.push(...enrichedBatch);

    if (i + batchSize < shops.length) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  return result;
}
