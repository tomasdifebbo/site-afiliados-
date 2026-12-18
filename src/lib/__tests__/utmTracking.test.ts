import { describe, it, expect } from "vitest";
import { applyUtmEventImmutable, normalizeUtmBucket, type UtmStatsSnapshot } from "../utmTracking";

describe("utmTracking", () => {
  it("normalizes YouTube paid vs organic vs bio vs community UTM sources", () => {
    expect(normalizeUtmBucket("yt_promo")).toBe("yt_promo");
    expect(normalizeUtmBucket("yt_community")).toBe("yt_community");
    expect(normalizeUtmBucket("yt_bio")).toBe("yt_bio");
    expect(normalizeUtmBucket("yt_video")).toBe("yt_video");
    expect(normalizeUtmBucket("yt_short")).toBe("yt_short");
    expect(normalizeUtmBucket(null, "https://www.youtube.com/watch?v=abc")).toBe("youtube_organic");
    expect(normalizeUtmBucket(null, "https://www.google.com/")).toBe("direct");
  });

  it("increments visits and affiliate clicks immutably per bucket", () => {
    const initial: UtmStatsSnapshot = {
      version: 1,
      updatedAt: "2026-12-12T18:00:00.000Z",
      buckets: {},
      recent: [],
    };
    const snap = JSON.stringify(initial);

    const step1 = applyUtmEventImmutable(initial, {
      source: "yt_promo",
      type: "visit",
      label: "/lojas-com-cupom",
    });
    const step2 = applyUtmEventImmutable(step1, {
      source: "yt_promo",
      type: "store_click",
      label: "Funko Oficial",
    });

    expect(JSON.stringify(initial)).toBe(snap);
    expect(step2.buckets.yt_promo?.visits).toBe(1);
    expect(step2.buckets.yt_promo?.storeClicks).toBe(1);
    expect(step2.buckets.yt_promo?.productClicks).toBe(0);
    expect(step2.recent).toHaveLength(2);
  });
});
