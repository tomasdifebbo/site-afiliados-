import { describe, it, expect } from "vitest";
import {
  decodeShopImportHash,
  getShopeeShopCouponBookmarkletCode,
} from "../shopeeShopCouponBookmarklet";

describe("shopeeShopCouponBookmarklet", () => {
  it("generates syntactically valid JavaScript bookmarklet targeting production and localhost", () => {
    const bm = getShopeeShopCouponBookmarkletCode("https://achadinhos-do-dia-seven.vercel.app");
    expect(bm.startsWith("javascript:")).toBe(true);
    const js = decodeURIComponent(bm.slice("javascript:".length));
    expect(() => new Function(js)).not.toThrow();
    expect(js).toContain("https://achadinhos-do-dia-seven.vercel.app/admin/cupons?tab=lojas");
    expect(js).toContain("http://localhost:3000/admin/cupons?tab=lojas");
  });

  it("decodes base64url #shop=... payload safely", () => {
    const payload = {
      shopId: "1226120317",
      shopName: "Mobly",
      imageUrl: "https://cf.shopee.com.br/file/mobly.png",
      couponCode: "MOBLY15",
      voucherSummary: "Cupons ativos na loja: R$ 20 OFF · 10% OFF",
      voucherBadges: ["R$ 20 OFF", "10% OFF"],
    };
    const encoded = Buffer.from(JSON.stringify(payload), "utf-8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const decoded = decodeShopImportHash(`#shop=${encoded}`);
    expect(decoded).toEqual(payload);
  });
});
