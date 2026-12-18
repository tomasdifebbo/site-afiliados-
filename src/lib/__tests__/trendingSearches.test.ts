import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearTrendingSearchesCache,
  extractCleanSearchTermFromProductTitle,
  getDailyTrendingSearches,
} from "../trendingSearches";

vi.mock("@/lib/shopee", () => ({
  searchProductOffers: vi.fn(),
}));

import { searchProductOffers } from "@/lib/shopee";

describe("extractCleanSearchTermFromProductTitle", () => {
  it("extrai termos comerciais limpos removendo ruido promocional e quantidades", () => {
    expect(
      extractCleanSearchTermFromProductTitle(
        "[ENVIO IMEDIATO] Parafusadeira Furadeira 48V Bateria 2 Velocidades Profissional"
      )
    ).toBe("Parafusadeira Furadeira 48V");

    expect(
      extractCleanSearchTermFromProductTitle(
        "Pisca Pisca Natal 100 LEDs 10 Metros 8 Funções Fio Transparente 110V ou 220V"
      )
    ).toBe("Pisca Pisca Natal");

    expect(
      extractCleanSearchTermFromProductTitle(
        "Air Fryer Oven Philco 11L 8 Funções Visor 1800W"
      )
    ).toBe("Air Fryer Oven");

    expect(
      extractCleanSearchTermFromProductTitle(
        "Parafusadeira Furadeira 1X Bateria 25V Nakasaki Sem Fio"
      )
    ).toBe("Parafusadeira Furadeira Bateria");
  });

  it("rejeita titulos spam com palavras repetidas", () => {
    expect(
      extractCleanSearchTermFromProductTitle(
        "Bebê bebê bebê macacão verão sem mangas bonito"
      )
    ).toBeNull();
  });
});

describe("getDailyTrendingSearches", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearTrendingSearchesCache();
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("retorna termos unicos combinando Shopee Open API + curadoria quando trending_search falha", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("blocked")) as any;
    vi.mocked(searchProductOffers).mockResolvedValue({
      nodes: [
        {
          itemId: "1",
          shopId: "1",
          productName: "Parafusadeira Furadeira 25V Nakasaki Kit Maleta",
          price: "99.90",
          imageUrl: "",
          productLink: "",
          offerLink: "",
          commissionRate: "0.1",
          commission: "0",
          sales: 5000,
          ratingStar: "4.9",
          shopName: "Loja",
        },
        {
          itemId: "2",
          shopId: "1",
          productName: "Chaleira Elétrica Inox 1.8L Promoção Original",
          price: "49.90",
          imageUrl: "",
          productLink: "",
          offerLink: "",
          commissionRate: "0.1",
          commission: "0",
          sales: 4000,
          ratingStar: "4.8",
          shopName: "Loja",
        },
      ] as any,
      pageInfo: { page: 1, limit: 40, hasNextPage: false },
    });

    const result = await getDailyTrendingSearches(12);
    expect(result.terms).toHaveLength(12);
    expect(result.source).toBe("shopee_top_sales");
    expect(result.terms[0].term).toBe("Parafusadeira Furadeira 25V");
    expect(result.terms[0].badge).toBe("hot");
    expect(result.terms[1].term).toBe("Chaleira Elétrica Inox");
    expect(result.updatedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("faz fallback gracioso para curadoria sazonal se ambas as fontes falharem", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("blocked")) as any;
    vi.mocked(searchProductOffers).mockRejectedValue(new Error("shopee down"));

    const result = await getDailyTrendingSearches(10);
    expect(result.terms).toHaveLength(10);
    expect(result.source).toBe("curated");

    // Verifica que a segunda chamada usa o cache diario
    const cached = await getDailyTrendingSearches(6);
    expect(cached.terms).toHaveLength(6);
    expect(searchProductOffers).toHaveBeenCalledTimes(1);
  });
});
