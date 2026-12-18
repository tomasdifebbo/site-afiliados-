import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { mergeCouponsImmutable, sanitizeCouponInput } from "@/lib/coupons";
import { buildOfficialApiCoupons } from "@/lib/shopeeOfficialCoupons";
import { listAllCoupons, saveAllCoupons } from "@/lib/couponStorage";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    // Leitura + limpeza de links legados + merge em UMA única gravação atômica
    const existing = await listAllCoupons({ bypassCache: true });
    const cleaned = existing.filter((c) => {
      if (c.source !== "shopee_api" || c.code) return true;
      const orig = c.originalUrl || "";
      if (/cupom-de-desconto|-cat\.|shopee\.com\.br\/shop\//i.test(orig)) return false;
      if (
        c.title === "Central de Cupons Ativos do Mercado Livre" ||
        c.title === "Cupons de Frete Grátis Shopee no App"
      ) {
        return false;
      }
      return true;
    });

    const syncData = await buildOfficialApiCoupons();
    const nowIso = new Date().toISOString();
    const sanitized = syncData.coupons.map((item) => sanitizeCouponInput(item, nowIso));
    const { merged, addedCount, updatedCount } = mergeCouponsImmutable(cleaned, sanitized, nowIso);
    await saveAllCoupons(merged);

    return NextResponse.json({
      success: true,
      addedCount,
      updatedCount,
      total: merged.length,
      officialPagesCount: syncData.officialPagesCount,
      warnings: syncData.warnings,
    });
  } catch (err: any) {
    console.error("[api/admin/coupons/sync-shopee] error:", err?.message);
    return NextResponse.json(
      { success: false, error: err?.message || "Falha ao sincronizar ofertas oficiais da Shopee." },
      { status: 500 }
    );
  }
}
