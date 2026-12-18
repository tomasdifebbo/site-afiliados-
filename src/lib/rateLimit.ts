export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_LIMIT = 5;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const MAX_STORE_ENTRIES = 10_000;

const store = new Map<string, RateLimitEntry>();
let lastPrunedAt = 0;

function pruneExpiredEntries(now: number): void {
  if (now - lastPrunedAt < 60_000 && store.size < MAX_STORE_ENTRIES) {
    return;
  }
  lastPrunedAt = now;
  for (const [key, entry] of store.entries()) {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  }
}

/**
 * Fixed-window in-memory rate limiter with periodic cleanup.
 * Returns whether the request is allowed along with remaining quota and retry delay.
 */
export function checkRateLimit(
  key: string,
  limit: number = DEFAULT_LIMIT,
  windowMs: number = DEFAULT_WINDOW_MS,
  now: number = Date.now()
): RateLimitResult {
  pruneExpiredEntries(now);

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    store.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  const nextCount = existing.count + 1;
  store.set(key, { count: nextCount, resetAt: existing.resetAt });
  return {
    allowed: true,
    remaining: Math.max(0, limit - nextCount),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

/** Resets the in-memory store (intended for tests) */
export function resetRateLimitStore(): void {
  store.clear();
  lastPrunedAt = 0;
}
