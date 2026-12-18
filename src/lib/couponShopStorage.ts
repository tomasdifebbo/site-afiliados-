import { put, get } from "@vercel/blob";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import {
  mergeCouponShopsImmutable,
  sanitizeCouponShopInput,
  sortPublicCouponShops,
  toPublicCouponShop,
  type CouponShopInput,
  type CouponShopItem,
  type PublicCouponShopItem,
} from "./couponShops";
import { isCouponCloudStorageConfigured } from "./couponStorage";

const SHOPS_BLOB_PATH = "achadinhos-cupons/shops.json";
const LOCAL_SHOPS_PATH = path.resolve(process.cwd(), "data", "coupon-shops.json");
const CACHE_TTL_MS = 20_000;

interface ShopsStoreEnvelope {
  version: 1;
  updatedAt: string;
  shops: CouponShopItem[];
}

let shopsMemoryCache: { shops: CouponShopItem[]; expiresAt: number } | null = null;

function parseEnvelope(raw: unknown): CouponShopItem[] {
  if (Array.isArray(raw)) return raw as CouponShopItem[];
  if (raw && typeof raw === "object" && Array.isArray((raw as ShopsStoreEnvelope).shops)) {
    return (raw as ShopsStoreEnvelope).shops;
  }
  return [];
}

function readLocalShops(): CouponShopItem[] {
  try {
    if (!existsSync(LOCAL_SHOPS_PATH)) return [];
    const raw = readFileSync(LOCAL_SHOPS_PATH, "utf-8");
    return parseEnvelope(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalShops(shops: CouponShopItem[], updatedAt: string): void {
  try {
    const dir = path.dirname(LOCAL_SHOPS_PATH);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const envelope: ShopsStoreEnvelope = { version: 1, updatedAt, shops };
    writeFileSync(LOCAL_SHOPS_PATH, JSON.stringify(envelope, null, 2), "utf-8");
  } catch {
    // Em ambiente serverless read-only (Vercel), ignora escrita local quando Blob já salvou
  }
}

async function readCloudShopsOrigin(options?: { useCache?: boolean }): Promise<CouponShopItem[]> {
  const result = await get(SHOPS_BLOB_PATH, {
    access: "public",
    useCache: options?.useCache ?? false,
  });
  if (!result || result.statusCode !== 200 || !result.stream) {
    return [];
  }
  const text = await new Response(result.stream).text();
  if (!text.trim()) return [];
  return parseEnvelope(JSON.parse(text));
}

async function writeCloudShops(shops: CouponShopItem[], updatedAt: string): Promise<boolean> {
  if (!isCouponCloudStorageConfigured()) return false;
  const envelope: ShopsStoreEnvelope = { version: 1, updatedAt, shops };
  await put(SHOPS_BLOB_PATH, JSON.stringify(envelope, null, 2), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 0,
  });
  return true;
}

async function loadShopsForMutation(): Promise<CouponShopItem[]> {
  if (isCouponCloudStorageConfigured()) {
    return readCloudShopsOrigin({ useCache: false });
  }
  return readLocalShops();
}

export async function listAllCouponShops(options?: { bypassCache?: boolean }): Promise<CouponShopItem[]> {
  if (!options?.bypassCache && shopsMemoryCache && shopsMemoryCache.expiresAt > Date.now()) {
    return shopsMemoryCache.shops;
  }

  let shops: CouponShopItem[] = [];
  if (isCouponCloudStorageConfigured()) {
    try {
      shops = await readCloudShopsOrigin({ useCache: !options?.bypassCache });
    } catch (err: any) {
      console.warn("[couponShopStorage] Falha ao ler Vercel Blob:", err?.message);
      shops = shopsMemoryCache?.shops ?? readLocalShops();
    }
  } else {
    shops = readLocalShops();
  }

  shopsMemoryCache = { shops, expiresAt: Date.now() + CACHE_TTL_MS };
  return shops;
}

export async function listPublicCouponShops(): Promise<PublicCouponShopItem[]> {
  const all = await listAllCouponShops();
  const active = all.filter((s) => s.active);
  return sortPublicCouponShops(active).map(toPublicCouponShop);
}

export async function saveAllCouponShops(shops: CouponShopItem[]): Promise<CouponShopItem[]> {
  const updatedAt = new Date().toISOString();
  const savedCloud = await writeCloudShops(shops, updatedAt);
  writeLocalShops(shops, updatedAt);

  if (!savedCloud && process.env.VERCEL) {
    throw new Error("BLOB_READ_WRITE_TOKEN não configurado para salvar lojas em produção.");
  }

  shopsMemoryCache = { shops, expiresAt: Date.now() + CACHE_TTL_MS };
  return shops;
}

export async function upsertCouponShops(
  inputs: readonly CouponShopInput[]
): Promise<{ shops: CouponShopItem[]; addedCount: number; updatedCount: number }> {
  const existing = await loadShopsForMutation();
  const nowIso = new Date().toISOString();
  const sanitized = inputs.map((item) => sanitizeCouponShopInput(item, nowIso));
  const { merged, addedCount, updatedCount } = mergeCouponShopsImmutable(existing, sanitized, nowIso);
  await saveAllCouponShops(merged);
  return { shops: merged, addedCount, updatedCount };
}

export async function updateCouponShopByShopId(
  shopId: string,
  patch: Partial<Omit<CouponShopItem, "id" | "shopId" | "createdAt">>
): Promise<CouponShopItem | null> {
  const existing = await loadShopsForMutation();
  const idx = existing.findIndex((s) => s.shopId === shopId || s.id === shopId);
  if (idx === -1) return null;

  const current = existing[idx];
  const mergedInput = sanitizeCouponShopInput(
    {
      shopId: current.shopId,
      shopName: patch.shopName ?? current.shopName,
      imageUrl: patch.imageUrl ?? current.imageUrl,
      featuredProductImage:
        patch.featuredProductImage !== undefined
          ? patch.featuredProductImage
          : current.featuredProductImage,
      featuredProductName:
        patch.featuredProductName !== undefined
          ? patch.featuredProductName
          : current.featuredProductName,
      featuredProductPrice:
        patch.featuredProductPrice !== undefined
          ? patch.featuredProductPrice
          : current.featuredProductPrice,
      featuredProductDiscount:
        patch.featuredProductDiscount !== undefined
          ? patch.featuredProductDiscount
          : current.featuredProductDiscount,
      ratingStar: patch.ratingStar ?? current.ratingStar,
      isOfficialMall: patch.isOfficialMall ?? current.isOfficialMall,
      isPreferred: patch.isPreferred ?? current.isPreferred,
      commissionRate: patch.commissionRate ?? current.commissionRate,
      affiliateUrl: patch.affiliateUrl ?? current.affiliateUrl,
      originalUrl: patch.originalUrl ?? current.originalUrl,
      couponCode: patch.couponCode !== undefined ? patch.couponCode : current.couponCode,
      voucherSummary: patch.voucherSummary ?? current.voucherSummary,
      voucherBadges: patch.voucherBadges ?? current.voucherBadges,
      category: patch.category ?? current.category,
      isFeatured: patch.isFeatured ?? current.isFeatured,
      active: patch.active ?? current.active,
    },
    current.createdAt
  );

  const updated: CouponShopItem = {
    ...mergedInput,
    clicksCount: typeof patch.clicksCount === "number" ? patch.clicksCount : current.clicksCount,
    createdAt: current.createdAt,
    updatedAt: new Date().toISOString(),
  };

  const next = existing.map((item, i) => (i === idx ? updated : item));
  await saveAllCouponShops(next);
  return updated;
}

export async function deleteCouponShopByShopId(shopId: string): Promise<boolean> {
  const existing = await loadShopsForMutation();
  const next = existing.filter((s) => s.shopId !== shopId && s.id !== shopId);
  if (next.length === existing.length) return false;
  await saveAllCouponShops(next);
  return true;
}

export async function incrementCouponShopClick(shopId: string): Promise<CouponShopItem | null> {
  const existing = await loadShopsForMutation();
  const target = existing.find((s) => s.shopId === shopId || s.id === shopId);
  if (!target) return null;
  const updated: CouponShopItem = {
    ...target,
    clicksCount: (target.clicksCount || 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  const next = existing.map((s) => (s.shopId === target.shopId ? updated : s));
  await saveAllCouponShops(next);
  return updated;
}
