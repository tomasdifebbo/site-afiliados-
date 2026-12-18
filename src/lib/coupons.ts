import { AFFILIATE_ID, isAllowedAffiliateUrl } from "./affiliateUrl";

export type CouponStore = "shopee" | "mercadolivre";
export type CouponSource = "whatsapp" | "shopee_api" | "manual";

export interface CouponItem {
  id: string;
  code: string | null;
  store: CouponStore;
  title: string;
  discountLabel: string;
  minSpend?: string | null;
  category?: string | null;
  rules?: string | null;
  affiliateUrl: string;
  originalUrl?: string | null;
  expiresAt?: string | null;
  source: CouponSource;
  isFeatured?: boolean;
  active: boolean;
  usesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CouponInput {
  id?: string;
  code?: string | null;
  store: CouponStore;
  title: string;
  discountLabel: string;
  minSpend?: string | null;
  category?: string | null;
  rules?: string | null;
  affiliateUrl?: string | null;
  originalUrl?: string | null;
  expiresAt?: string | null;
  source?: CouponSource;
  isFeatured?: boolean;
  active?: boolean;
}

export const DEFAULT_SHOPEE_COUPONS_URL = `https://shopee.com.br/m/cupons-diarios?mmp_pid=${AFFILIATE_ID}&utm_source=${AFFILIATE_ID}&utm_medium=affiliates`;
export const DEFAULT_ML_COUPONS_URL = "https://www.mercadolivre.com.br/ofertas";

export function normalizeCouponCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
  if (cleaned.length < 3 || cleaned.length > 32) return null;
  return cleaned;
}

export function normalizeCouponStore(raw: string | null | undefined): CouponStore {
  const val = (raw || "").toLowerCase().trim();
  if (val.includes("mercado") || val === "ml" || val === "meli") {
    return "mercadolivre";
  }
  return "shopee";
}

export function getDefaultStoreCouponUrl(store: CouponStore): string {
  if (store === "mercadolivre") {
    const tag = process.env.ML_AFFILIATE_TAG?.trim();
    const tool = process.env.ML_AFFILIATE_TOOL?.trim();
    if (!tag && !tool) return DEFAULT_ML_COUPONS_URL;
    try {
      const u = new URL(DEFAULT_ML_COUPONS_URL);
      if (tag) u.searchParams.set("matt_word", tag);
      if (tool) u.searchParams.set("matt_tool", tool);
      return u.toString();
    } catch {
      return DEFAULT_ML_COUPONS_URL;
    }
  }
  return DEFAULT_SHOPEE_COUPONS_URL;
}

export function parseIsoDateOrNull(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed);
  if (!Number.isFinite(ts)) return null;
  // Ignora datas sentinela muito distantes (ex: 2999-12-31 retornada pela Shopee API)
  const year = new Date(ts).getUTCFullYear();
  if (year > 2035) return null;
  return new Date(ts).toISOString();
}

export function isCouponExpired(coupon: Pick<CouponItem, "expiresAt">, nowMs: number = Date.now()): boolean {
  if (!coupon.expiresAt) return false;
  const ts = Date.parse(coupon.expiresAt);
  if (!Number.isFinite(ts)) return false;
  return ts <= nowMs;
}

export function filterActiveCoupons(
  coupons: readonly CouponItem[],
  nowMs: number = Date.now(),
  storeFilter?: CouponStore | "all"
): CouponItem[] {
  return [...coupons]
    .filter((c) => {
      if (!c.active) return false;
      if (isCouponExpired(c, nowMs)) return false;
      if (storeFilter && storeFilter !== "all" && c.store !== storeFilter) return false;
      return true;
    })
    .sort((a, b) => {
      const featDiff = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
      if (featDiff !== 0) return featDiff;
      const codeDiff = Number(Boolean(b.code)) - Number(Boolean(a.code));
      if (codeDiff !== 0) return codeDiff;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
}

export function buildCouponId(): string {
  return `cpn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeCouponInput(input: CouponInput, nowIso: string = new Date().toISOString()): CouponItem {
  const store = normalizeCouponStore(input.store);
  const code = normalizeCouponCode(input.code);
  const title = (input.title || "").trim().slice(0, 140) || (code ? `Cupom ${code}` : "Oferta Oficial");
  const discountLabel = (input.discountLabel || "").trim().slice(0, 48) || (code ? "Cupom Ativo" : "Oferta Oficial");
  const rawAff = (input.affiliateUrl || "").trim();
  const safeAffiliateUrl = isAllowedAffiliateUrl(rawAff) ? rawAff : getDefaultStoreCouponUrl(store);
  const rawOrig = (input.originalUrl || "").trim();
  const safeOriginalUrl = isAllowedAffiliateUrl(rawOrig) ? rawOrig : null;

  return {
    id: input.id?.trim() || buildCouponId(),
    code,
    store,
    title,
    discountLabel,
    minSpend: input.minSpend?.trim().slice(0, 80) || null,
    category: input.category?.trim().slice(0, 60) || "Geral",
    rules: input.rules?.trim().slice(0, 260) || null,
    affiliateUrl: safeAffiliateUrl,
    originalUrl: safeOriginalUrl,
    expiresAt: parseIsoDateOrNull(input.expiresAt),
    source: input.source ?? "manual",
    isFeatured: Boolean(input.isFeatured),
    active: input.active ?? true,
    usesCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function couponDedupKey(coupon: Pick<CouponItem, "store" | "code" | "title" | "affiliateUrl">): string {
  const normCode = normalizeCouponCode(coupon.code);
  if (normCode) {
    return `code:${coupon.store}:${normCode}`;
  }
  const normTitle = coupon.title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `link:${coupon.store}:${normTitle}`;
}

export function mergeCouponsImmutable(
  existing: readonly CouponItem[],
  incoming: readonly CouponItem[],
  nowIso: string = new Date().toISOString()
): { merged: CouponItem[]; addedCount: number; updatedCount: number } {
  const indexByKey = new Map<string, number>();
  const next: CouponItem[] = existing.map((item, idx) => {
    indexByKey.set(couponDedupKey(item), idx);
    return { ...item };
  });

  let addedCount = 0;
  let updatedCount = 0;

  for (const rawItem of incoming) {
    const normalized: CouponItem = {
      ...rawItem,
      code: normalizeCouponCode(rawItem.code),
      store: normalizeCouponStore(rawItem.store),
    };
    const key = couponDedupKey(normalized);
    const existingIdx = indexByKey.get(key);

    if (existingIdx !== undefined) {
      const prev = next[existingIdx];
      next[existingIdx] = {
        ...prev,
        ...normalized,
        id: prev.id,
        usesCount: prev.usesCount,
        createdAt: prev.createdAt,
        updatedAt: nowIso,
        isFeatured: normalized.isFeatured ?? prev.isFeatured,
      };
      updatedCount++;
    } else {
      indexByKey.set(key, next.length);
      next.push({
        ...normalized,
        createdAt: normalized.createdAt || nowIso,
        updatedAt: nowIso,
      });
      addedCount++;
    }
  }

  return { merged: next, addedCount, updatedCount };
}
