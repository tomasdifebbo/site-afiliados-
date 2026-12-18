import { describe, it, expect } from "vitest";
import { getShopeeBookmarkletCode } from "../shopeeBookmarklet";

describe("shopeeBookmarklet", () => {
  it("generates syntactically valid JavaScript bookmarklet with modal, Shadow DOM, React Fiber and live observer support", () => {
    const bm = getShopeeBookmarkletCode("https://achadinhos-do-dia-seven.vercel.app");
    expect(bm.startsWith("javascript:")).toBe(true);

    const decodedJs = decodeURIComponent(bm.slice("javascript:".length));
    expect(() => new Function(decodedJs)).not.toThrow();

    expect(decodedJs).toContain('[role="dialog"]');
    expect(decodedJs).toContain("shadowRoot");
    expect(decodedJs).toContain("__reactFiber$");
    expect(decodedJs).toContain("__reactProps$");
    expect(decodedJs).toContain("PerformanceObserver");
    expect(decodedJs).toContain("MutationObserver");
    expect(decodedJs).toContain("credentials: 'include'");
    expect(decodedJs).toContain("rescan-harvester-btn");
    expect(decodedJs).toContain("download-btn-");
    expect(decodedJs).toContain("send-local-btn-");
    expect(decodedJs).toContain("/api/admin/video/from-bookmarklet");
    expect(decodedJs).toContain("https://achadinhos-do-dia-seven.vercel.app");
  });
});
