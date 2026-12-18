import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { fetchRecommendedShopeeCouponShops } from "@/lib/couponShops";
import { upsertCouponShops } from "@/lib/couponShopStorage";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { shops, warnings } = await fetchRecommendedShopeeCouponShops();
    if (shops.length === 0) {
      return NextResponse.json(
        { success: false, error: "Nenhuma loja oficial retornada pela API da Shopee.", warnings },
        { status: 502 }
      );
    }

    const saved = await upsertCouponShops(shops);
    return NextResponse.json({
      success: true,
      addedCount: saved.addedCount,
      updatedCount: saved.updatedCount,
      total: saved.shops.length,
      warnings,
    });
  } catch (err: any) {
    console.error("[api/admin/coupon-shops/sync] error:", err?.message);
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao sincronizar lojas oficiais." },
      { status: 500 }
    );
  }
}
