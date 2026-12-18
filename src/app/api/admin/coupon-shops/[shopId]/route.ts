import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  deleteCouponShopByShopId,
  updateCouponShopByShopId,
} from "@/lib/couponShopStorage";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ shopId: string }> }
) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { shopId } = await context.params;
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
    }
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Corpo inválido." }, { status: 400 });
    }

    const optStr = (v: unknown): string | null | undefined => {
      if (v === undefined) return undefined;
      if (v === null) return null;
      return typeof v === "string" ? v : undefined;
    };

    const updated = await updateCouponShopByShopId(shopId, {
      shopName: typeof body.shopName === "string" ? body.shopName : undefined,
      couponCode: optStr(body.couponCode),
      voucherSummary: typeof body.voucherSummary === "string" ? body.voucherSummary : undefined,
      voucherBadges: Array.isArray(body.voucherBadges)
        ? body.voucherBadges.map((b: unknown) => String(b)).slice(0, 4)
        : undefined,
      category: typeof body.category === "string" ? body.category : undefined,
      isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : undefined,
      active: body.active !== undefined ? Boolean(body.active) : undefined,
    });

    if (!updated) {
      return NextResponse.json({ success: false, error: "Loja não encontrada." }, { status: 404 });
    }

    return NextResponse.json({ success: true, shop: updated });
  } catch (err: any) {
    console.error("[api/admin/coupon-shops/[shopId]] PATCH error:", err?.message);
    return NextResponse.json({ success: false, error: "Erro ao atualizar loja." }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ shopId: string }> }
) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { shopId } = await context.params;
    const ok = await deleteCouponShopByShopId(shopId);
    if (!ok) {
      return NextResponse.json({ success: false, error: "Loja não encontrada." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[api/admin/coupon-shops/[shopId]] DELETE error:", err?.message);
    return NextResponse.json({ success: false, error: "Erro ao excluir loja." }, { status: 500 });
  }
}
