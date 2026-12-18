import { describe, it, expect } from "vitest";
import {
  inferShopCategory,
  mergeCouponShopsImmutable,
  sanitizeCouponShopInput,
  toPublicCouponShop,
  sortPublicCouponShops,
  selectTopSearchedCouponShops,
  type CouponShopItem,
} from "../couponShops";

function makeShop(overrides: Partial<CouponShopItem> = {}): CouponShopItem {
  return {
    id: "shop_1226120317",
    shopId: "1226120317",
    shopName: "Mobly",
    imageUrl: "https://cf.shopee.com.br/file/mobly.png",
    ratingStar: 4.8,
    isOfficialMall: true,
    isPreferred: false,
    commissionRate: 0.15,
    affiliateUrl: "https://s.shopee.com.br/9V3lPLlk3R",
    originalUrl: "https://shopee.com.br/shop/1226120317",
    couponCode: null,
    voucherSummary: "Cupons de Loja + Seguidor na Shopee",
    voucherBadges: ["Loja Oficial Mall", "Cupons na Loja"],
    category: "Casa & Cozinha",
    isFeatured: false,
    active: true,
    clicksCount: 0,
    createdAt: "2026-12-12T17:00:00.000Z",
    updatedAt: "2026-12-12T17:00:00.000Z",
    ...overrides,
  };
}

describe("couponShops domain", () => {
  it("infers shopper-friendly Portuguese categories from store names", () => {
    expect(inferShopCategory("EuroHome Oficial")).toBe("Casa & Cozinha");
    expect(inferShopCategory("Sawary Jeans Oficial")).toBe("Moda & Calçados");
    expect(inferShopCategory("Yasmin Beauty")).toBe("Beleza & Saúde");
    expect(inferShopCategory("Iplace®")).toBe("Eletrônicos & Tech");
    expect(inferShopCategory("Topper")).toBe("Esportes & Lazer");
  });

  it("strips internal commissionRate in toPublicCouponShop", () => {
    const pub = toPublicCouponShop(makeShop({ commissionRate: 0.36 }));
    expect("commissionRate" in pub).toBe(false);
    expect(pub.shopName).toBe("Mobly");
    expect(pub.isOfficialMall).toBe(true);
  });

  it("preserves custom couponCode, voucherSummary and clicksCount when refreshing from API", () => {
    const existing = [
      makeShop({
        shopId: "1226120317",
        couponCode: "MOBLY10",
        voucherSummary: "R$ 30 OFF acima de R$ 299",
        clicksCount: 19,
        isFeatured: true,
      }),
    ];
    const snapshot = JSON.stringify(existing);

    const incoming = [
      sanitizeCouponShopInput({
        shopId: "1226120317",
        shopName: "Mobly",
        affiliateUrl: "https://s.shopee.com.br/newlink",
        commissionRate: 0.18,
        ratingStar: 4.9,
        isOfficialMall: true,
      }),
    ];

    const { merged, addedCount, updatedCount } = mergeCouponShopsImmutable(existing, incoming);
    expect(JSON.stringify(existing)).toBe(snapshot);
    expect(addedCount).toBe(0);
    expect(updatedCount).toBe(1);
    expect(merged[0].couponCode).toBe("MOBLY10");
    expect(merged[0].voucherSummary).toBe("R$ 30 OFF acima de R$ 299");
    expect(merged[0].clicksCount).toBe(19);
    expect(merged[0].affiliateUrl).toBe("https://s.shopee.com.br/newlink");
    expect(merged[0].commissionRate).toBe(0.18);
  });

  it("sorts shops prioritizing coded coupons, featured, and official Mall brands", () => {
    const shops = [
      makeShop({ shopId: "1", isOfficialMall: false, isFeatured: false, couponCode: null, ratingStar: 4.8 }),
      makeShop({ shopId: "2", isOfficialMall: true, isFeatured: false, couponCode: null, ratingStar: 4.9 }),
      makeShop({ shopId: "3", isOfficialMall: true, isFeatured: true, couponCode: null, ratingStar: 4.8 }),
      makeShop({ shopId: "4", isOfficialMall: false, isFeatured: false, couponCode: "LOJA15", ratingStar: 4.7 }),
    ];

    const sorted = sortPublicCouponShops(shops);
    expect(sorted.map((s) => s.shopId)).toEqual(["4", "3", "2", "1"]);
  });

  it("selectTopSearchedCouponShops returns at most 5 stores ranked by clicks and official tiebreakers without mutating input", () => {
    const shops = [
      makeShop({ shopId: "s1", clicksCount: 2, isOfficialMall: true, isFeatured: false, ratingStar: 4.8 }),
      makeShop({ shopId: "s2", clicksCount: 45, isOfficialMall: false, isFeatured: false, ratingStar: 4.7 }),
      makeShop({ shopId: "s3", clicksCount: 18, isOfficialMall: true, isFeatured: true, ratingStar: 4.9 }),
      makeShop({ shopId: "s4", clicksCount: 18, isOfficialMall: true, isFeatured: false, ratingStar: 5.0 }),
      makeShop({ shopId: "s5", clicksCount: 0, isOfficialMall: true, isFeatured: true, featuredProductImage: "https://img/p.jpg", ratingStar: 4.9 }),
      makeShop({ shopId: "s6", clicksCount: 0, isOfficialMall: false, isFeatured: false, ratingStar: 4.6 }),
      makeShop({ shopId: "s7", clicksCount: 0, isOfficialMall: true, isFeatured: false, featuredProductImage: null, ratingStar: 4.9 }),
    ];
    const snapshot = JSON.stringify(shops);

    const top5 = selectTopSearchedCouponShops(shops);
    expect(JSON.stringify(shops)).toBe(snapshot);
    expect(top5).toHaveLength(5);
    expect(top5.map((s) => s.shopId)).toEqual(["s2", "s3", "s4", "s1", "s5"]);
  });
});
