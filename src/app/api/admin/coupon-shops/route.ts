import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  enrichShopsWithFeaturedProducts,
  mapShopOfferNodeToInput,
  type CouponShopInput,
} from "@/lib/couponShops";
import { listAllCouponShops, upsertCouponShops } from "@/lib/couponShopStorage";
import { generateShortLink, getShopOffers } from "@/lib/shopee";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const search = req.nextUrl.searchParams.get("search")?.trim();
    if (search) {
      const apiNodes = await getShopOffers({ keyword: search, sortType: 2, limit: 20, page: 1 });
      const results = apiNodes
        .filter((n) => n.shopId && n.shopName && n.offerLink)
        .map(mapShopOfferNodeToInput);
      return NextResponse.json({ success: true, results });
    }

    const shops = await listAllCouponShops({ bypassCache: true });
    const sorted = [...shops].sort((a, b) => {
      const codeDiff = Number(Boolean(b.couponCode)) - Number(Boolean(a.couponCode));
      if (codeDiff !== 0) return codeDiff;
      const featDiff = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
      if (featDiff !== 0) return featDiff;
      return (b.commissionRate || 0) - (a.commissionRate || 0);
    });

    return NextResponse.json({
      success: true,
      shops: sorted,
      total: sorted.length,
    });
  } catch (err: any) {
    console.error("[api/admin/coupon-shops] GET error:", err?.message);
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao consultar lojas." },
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
      return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
    }

    const rawList: unknown[] = Array.isArray(body?.shops)
      ? body.shops
      : body && typeof body === "object"
      ? [body]
      : [];

    if (rawList.length === 0 || rawList.length > 50) {
      return NextResponse.json(
        { success: false, error: "Envie entre 1 e 50 lojas válidas." },
        { status: 400 }
      );
    }

    const prepared: CouponShopInput[] = [];
    for (const raw of rawList) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Record<string, unknown>;
      const shopId = String(item.shopId || "").replace(/\D/g, "");
      if (!shopId) continue;

      let affiliateUrl = typeof item.affiliateUrl === "string" ? item.affiliateUrl.trim() : "";
      let shopName = typeof item.shopName === "string" ? item.shopName.trim() : "";
      let imageUrl = typeof item.imageUrl === "string" ? item.imageUrl.trim() : "";
      let ratingStar = item.ratingStar !== undefined ? Number(item.ratingStar) : 0;
      let commissionRate = item.commissionRate !== undefined ? Number(item.commissionRate) : 0;
      let isOfficialMall = Boolean(item.isOfficialMall);
      let isPreferred = Boolean(item.isPreferred);

      // Se veio do bookmarklet de loja (sem shortlink oficial), busca oferta da loja na Shopee Open API
      if (!affiliateUrl || !affiliateUrl.startsWith("https://s.shopee.com.br/")) {
        try {
          const matches = await getShopOffers({ shopId, limit: 1 });
          const node = matches[0];
          if (node) {
            affiliateUrl = node.offerLink;
            if (!shopName) shopName = node.shopName;
            if (!imageUrl) imageUrl = node.imageUrl;
            if (!ratingStar) ratingStar = Number(node.ratingStar || 0);
            if (!commissionRate) commissionRate = Number(node.commissionRate || 0);
            const types = Array.isArray(node.shopType) ? node.shopType : [];
            if (types.includes(1)) isOfficialMall = true;
            if (types.includes(2) || types.includes(4)) isPreferred = true;
          }
        } catch {
          // fallback para generateShortLink abaixo
        }
      }

      if (!affiliateUrl || !affiliateUrl.startsWith("https://s.shopee.com.br/")) {
        try {
          affiliateUrl = await generateShortLink(`https://shopee.com.br/shop/${shopId}`);
        } catch {
          affiliateUrl = `https://shopee.com.br/shop/${shopId}`;
        }
      }

      prepared.push({
        shopId,
        shopName: shopName || `Loja ${shopId}`,
        imageUrl,
        ratingStar,
        isOfficialMall,
        isPreferred,
        commissionRate,
        affiliateUrl,
        originalUrl: `https://shopee.com.br/shop/${shopId}`,
        couponCode: typeof item.couponCode === "string" ? item.couponCode : null,
        voucherSummary: typeof item.voucherSummary === "string" ? item.voucherSummary : null,
        voucherBadges: Array.isArray(item.voucherBadges)
          ? item.voucherBadges.map((b) => String(b)).slice(0, 4)
          : undefined,
        category: typeof item.category === "string" ? item.category : undefined,
        isFeatured: Boolean(item.isFeatured),
        active: item.active !== false,
      });
    }

    if (prepared.length === 0) {
      return NextResponse.json(
        { success: false, error: "Nenhuma loja válida com shopId informada." },
        { status: 400 }
      );
    }

    const enriched = await enrichShopsWithFeaturedProducts(prepared, { onlyMissing: true, batchSize: 3 });
    const result = await upsertCouponShops(enriched);
    return NextResponse.json({
      success: true,
      addedCount: result.addedCount,
      updatedCount: result.updatedCount,
      total: result.shops.length,
    });
  } catch (err: any) {
    console.error("[api/admin/coupon-shops] POST error:", err?.message);
    return NextResponse.json(
      { success: false, error: err?.message || "Erro ao salvar lojas com cupom." },
      { status: 500 }
    );
  }
}
