import { describe, it, expect } from "vitest";
import {
  normalizeCouponCode,
  isCouponExpired,
  filterActiveCoupons,
  mergeCouponsImmutable,
  sanitizeCouponInput,
  type CouponItem,
} from "../coupons";

function makeCoupon(overrides: Partial<CouponItem> = {}): CouponItem {
  return {
    id: "cpn_1",
    code: "F1MD012",
    store: "shopee",
    title: "R$ 20 OFF em compras selecionadas",
    discountLabel: "R$ 20 OFF",
    minSpend: "Acima de R$ 99",
    category: "Geral",
    rules: "Válido no app",
    affiliateUrl: "https://s.shopee.com.br/abc123",
    originalUrl: "https://shopee.com.br/m/cupom-de-desconto",
    expiresAt: null,
    source: "whatsapp",
    isFeatured: false,
    active: true,
    usesCount: 0,
    createdAt: "2026-12-12T15:00:00.000Z",
    updatedAt: "2026-12-12T15:00:00.000Z",
    ...overrides,
  };
}

describe("coupons domain helpers", () => {
  it("normalizes coupon codes to uppercase alphanumeric", () => {
    expect(normalizeCouponCode("  f1md012  ")).toBe("F1MD012");
    expect(normalizeCouponCode("NATAL-10!")).toBe("NATAL-10");
    expect(normalizeCouponCode("   ")).toBeNull();
    expect(normalizeCouponCode(null)).toBeNull();
  });

  it("detects expired coupons accurately", () => {
    const now = Date.parse("2026-12-12T18:00:00.000Z");
    expect(isCouponExpired(makeCoupon({ expiresAt: "2026-12-12T17:59:59.000Z" }), now)).toBe(true);
    expect(isCouponExpired(makeCoupon({ expiresAt: "2026-12-12T23:59:59.000Z" }), now)).toBe(false);
    expect(isCouponExpired(makeCoupon({ expiresAt: null }), now)).toBe(false);
  });

  it("filters active non-expired coupons and prioritizes featured + coded coupons", () => {
    const now = Date.parse("2026-12-12T18:00:00.000Z");
    const items: CouponItem[] = [
      makeCoupon({ id: "expired", code: "OLD10", expiresAt: "2026-12-10T00:00:00.000Z" }),
      makeCoupon({ id: "inactive", code: "OFF10", active: false }),
      makeCoupon({ id: "campaign", code: null, isFeatured: false, createdAt: "2026-12-12T17:00:00.000Z" }),
      makeCoupon({ id: "coded", code: "SHOPEE15", isFeatured: false, createdAt: "2026-12-12T16:00:00.000Z" }),
      makeCoupon({ id: "featured", code: "VIP20", isFeatured: true, createdAt: "2026-12-12T15:00:00.000Z" }),
    ];

    const result = filterActiveCoupons(items, now);
    expect(result.map((c) => c.id)).toEqual(["featured", "coded", "campaign"]);
  });

  it("deduplicates by store + code without mutating the original array", () => {
    const existing: CouponItem[] = [
      makeCoupon({ id: "cpn_existing", code: "F1MD012", store: "shopee", usesCount: 14, title: "Antigo" }),
    ];
    const snapshot = JSON.stringify(existing);

    const { merged, addedCount, updatedCount } = mergeCouponsImmutable(existing, [
      makeCoupon({ id: "cpn_new_dup", code: "f1md012", store: "shopee", title: "Atualizado", usesCount: 0 }),
      makeCoupon({ id: "cpn_ml", code: "MELI20", store: "mercadolivre", affiliateUrl: "https://www.mercadolivre.com.br/cupons" }),
    ]);

    expect(JSON.stringify(existing)).toBe(snapshot);
    expect(addedCount).toBe(1);
    expect(updatedCount).toBe(1);
    expect(merged).toHaveLength(2);
    const updated = merged.find((c) => c.code === "F1MD012");
    expect(updated?.id).toBe("cpn_existing");
    expect(updated?.usesCount).toBe(14);
    expect(updated?.title).toBe("Atualizado");
  });

  it("rejects non-affiliate malicious URLs in sanitizeCouponInput", () => {
    const safe = sanitizeCouponInput({
      store: "shopee",
      title: "Cupom teste",
      discountLabel: "10% OFF",
      code: "TEST10",
      affiliateUrl: "javascript:alert(1)",
      source: "manual",
    });

    expect(safe.affiliateUrl.startsWith("https://")).toBe(true);
    expect(safe.affiliateUrl).toContain("shopee.com.br");
  });
});
