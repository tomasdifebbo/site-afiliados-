import { describe, it, expect } from "vitest";
import { normalizeClickDays, mergeProductsWithClickCounts } from "../mostClickedProducts";

describe("mostClickedProducts", () => {
  it("normalizes click period days cleanly to allowed options (7, 30, 90, 0)", () => {
    expect(normalizeClickDays(7)).toBe(7);
    expect(normalizeClickDays("30")).toBe(30);
    expect(normalizeClickDays("90")).toBe(90);
    expect(normalizeClickDays(0)).toBe(0);
    expect(normalizeClickDays("0")).toBe(0);
    expect(normalizeClickDays(15)).toBe(30);
    expect(normalizeClickDays(undefined)).toBe(30);
  });

  it("merges product records strictly preserving descending click rank order", () => {
    const grouped = [
      { productId: "p3", clicks: 9 },
      { productId: "p1", clicks: 3 },
      { productId: "p2", clicks: 2 },
    ];
    const products = [
      { id: "p1", name: "Cozedor de Ovos" },
      { id: "p2", name: "Esteira" },
      { id: "p3", name: "Guarda Roupa Portátil" },
    ];

    const merged = mergeProductsWithClickCounts(grouped, products);
    expect(merged.map((m) => `${m.id}:${m.clicks}`)).toEqual(["p3:9", "p1:3", "p2:2"]);
    expect(merged[0].name).toBe("Guarda Roupa Portátil");
  });
});
