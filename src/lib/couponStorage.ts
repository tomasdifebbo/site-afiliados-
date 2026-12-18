import { put, get } from "@vercel/blob";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import {
  filterActiveCoupons,
  mergeCouponsImmutable,
  sanitizeCouponInput,
  type CouponInput,
  type CouponItem,
  type CouponStore,
} from "./coupons";

const COUPONS_BLOB_PATH = "achadinhos-cupons/coupons.json";
const LOCAL_COUPONS_PATH = path.resolve(process.cwd(), "data", "coupons.json");
const CACHE_TTL_MS = 15_000;

interface CouponsStoreEnvelope {
  version: 1;
  updatedAt: string;
  coupons: CouponItem[];
}

let memoryCache: { coupons: CouponItem[]; expiresAt: number } | null = null;

export function isCouponCloudStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export function clearCouponsCache(): void {
  memoryCache = null;
}

function parseEnvelope(raw: unknown): CouponItem[] {
  if (Array.isArray(raw)) return raw as CouponItem[];
  if (raw && typeof raw === "object" && Array.isArray((raw as CouponsStoreEnvelope).coupons)) {
    return (raw as CouponsStoreEnvelope).coupons;
  }
  return [];
}

function readLocalCoupons(): CouponItem[] {
  try {
    if (!existsSync(LOCAL_COUPONS_PATH)) return [];
    const raw = readFileSync(LOCAL_COUPONS_PATH, "utf-8");
    return parseEnvelope(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalCoupons(coupons: CouponItem[], updatedAt: string): void {
  try {
    const dir = path.dirname(LOCAL_COUPONS_PATH);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const envelope: CouponsStoreEnvelope = { version: 1, updatedAt, coupons };
    writeFileSync(LOCAL_COUPONS_PATH, JSON.stringify(envelope, null, 2), "utf-8");
  } catch {
    // Em ambiente serverless read-only (Vercel), ignorar falha local quando Blob já salvou.
  }
}

async function readCloudCouponsOrigin(options?: { useCache?: boolean }): Promise<CouponItem[]> {
  const result = await get(COUPONS_BLOB_PATH, {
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

async function writeCloudCoupons(coupons: CouponItem[], updatedAt: string): Promise<boolean> {
  if (!isCouponCloudStorageConfigured()) return false;
  const envelope: CouponsStoreEnvelope = { version: 1, updatedAt, coupons };
  await put(COUPONS_BLOB_PATH, JSON.stringify(envelope, null, 2), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 0,
  });
  return true;
}

/**
 * Leitura para mutações: nunca faz fallback silencioso para disco local quando a nuvem está configurada,
 * evitando sobrescrever dados de produção com um array vazio em caso de falha transitória de rede.
 */
async function loadCouponsForMutation(): Promise<CouponItem[]> {
  if (isCouponCloudStorageConfigured()) {
    return readCloudCouponsOrigin({ useCache: false });
  }
  return readLocalCoupons();
}

export async function listAllCoupons(options?: { bypassCache?: boolean }): Promise<CouponItem[]> {
  if (!options?.bypassCache && memoryCache && memoryCache.expiresAt > Date.now()) {
    return memoryCache.coupons;
  }

  let coupons: CouponItem[] = [];
  if (isCouponCloudStorageConfigured()) {
    try {
      coupons = await readCloudCouponsOrigin({ useCache: !options?.bypassCache });
    } catch (err: any) {
      console.warn("[couponStorage] Falha ao ler Vercel Blob:", err?.message);
      coupons = memoryCache?.coupons ?? readLocalCoupons();
    }
  } else {
    coupons = readLocalCoupons();
  }

  memoryCache = {
    coupons,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  return coupons;
}

export async function listActiveCoupons(storeFilter?: CouponStore | "all"): Promise<CouponItem[]> {
  const all = await listAllCoupons();
  return filterActiveCoupons(all, Date.now(), storeFilter);
}

export async function saveAllCoupons(coupons: CouponItem[]): Promise<CouponItem[]> {
  const updatedAt = new Date().toISOString();
  const savedCloud = await writeCloudCoupons(coupons, updatedAt);
  writeLocalCoupons(coupons, updatedAt);

  if (!savedCloud && process.env.VERCEL) {
    throw new Error("BLOB_READ_WRITE_TOKEN não configurado para persistir cupons em produção.");
  }

  memoryCache = {
    coupons,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  return coupons;
}

export async function upsertCoupons(
  inputs: readonly CouponInput[]
): Promise<{ coupons: CouponItem[]; addedCount: number; updatedCount: number }> {
  const existing = await loadCouponsForMutation();
  const nowIso = new Date().toISOString();
  const sanitized = inputs.map((item) => sanitizeCouponInput(item, nowIso));
  const { merged, addedCount, updatedCount } = mergeCouponsImmutable(existing, sanitized, nowIso);
  await saveAllCoupons(merged);
  return { coupons: merged, addedCount, updatedCount };
}

export async function updateCouponById(
  id: string,
  patch: Partial<Omit<CouponItem, "id" | "createdAt">>
): Promise<CouponItem | null> {
  const existing = await loadCouponsForMutation();
  const idx = existing.findIndex((c) => c.id === id);
  if (idx === -1) return null;

  const current = existing[idx];
  const mergedInput = sanitizeCouponInput(
    {
      id: current.id,
      code: patch.code !== undefined ? patch.code : current.code,
      store: patch.store ?? current.store,
      title: patch.title ?? current.title,
      discountLabel: patch.discountLabel ?? current.discountLabel,
      minSpend: patch.minSpend !== undefined ? patch.minSpend : current.minSpend,
      category: patch.category !== undefined ? patch.category : current.category,
      rules: patch.rules !== undefined ? patch.rules : current.rules,
      affiliateUrl: patch.affiliateUrl ?? current.affiliateUrl,
      originalUrl: patch.originalUrl !== undefined ? patch.originalUrl : current.originalUrl,
      expiresAt: patch.expiresAt !== undefined ? patch.expiresAt : current.expiresAt,
      source: patch.source ?? current.source,
      isFeatured: patch.isFeatured !== undefined ? patch.isFeatured : current.isFeatured,
      active: patch.active !== undefined ? patch.active : current.active,
    },
    current.createdAt
  );

  const updated: CouponItem = {
    ...mergedInput,
    usesCount: typeof patch.usesCount === "number" ? patch.usesCount : current.usesCount,
    createdAt: current.createdAt,
    updatedAt: new Date().toISOString(),
  };

  const next = existing.map((item, i) => (i === idx ? updated : item));
  await saveAllCoupons(next);
  return updated;
}

export async function deleteCouponById(id: string): Promise<boolean> {
  const existing = await loadCouponsForMutation();
  const next = existing.filter((c) => c.id !== id);
  if (next.length === existing.length) return false;
  await saveAllCoupons(next);
  return true;
}

export async function removeExpiredCoupons(nowMs: number = Date.now()): Promise<{
  removedCount: number;
  total: number;
}> {
  const existing = await loadCouponsForMutation();
  const kept = existing.filter((c) => {
    if (!c.expiresAt) return true;
    const ts = Date.parse(c.expiresAt);
    return !Number.isFinite(ts) || ts > nowMs;
  });
  const removedCount = existing.length - kept.length;
  if (removedCount > 0) {
    await saveAllCoupons(kept);
  }
  return { removedCount, total: kept.length };
}

export async function incrementCouponUse(id: string): Promise<CouponItem | null> {
  const existing = await loadCouponsForMutation();
  const target = existing.find((c) => c.id === id);
  if (!target) return null;
  const updated: CouponItem = {
    ...target,
    usesCount: (target.usesCount || 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  const next = existing.map((c) => (c.id === id ? updated : c));
  await saveAllCoupons(next);
  return updated;
}
