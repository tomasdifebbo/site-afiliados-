import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { candidateToCouponInput, extractCouponsFromWhatsAppText } from "@/lib/couponExtractor";
import { upsertCoupons } from "@/lib/couponStorage";
import type { CouponStore } from "@/lib/coupons";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
    }
    const rawText = typeof body?.rawText === "string" ? body.rawText.slice(0, 30_000) : "";
    const storeHint: CouponStore | "auto" =
      body?.storeHint === "shopee" || body?.storeHint === "mercadolivre"
        ? body.storeHint
        : "auto";
    const autoSave = Boolean(body?.autoSave);

    if (!rawText.trim()) {
      return NextResponse.json(
        { success: false, error: "Cole o texto das mensagens do WhatsApp para extrair os cupons." },
        { status: 400 }
      );
    }

    const result = await extractCouponsFromWhatsAppText({ rawText, storeHint });

    let savedSummary: { addedCount: number; updatedCount: number; total: number } | null = null;
    if (autoSave && result.candidates.length > 0) {
      const saved = await upsertCoupons(result.candidates.map(candidateToCouponInput));
      savedSummary = {
        addedCount: saved.addedCount,
        updatedCount: saved.updatedCount,
        total: saved.coupons.length,
      };
    }

    return NextResponse.json({
      success: true,
      ...result,
      savedSummary,
    });
  } catch (err: any) {
    console.error("[api/admin/coupons/extract] error:", err?.message);
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao extrair cupons do texto." },
      { status: 500 }
    );
  }
}
