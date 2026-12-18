import { NextRequest, NextResponse } from "next/server";
import { incrementCouponUse } from "@/lib/couponStorage";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 80) {
      return NextResponse.json({ success: false, error: "ID inválido." }, { status: 400 });
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "anon";
    const limit = checkRateLimit(`coupon-use:${ip}:${id}`, 8, 60_000);
    if (!limit.allowed) {
      return NextResponse.json({ success: true, throttled: true });
    }

    const updated = await incrementCouponUse(id);
    if (!updated) {
      return NextResponse.json({ success: false, error: "Cupom não encontrado." }, { status: 404 });
    }

    return NextResponse.json({ success: true, usesCount: updated.usesCount });
  } catch (err: any) {
    console.error("[api/coupons/[id]/use] error:", err?.message);
    return NextResponse.json({ success: false, error: "Falha ao registrar uso." }, { status: 500 });
  }
}
