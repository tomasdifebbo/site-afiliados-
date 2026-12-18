import { describe, it, expect } from "vitest";
import {
  formatCleanProductTitle,
  classifySearchProduct,
  deduplicateSearchResults,
} from "@/lib/searchRelevance";

describe("searchRelevance", () => {
  it("cleans uppercase promotional noise while preserving technical acronyms", () => {
    const raw = "[PRONTA ENTREGA] FONE DE OUVIDO BLUETOOTH LED RGB 64GB USB!!!";
    const clean = formatCleanProductTitle(raw);
    expect(clean).not.toContain("[PRONTA ENTREGA]");
    expect(clean).not.toContain("!!!");
    expect(clean).toContain("LED");
    expect(clean).toContain("RGB");
    expect(clean).toContain("64GB");
    expect(clean).toContain("USB");
  });

  it("ranks main console higher than accessory when searching for a console", () => {
    const mainConsole = classifySearchProduct(
      "Console Nintendo Switch OLED 64GB Branco",
      "nintendo switch",
      1899,
      500,
      4.9
    );
    const accessory = classifySearchProduct(
      "Película Vidro Temperado Capa para Nintendo Switch",
      "nintendo switch",
      29.9,
      1200,
      4.9
    );

    expect(mainConsole.group).toBe("main");
    expect(accessory.group).toBe("accessory");
    expect(mainConsole.relevanceScore).toBeGreaterThan(accessory.relevanceScore);
    expect(mainConsole.isCrossPlatformMismatch).toBe(false);
  });

  it("flags cross-platform mismatches", () => {
    const res = classifySearchProduct("Console PlayStation 5 Slim 1TB", "nintendo switch", 3500, 100, 4.8);
    expect(res.isCrossPlatformMismatch).toBe(true);
    expect(res.relevanceScore).toBeLessThan(0);
  });

  it("pushes near-duplicate listings behind distinct products", () => {
    const items = [
      { id: 1, name: "Garrafa Térmica Inteligente LED 500ml Preto" },
      { id: 2, name: "Garrafa Térmica Inteligente LED 500ml Branco" },
      { id: 3, name: "Fone Bluetooth TWS Pro Cancelamento Ruído" },
    ];
    const deduped = deduplicateSearchResults(items);
    expect(deduped.map((i) => i.id)).toEqual([1, 3, 2]);
  });
});
