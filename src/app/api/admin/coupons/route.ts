import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  isCouponCloudStorageConfigured,
  listAllCoupons,
  removeExpiredCoupons,
  upsertCoupons,
} from "@/lib/couponStorage";
import { AFFILIATE_ID } from "@/lib/affiliateUrl";
import { isCouponExpired, type CouponInput } from "@/lib/coupons";
import { resolveCouponAffiliateLink } from "@/lib/couponExtractor";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const coupons = await listAllCoupons({ bypassCache: true });
    const now = Date.now();
    const sorted = [...coupons].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
    const activeCount = sorted.filter((c) => c.active && !isCouponExpired(c, now)).length;
    const expiredCount = sorted.filter((c) => isCouponExpired(c, now)).length;

    return NextResponse.json({
      success: true,
      coupons: sorted,
      stats: {
        total: sorted.length,
        activeCount,
        expiredCount,
        shopeeCount: sorted.filter((c) => c.store === "shopee").length,
        mlCount: sorted.filter((c) => c.store === "mercadolivre").length,
      },
      cloudStorageConfigured: isCouponCloudStorageConfigured(),
    });
  } catch (err: any) {
    console.error("[api/admin/coupons] GET error:", err?.message);
    return NextResponse.json(
      { success: false, error: "Falha ao listar cupons." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "JSON inválido no corpo da requisição." }, { status: 400 });
    }
    const rawList: unknown[] = Array.isArray(body?.coupons)
      ? body.coupons
      : body && typeof body === "object"
      ? [body]
      : [];

    if (rawList.length === 0) {
      return NextResponse.json(
        { success: false, error: "Envie ao menos um cupom válido para salvar." },
        { status: 400 }
      );
    }

    if (rawList.length > 50) {
      return NextResponse.json(
        { success: false, error: "Limite de 50 cupons por envio." },
        { status: 400 }
      );
    }

    const prepared: CouponInput[] = [];
    for (const raw of rawList) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Record<string, unknown>;
      const store =
        String(item.store || "").toLowerCase().includes("mercado") || item.store === "mercadolivre"
          ? "mercadolivre"
          : "shopee";
      const title = String(item.title || "").trim();
      const code = item.code ? String(item.code).trim() : null;
      if (!title && !code) continue;

      const rawAffiliate = typeof item.affiliateUrl === "string" ? item.affiliateUrl.trim() : "";
      const rawOriginal = typeof item.originalUrl === "string" ? item.originalUrl.trim() : "";

      // Converte automaticamente para seu link de afiliado caso o admin tenha colado link normal ou de terceiros
      let finalAffiliateUrl = rawAffiliate;
      const mlTag = process.env.ML_AFFILIATE_TAG?.trim();
      const needsAutoConvert =
        !finalAffiliateUrl ||
        (store === "shopee" &&
          !finalAffiliateUrl.includes(`mmp_pid=${AFFILIATE_ID}`) &&
          !finalAffiliateUrl.startsWith("https://s.shopee.com.br/")) ||
        (store === "mercadolivre" &&
          (finalAffiliateUrl.includes("meli.la") ||
            (Boolean(mlTag) && !finalAffiliateUrl.includes(`matt_word=${mlTag}`))));

      if (needsAutoConvert) {
        finalAffiliateUrl = await resolveCouponAffiliateLink(store, finalAffiliateUrl || rawOriginal || null);
      }

      prepared.push({
        code,
        store,
        title: title || `Cupom ${code}`,
        discountLabel: String(item.discountLabel || (code ? "Cupom Ativo" : "Oferta Oficial")).trim(),
        minSpend: typeof item.minSpend === "string" ? item.minSpend : null,
        category: typeof item.category === "string" ? item.category : "Geral",
        rules: typeof item.rules === "string" ? item.rules : null,
        affiliateUrl: finalAffiliateUrl,
        originalUrl: rawOriginal || null,
        expiresAt: typeof item.expiresAt === "string" ? item.expiresAt : null,
        source:
          item.source === "whatsapp" || item.source === "shopee_api" ? item.source : "manual",
        isFeatured: Boolean(item.isFeatured),
        active: item.active !== false,
      });
    }

    if (prepared.length === 0) {
      return NextResponse.json(
        { success: false, error: "Nenhum cupom válido encontrado nos dados enviados." },
        { status: 400 }
      );
    }

    const result = await upsertCoupons(prepared);
    return NextResponse.json({
      success: true,
      addedCount: result.addedCount,
      updatedCount: result.updatedCount,
      total: result.coupons.length,
    });
  } catch (err: any) {
    console.error("[api/admin/coupons] POST error:", err?.message);
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao salvar cupons." },
      { status: 500 }
    );
  }
}

/** Remove todos os cupons já expirados em 1 clique */
export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { removedCount, total } = await removeExpiredCoupons();
    return NextResponse.json({ success: true, removedCount, total });
  } catch (err: any) {
    console.error("[api/admin/coupons] DELETE expired error:", err?.message);
    return NextResponse.json(
      { success: false, error: "Erro ao limpar cupons expirados." },
      { status: 500 }
    );
  }
}
