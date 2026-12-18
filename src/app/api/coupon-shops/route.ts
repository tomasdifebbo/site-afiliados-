import { NextResponse } from "next/server";
import { listPublicCouponShops } from "@/lib/couponShopStorage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const shops = await listPublicCouponShops();
    return NextResponse.json({
      success: true,
      shops,
      total: shops.length,
    });
  } catch (err: any) {
    console.error("[api/coupon-shops] GET error:", err?.message);
    return NextResponse.json(
      { success: false, error: "Erro ao carregar lojas com cupom.", shops: [] },
      { status: 500 }
    );
  }
}
