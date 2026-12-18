import type { Metadata } from "next";
import { listPublicCouponShops } from "@/lib/couponShopStorage";
import { CouponShopsDirectory } from "@/components/CouponShopsDirectory";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lojas com Cupom de Desconto na Shopee Hoje | Achadinhos do Dia",
  description:
    "Confira lojas oficiais Shopee Mall e lojas verificadas com cupons de desconto e produtos em oferta hoje. Acesse pelo link oficial e economize.",
  keywords: [
    "lojas com cupom shopee",
    "cupom de loja shopee",
    "lojas oficiais shopee mall",
    "cupom de seguidor shopee",
    "desconto shopee hoje",
  ],
};

export default async function CouponShopsPage() {
  const shops = await listPublicCouponShops();
  return <CouponShopsDirectory initialShops={shops} />;
}
