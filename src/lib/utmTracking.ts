import { get, put } from "@vercel/blob";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { isCouponCloudStorageConfigured } from "./couponStorage";
import {
  UTM_COOKIE_NAME,
  UTM_LABELS,
  normalizeUtmBucket,
  type UtmBucket,
  type UtmRecentEvent,
  type UtmSourceCounters,
  type UtmStatsSnapshot,
} from "./utmShared";

export {
  UTM_COOKIE_NAME,
  UTM_LABELS,
  normalizeUtmBucket,
  type UtmBucket,
  type UtmRecentEvent,
  type UtmSourceCounters,
  type UtmStatsSnapshot,
};

const UTM_BLOB_PATH = "achadinhos-analytics/utm-stats.json";
const LOCAL_UTM_PATH = path.resolve(process.cwd(), "data", "utm-stats.json");

function emptyStats(): UtmStatsSnapshot {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    buckets: {},
    recent: [],
  };
}

function parseSnapshot(raw: unknown): UtmStatsSnapshot {
  if (raw && typeof raw === "object" && (raw as UtmStatsSnapshot).buckets) {
    const snap = raw as UtmStatsSnapshot;
    return {
      version: 1,
      updatedAt: snap.updatedAt || new Date().toISOString(),
      buckets: snap.buckets || {},
      recent: Array.isArray(snap.recent) ? snap.recent.slice(0, 20) : [],
    };
  }
  return emptyStats();
}

function readLocalStats(): UtmStatsSnapshot {
  try {
    if (!existsSync(LOCAL_UTM_PATH)) return emptyStats();
    return parseSnapshot(JSON.parse(readFileSync(LOCAL_UTM_PATH, "utf-8")));
  } catch {
    return emptyStats();
  }
}

function writeLocalStats(snapshot: UtmStatsSnapshot): void {
  try {
    const dir = path.dirname(LOCAL_UTM_PATH);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(LOCAL_UTM_PATH, JSON.stringify(snapshot, null, 2), "utf-8");
  } catch {
    // ambiente read-only na Vercel
  }
}

async function readCloudStats(): Promise<UtmStatsSnapshot> {
  const res = await get(UTM_BLOB_PATH, { access: "public", useCache: false });
  if (!res || res.statusCode !== 200 || !res.stream) return emptyStats();
  const txt = await new Response(res.stream).text();
  if (!txt.trim()) return emptyStats();
  return parseSnapshot(JSON.parse(txt));
}

async function writeCloudStats(snapshot: UtmStatsSnapshot): Promise<boolean> {
  if (!isCouponCloudStorageConfigured()) return false;
  await put(UTM_BLOB_PATH, JSON.stringify(snapshot, null, 2), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 0,
  });
  return true;
}

export function applyUtmEventImmutable(
  current: UtmStatsSnapshot,
  event: { source: UtmBucket; type: "visit" | "product_click" | "store_click"; label?: string },
  nowIso: string = new Date().toISOString()
): UtmStatsSnapshot {
  const prevBucket = current.buckets[event.source] || {
    visits: 0,
    productClicks: 0,
    storeClicks: 0,
    lastSeenAt: nowIso,
  };

  const nextBucket: UtmSourceCounters = {
    visits: prevBucket.visits + (event.type === "visit" ? 1 : 0),
    productClicks: prevBucket.productClicks + (event.type === "product_click" ? 1 : 0),
    storeClicks: prevBucket.storeClicks + (event.type === "store_click" ? 1 : 0),
    lastSeenAt: nowIso,
  };

  const nextRecent: UtmRecentEvent[] = [
    {
      at: nowIso,
      source: event.source,
      type: event.type,
      label: event.label ? event.label.slice(0, 80) : undefined,
    },
    ...current.recent,
  ].slice(0, 20);

  return {
    version: 1,
    updatedAt: nowIso,
    buckets: {
      ...current.buckets,
      [event.source]: nextBucket,
    },
    recent: nextRecent,
  };
}

export async function getUtmStats(): Promise<UtmStatsSnapshot> {
  if (isCouponCloudStorageConfigured()) {
    try {
      return await readCloudStats();
    } catch {
      return readLocalStats();
    }
  }
  return readLocalStats();
}

export async function recordUtmEvent(event: {
  source: UtmBucket;
  type: "visit" | "product_click" | "store_click";
  label?: string;
}): Promise<UtmStatsSnapshot> {
  const current = isCouponCloudStorageConfigured()
    ? await readCloudStats()
    : readLocalStats();
  const next = applyUtmEventImmutable(current, event);
  await writeCloudStats(next);
  writeLocalStats(next);
  return next;
}

export async function resetUtmStats(): Promise<UtmStatsSnapshot> {
  const fresh = emptyStats();
  await writeCloudStats(fresh);
  writeLocalStats(fresh);
  return fresh;
}
