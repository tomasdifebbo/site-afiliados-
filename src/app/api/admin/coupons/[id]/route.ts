import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { deleteCouponById, updateCouponById } from "@/lib/couponStorage";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { id } = await context.params;
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
    }
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Corpo inválido." }, { status: 400 });
    }

    const optStr = (val: unknown): string | null | undefined => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      return typeof val === "string" ? val : undefined;
    };

    const updated = await updateCouponById(id, {
      code: optStr(body.code),
      store: body.store === "shopee" || body.store === "mercadolivre" ? body.store : undefined,
      title: typeof body.title === "string" ? body.title : undefined,
      discountLabel: typeof body.discountLabel === "string" ? body.discountLabel : undefined,
      minSpend: optStr(body.minSpend),
      category: typeof body.category === "string" ? body.category : undefined,
      rules: optStr(body.rules),
      affiliateUrl: typeof body.affiliateUrl === "string" ? body.affiliateUrl : undefined,
      expiresAt: optStr(body.expiresAt),
      isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : undefined,
      active: body.active !== undefined ? Boolean(body.active) : undefined,
    });

    if (!updated) {
      return NextResponse.json({ success: false, error: "Cupom não encontrado." }, { status: 404 });
    }

    return NextResponse.json({ success: true, coupon: updated });
  } catch (err: any) {
    console.error("[api/admin/coupons/[id]] PATCH error:", err?.message);
    return NextResponse.json({ success: false, error: "Erro ao atualizar cupom." }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const ok = await deleteCouponById(id);
    if (!ok) {
      return NextResponse.json({ success: false, error: "Cupom não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[api/admin/coupons/[id]] DELETE error:", err?.message);
    return NextResponse.json({ success: false, error: "Erro ao excluir cupom." }, { status: 500 });
  }
}
