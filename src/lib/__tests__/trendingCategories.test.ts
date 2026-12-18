import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  clearTrendingCategoriesCache,
  getWeeklyTrendingShopeeCategories,
  LocalCategoryInput,
} from "@/lib/trendingCategories";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_LOCALS: LocalCategoryInput[] = [
  { id: "1", name: "Calçados Masculinos", slug: "calcados-masculinos", productCount: 1292, thumbUrl: "https://img/1.jpg", topSalesSum: 1000, weeklyClicks: 2 },
  { id: "2", name: "Moda Feminina", slug: "moda-feminina", productCount: 1181, thumbUrl: "https://img/2.jpg", topSalesSum: 900, weeklyClicks: 3 },
  { id: "3", name: "Beleza & Cuidados", slug: "beleza---cuidados", productCount: 551, thumbUrl: "https://img/3.jpg", topSalesSum: 500, weeklyClicks: 1 },
  { id: "4", name: "Casa & Eletro", slug: "casa---eletro", productCount: 405, thumbUrl: "https://img/4.jpg", topSalesSum: 400, weeklyClicks: 1 },
  { id: "5", name: "Celulares & Gadgets", slug: "celulares---gadgets", productCount: 642, thumbUrl: "https://img/5.jpg", topSalesSum: 700, weeklyClicks: 5 },
  { id: "6", name: "Delivery", slug: "delivery", productCount: 293, thumbUrl: "https://img/6.jpg", topSalesSum: 100, weeklyClicks: 0 },
];

describe("getWeeklyTrendingShopeeCategories", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearTrendingCategoriesCache();
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("prioriza a ordem ao vivo das categorias em alta na Shopee e ignora genéricas", async () => {
    global.fetch = vi.fn(async () =>
      jsonResponse({
        data: {
          sessions: [
            {
              promotionid: 123,
              is_ongoing: true,
              categories: [
                { catid: 0, catname: "Mais Populares" },
                { catid: 89, catname: "Lojas Oficiais" },
                { catid: 11, catname: "Beleza e Cuidado Pessoal" },
                { catid: 20, catname: "Casa e Cozinha" },
                { catid: 47, catname: "Celulares e Dispositivos" },
                { catid: 3, catname: "Moda Feminina" },
              ],
            },
          ],
        },
      })
    ) as unknown as typeof fetch;

    const result = await getWeeklyTrendingShopeeCategories(SAMPLE_LOCALS, 5);

    expect(result.isLiveFromShopee).toBe(true);
    expect(result.items).toHaveLength(5);
    expect(result.items[0].slug).toBe("beleza---cuidados");
    expect(result.items[0].rank).toBe(1);
    expect(result.items[1].slug).toBe("casa---eletro");
    expect(result.items[2].slug).toBe("celulares---gadgets");
    expect(result.items[3].slug).toBe("moda-feminina");
  });

  it("faz fallback gracioso por cliques semanais e vendas quando a Shopee falha", async () => {
    global.fetch = vi.fn(async () => jsonResponse({ error: "forbidden" }, 403)) as unknown as typeof fetch;

    const result = await getWeeklyTrendingShopeeCategories(SAMPLE_LOCALS, 4);

    expect(result.isLiveFromShopee).toBe(false);
    expect(result.items).toHaveLength(4);
    // Celulares & Gadgets tem mais cliques semanais (5) e altas vendas
    expect(result.items[0].slug).toBe("celulares---gadgets");
    expect(result.items[0].rank).toBe(1);
  });
});
