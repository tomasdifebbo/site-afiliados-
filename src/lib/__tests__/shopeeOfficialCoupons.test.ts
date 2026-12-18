import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../shopee", () => ({
  generateShortLink: vi.fn(async (url: string) => {
    if (url.includes("frete-gratis")) return "https://s.shopee.com.br/frete123";
    if (url.includes("cupons-diarios")) return "https://s.shopee.com.br/diarios123";
    return "https://s.shopee.com.br/cupom123";
  }),
}));

import { buildOfficialApiCoupons } from "../shopeeOfficialCoupons";

describe("buildOfficialApiCoupons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("generates verified active Shopee BR and Mercado Livre official coupon pages without legacy /m/cupom-de-desconto or -cat. links", async () => {
    const res = await buildOfficialApiCoupons();
    expect(res.officialPagesCount).toBe(4);
    expect(res.coupons.length).toBe(4);

    for (const c of res.coupons) {
      expect(c.affiliateUrl?.startsWith("https://")).toBe(true);
      expect(c.originalUrl || "").not.toContain("cupom-de-desconto");
      expect(c.originalUrl || "").not.toContain("-cat.");
    }

    const diarios = res.coupons.find((c) => c.originalUrl?.includes("cupons-diarios"));
    expect(diarios?.affiliateUrl).toBe("https://s.shopee.com.br/diarios123");

    const ml = res.coupons.find((c) => c.store === "mercadolivre");
    expect(ml?.originalUrl).toBe("https://www.mercadolivre.com.br/ofertas");
  });
});
