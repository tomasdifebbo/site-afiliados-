import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { clearFlashDealsCache, loadLiveFlashDeals, sortFlashDealItems } from "@/lib/flashDealsService";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    product: {
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("loadLiveFlashDeals — cascata de 3 níveis", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearFlashDealsCache();
    vi.clearAllMocks();
    process.env.SHOPEE_APP_ID = "test-app-id";
    process.env.SHOPEE_APP_SECRET = "test-secret";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("Nível 1: carrega ofertas relâmpago ao vivo da Shopee v4 com categorias, timer e link /go-flash", async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v4/flash_sale/get_all_sessions")) {
        return jsonResponse({
          data: {
            sessions: [
              {
                promotionid: 529823198036134,
                start_time: 1796871600,
                end_time: 1796958000,
                is_ongoing: true,
                categories: [
                  { catid: 0, catname: "Mais Populares" },
                  { catid: 20, catname: "Casa e Cozinha" },
                ],
              },
            ],
          },
        });
      }
      if (url.includes("/api/v4/flash_sale/flash_sale_get_items")) {
        return jsonResponse({
          data: {
            items: [
              {
                itemid: 22492523275,
                shopid: 619779318,
                name: "Kit Vitamina C Payot",
                price: 17091000,
                price_before_discount: 23990000,
                raw_discount: 29,
                image: "br-11134207-img",
                historical_sold: 2254,
                is_shop_official: true,
                item_rating: { rating_star: 4.92 },
              },
              {
                itemid: 999888777,
                shopid: 111222333,
                name: "Fone Bluetooth TWS",
                price: 2990000,
                price_before_discount: 8990000,
                raw_discount: 67,
                image: "https://down-br.img.susercontent.com/file/fone.jpg",
                historical_sold: 450,
                is_shop_preferred: true,
                item_rating: { rating_star: 4.8 },
              },
            ],
          },
        });
      }
      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await loadLiveFlashDeals({ categoryId: 0, limit: 20, sort: "discount" });

    expect(result.source).toBe("shopee_flash_live");
    expect(result.promotionId).toBe("529823198036134");
    expect(result.sessionEndTime).toBe(1796958000);
    expect(result.categories).toHaveLength(2);
    expect(result.items).toHaveLength(2);
    // Ordenado por maior desconto primeiro (67% antes de 29%)
    expect(result.items[0].name).toBe("Fone Bluetooth TWS");
    expect(result.items[0].price).toBe(29.9);
    expect(result.items[0].shopeeHref).toContain("/go-flash/111222333/999888777");
    expect(result.items[1].isOfficial).toBe(true);
    expect(result.items[1].ratingStar).toBe(4.9);
  });

  it("Nível 2: cai para a Open API GraphQL da Shopee quando o endpoint v4 falha (ex: bloqueio 403)", async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v4/flash_sale/")) {
        return jsonResponse({ error: "forbidden" }, 403);
      }
      if (url.includes("open-api.affiliate.shopee.com.br/graphql")) {
        return jsonResponse({
          data: {
            productOfferV2: {
              nodes: [
                {
                  itemId: 12345678,
                  shopId: 87654321,
                  productName: "Parafusadeira 25V Nakasaki",
                  price: "95.90",
                  priceMax: "299.90",
                  imageUrl: "https://cf.shopee.com.br/file/parafusadeira.jpg",
                  productLink: "https://shopee.com.br/product/87654321/12345678",
                  offerLink: "https://s.shopee.com.br/abc123",
                  sales: 850,
                  ratingStar: "4.9",
                  priceDiscountRate: 68,
                  shopName: "Nakasaki Oficial",
                },
              ],
              pageInfo: { page: 1, limit: 36, hasNextPage: false },
            },
          },
        });
      }
      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await loadLiveFlashDeals({ categoryId: 0, limit: 20, sort: "popular" });

    expect(result.source).toBe("shopee_affiliate_api");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].name).toBe("Parafusadeira 25V Nakasaki");
    expect(result.items[0].shopeeHref).toBe("https://s.shopee.com.br/abc123");
    expect(result.items[0].discountRate).toBe(68);
  });

  it("Nível 3: cai para o catálogo local (Prisma) quando ambas as APIs da Shopee falham", async () => {
    global.fetch = vi.fn(async () => jsonResponse({ error: "down" }, 503)) as unknown as typeof fetch;

    vi.mocked(prisma.product.findMany).mockResolvedValueOnce([
      {
        id: "prod_1",
        itemId: "555",
        shopId: "666",
        slug: "garrafa-termica-inox",
        name: "Garrafa Térmica Inox 1L",
        price: 49.9,
        discountRate: 45,
        imageUrl: "https://cf.shopee.com.br/file/garrafa.jpg",
        sales: 320,
        ratingStar: 4.8,
        mlPrice: null,
        mlTitle: null,
        mlLink: null,
        mlAffiliateLink: null,
        mlMatchScore: null,
      },
    ] as never);

    const result = await loadLiveFlashDeals({ categoryId: 0, limit: 12, sort: "price_asc" });

    expect(result.source).toBe("catalog_fallback");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].shopeeHref).toBe("/go/garrafa-termica-inox?origin=flash_landing");
  });

  it("sortFlashDealItems ordena por menor e maior preço sem mutar o array original", () => {
    const sample = [
      { id: "a", price: 100, discountRate: 20, sales: 50 },
      { id: "b", price: 30, discountRate: 60, sales: 500 },
      { id: "c", price: 250, discountRate: 15, sales: 10 },
    ] as never[];

    const byPriceAsc = sortFlashDealItems(sample, "price_asc");
    expect(byPriceAsc[0].id).toBe("b");
    expect(byPriceAsc[2].id).toBe("c");

    const byPriceDesc = sortFlashDealItems(sample, "price_desc");
    expect(byPriceDesc[0].id).toBe("c");
    expect(byPriceDesc[2].id).toBe("b");

    expect((sample[0] as { id: string }).id).toBe("a");
  });

  it("paginação: page 2 e page 3 consultam Open API GraphQL (listType=2) com hasNextPage", async () => {
    const requestedPages: number[] = [];
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("open-api.affiliate.shopee.com.br/graphql")) {
        const body = JSON.parse(String(init?.body || "{}"));
        const apiPage = Number(body.variables?.page ?? 1);
        requestedPages.push(apiPage);
        return jsonResponse({
          data: {
            productOfferV2: {
              nodes: [
                {
                  itemId: apiPage * 1000 + 1,
                  shopId: 100,
                  productName: `Oferta Página ${apiPage}`,
                  price: "29.90",
                  priceMax: "59.90",
                  imageUrl: "https://cf.shopee.com.br/file/item.jpg",
                  offerLink: "https://s.shopee.com.br/ok",
                  sales: 200,
                  ratingStar: "4.8",
                  priceDiscountRate: 50,
                },
              ],
              pageInfo: { page: apiPage, limit: 50, hasNextPage: apiPage < 2 },
            },
          },
        });
      }
      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const p2 = await loadLiveFlashDeals({ categoryId: 0, limit: 50, page: 2, sort: "popular" });
    expect(p2.source).toBe("shopee_affiliate_api");
    expect(p2.page).toBe(2);
    expect(p2.hasNextPage).toBe(true);
    expect(p2.items[0].itemId).toBe("1001");

    const p3 = await loadLiveFlashDeals({ categoryId: 0, limit: 50, page: 3, sort: "popular" });
    expect(p3.page).toBe(3);
    expect(p3.hasNextPage).toBe(false);
    expect(p3.items[0].itemId).toBe("2001");
    expect(requestedPages).toEqual([1, 2]);
  });

  it("multi-página: quando limit > 50 no Nível 2 itera múltiplas páginas sem duplicar itemId", async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/v4/flash_sale/")) return jsonResponse({}, 403);
      if (url.includes("open-api.affiliate.shopee.com.br/graphql")) {
        const body = JSON.parse(String(init?.body || "{}"));
        const apiPage = Number(body.variables?.page ?? 1);
        const nodes =
          apiPage === 1
            ? [
                { itemId: 10, shopId: 1, productName: "Item A", price: "20.00", imageUrl: "https://cf.shopee.com.br/a.jpg", offerLink: "https://s.shopee.com.br/a", sales: 100, ratingStar: "4.9", priceDiscountRate: 30 },
                { itemId: 11, shopId: 1, productName: "Item B", price: "25.00", imageUrl: "https://cf.shopee.com.br/b.jpg", offerLink: "https://s.shopee.com.br/b", sales: 90, ratingStar: "4.8", priceDiscountRate: 40 },
              ]
            : [
                { itemId: 11, shopId: 1, productName: "Item B duplicado", price: "25.00", imageUrl: "https://cf.shopee.com.br/b.jpg", offerLink: "https://s.shopee.com.br/b", sales: 90, ratingStar: "4.8", priceDiscountRate: 40 },
                { itemId: 12, shopId: 1, productName: "Item C", price: "30.00", imageUrl: "https://cf.shopee.com.br/c.jpg", offerLink: "https://s.shopee.com.br/c", sales: 80, ratingStar: "4.7", priceDiscountRate: 50 },
              ];
        return jsonResponse({
          data: {
            productOfferV2: {
              nodes,
              pageInfo: { page: apiPage, limit: 50, hasNextPage: apiPage === 1 },
            },
          },
        });
      }
      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const res = await loadLiveFlashDeals({ categoryId: 0, limit: 100, page: 1, sort: "discount" });
    expect(res.source).toBe("shopee_affiliate_api");
    expect(res.items.map((i) => i.itemId)).toEqual(["12", "11", "10"]);
    expect(res.hasNextPage).toBe(false);
  });
});
