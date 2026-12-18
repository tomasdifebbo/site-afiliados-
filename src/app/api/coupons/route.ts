import { NextRequest, NextResponse } from "next/server";
import { listActiveCoupons } from "@/lib/couponStorage";
import type { CouponStore } from "@/lib/coupons";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const storeParam = req.nextUrl.searchParams.get("store");
    const storeFilter: CouponStore | "all" =
      storeParam === "shopee" || storeParam === "mercadolivre" ? storeParam : "all";
    const coupons = await listActiveCoupons(storeFilter);
    return NextResponse.json({
      success: true,
      coupons,
      total: coupons.length,
    });
  } catch (err: any) {
    console.error("[api/coupons] GET error:", err?.message);
    return NextResponse.json(
      { success: false, error: "Erro ao carregar cupons ativos.", coupons: [] },
      { status: 500 }
    );
  }
}
