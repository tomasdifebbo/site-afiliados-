export interface ShopProductCardItem {
  itemId: string;
  shopId: string;
  shopName: string;
  name: string;
  price: number;
  originalPrice: number | null;
  discountRate: number;
  imageUrl: string;
  affiliateUrl: string;
  sales: number;
  ratingStar: number;
}

export type ShopProductSort = "sales" | "discount" | "price_asc" | "price_desc";

export function sortShopProducts(
  items: readonly ShopProductCardItem[],
  sort: ShopProductSort
): ShopProductCardItem[] {
  const copy = [...items];
  switch (sort) {
    case "price_asc":
      return copy.sort((a, b) => (a.price || Number.MAX_SAFE_INTEGER) - (b.price || Number.MAX_SAFE_INTEGER));
    case "price_desc":
      return copy.sort((a, b) => (b.price || 0) - (a.price || 0));
    case "discount":
      return copy.sort((a, b) => b.discountRate - a.discountRate || b.sales - a.sales);
    case "sales":
    default:
      return copy.sort((a, b) => b.sales - a.sales || b.discountRate - a.discountRate);
  }
}
