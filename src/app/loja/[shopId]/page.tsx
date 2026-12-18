import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  mapShopOfferNodeToInput,
  sanitizeCouponShopInput,
  toPublicCouponShop,
  type PublicCouponShopItem,
} from "@/lib/couponShops";
import { listPublicCouponShops } from "@/lib/couponShopStorage";
import { getShopOffers } from "@/lib/shopee";
import { fetchProductsForShop } from "@/lib/shopProducts";
import { ShopShowcaseClient } from "@/components/ShopShowcaseClient";

export const dynamic = "force-dynamic";

async function resolvePublicShop(rawShopId: string): Promise<{
  shop: PublicCouponShopItem | null;
  allShops: PublicCouponShopItem[];
}> {
  const shopId = (rawShopId || "").replace(/^shop_/, "").replace(/\D/g, "");
  const allShops = await listPublicCouponShops().catch(() => []);
  if (!shopId) return { shop: null, allShops };

  const stored = allShops.find((s) => s.shopId === shopId);
  if (stored) return { shop: stored, allShops };

  // Fallback ao vivo na API da Shopee se o shopId ainda não estiver salvo no Blob
  try {
    const matches = await getShopOffers({ shopId, limit: 1 });
    if (matches[0]) {
      const mapped = sanitizeCouponShopInput(mapShopOfferNodeToInput(matches[0]));
      return { shop: toPublicCouponShop(mapped), allShops };
    }
  } catch {
    // segue para notFound
  }

  return { shop: null, allShops };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shopId: string }>;
}): Promise<Metadata> {
  const { shopId } = await params;
  const { shop } = await resolvePublicShop(shopId);
  if (!shop) {
    return {
      title: "Loja não encontrada | Achadinhos do Dia",
    };
  }

  return {
    title: `${shop.shopName} — Produtos e Cupons na Shopee | Achadinhos do Dia`,
    description: `Confira os produtos mais vendidos da loja ${shop.shopName} na Shopee com cupons ativos (${shop.voucherSummary}) e link oficial verificado.`,
    openGraph: {
      title: `${shop.shopName} — Ofertas e Cupons na Shopee`,
      description: shop.voucherSummary,
      images: shop.imageUrl ? [{ url: shop.imageUrl }] : undefined,
    },
  };
}

export default async function ShopDetailPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  const { shopId } = await params;
  const { shop, allShops } = await resolvePublicShop(shopId);

  if (!shop) {
    notFound();
  }

  const productsResult = await fetchProductsForShop(shop.shopId, { page: 1, limit: 24 });

  const relatedShops = allShops
    .filter((s) => s.shopId !== shop.shopId)
    .slice(0, 6);

  return (
    <ShopShowcaseClient
      shop={shop}
      initialProducts={productsResult.items}
      initialHasNextPage={productsResult.hasNextPage}
      relatedShops={relatedShops}
    />
  );
}
