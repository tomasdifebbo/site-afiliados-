import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../shopee", () => ({
  searchProductOffers: vi.fn(),
  getShopOffers: vi.fn(),
}));

import {
  clearShopProductsCache,
  fetchProductsForShop,
  sortShopProducts,
  type ShopProductCardItem,
} from "../shopProducts";
import { searchProductOffers } from "../shopee";

function makeProduct(overrides: Partial<ShopProductCardItem> = {}): ShopProductCardItem {
  return {
    itemId: "1001",
    shopId: "1226120317",
    shopName: "Mobly",
    name: "Rack Classic Branco",
    price: 299.9,
    originalPrice: 399.9,
    discountRate: 25,
    imageUrl: "https://cf.shopee.com.br/file/abc.jpg",
    affiliateUrl: "https://s.shopee.com.br/abc",
    sales: 120,
    ratingStar: 4.9,
    ...overrides,
  };
}

describe("shopProducts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearShopProductsCache();
  });

  it("maps Shopee API product offers cleanly and filters invalid/non-affiliate links", async () => {
    vi.mocked(searchProductOffers).mockResolvedValue({
      nodes: [
        {
          itemId: 555,
          shopId: 1226120317,
          productName: "Rack Classic I 3 GV",
          price: "349.90",
          priceMin: "349.90",
          priceMax: "399.90",
          imageUrl: "https://cf.shopee.com.br/file/rack.jpg",
          productLink: "https://shopee.com.br/product/1226120317/555",
          offerLink: "https://s.shopee.com.br/rack123",
          commissionRate: "0.15",
          commission: "52.48",
          sales: 430,
          ratingStar: "4.9",
          priceDiscountRate: 30,
          shopName: "Mobly",
        },
        {
          itemId: 556,
          shopId: 1226120317,
          productName: "Link Malicioso",
          price: "10.00",
          priceMin: "10.00",
          priceMax: "10.00",
          imageUrl: "https://cf.shopee.com.br/file/x.jpg",
          productLink: "javascript:alert(1)",
          offerLink: "https://evil.example.com/phish",
          commissionRate: "0.1",
          commission: "1",
          sales: 1,
          ratingStar: "5",
          priceDiscountRate: 0,
          shopName: "Mobly",
        },
      ],
      pageInfo: { page: 1, limit: 24, hasNextPage: true },
    });

    const res = await fetchProductsForShop("1226120317", { page: 1, limit: 24 });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].itemId).toBe("555");
    expect(res.items[0].price).toBe(349.9);
    expect(res.items[0].discountRate).toBe(30);
    expect(res.items[0].originalPrice).toBeGreaterThan(349.9);
    expect(res.items[0].affiliateUrl).toBe("https://s.shopee.com.br/rack123");
    expect(res.hasNextPage).toBe(true);
  });

  it("sorts shop products immutably by price asc, price desc, discount and sales", () => {
    const list = [
      makeProduct({ itemId: "a", price: 200, discountRate: 10, sales: 50 }),
      makeProduct({ itemId: "b", price: 80, discountRate: 45, sales: 300 }),
      makeProduct({ itemId: "c", price: 500, discountRate: 20, sales: 10 }),
    ];
    const snapshot = JSON.stringify(list);

    expect(sortShopProducts(list, "price_asc").map((i) => i.itemId)).toEqual(["b", "a", "c"]);
    expect(sortShopProducts(list, "price_desc").map((i) => i.itemId)).toEqual(["c", "a", "b"]);
    expect(sortShopProducts(list, "discount").map((i) => i.itemId)).toEqual(["b", "c", "a"]);
    expect(sortShopProducts(list, "sales").map((i) => i.itemId)).toEqual(["b", "a", "c"]);
    expect(JSON.stringify(list)).toBe(snapshot);
  });
});
