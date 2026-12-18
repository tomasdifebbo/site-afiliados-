import { after, NextRequest, NextResponse } from "next/server";
import { isAllowedAffiliateUrl } from "@/lib/affiliateUrl";
import { resolveCouponAffiliateLink, stripTrackingParams } from "@/lib/couponExtractor";
import { getDefaultStoreCouponUrl } from "@/lib/coupons";
import { incrementCouponUse, listAllCoupons } from "@/lib/couponStorage";
import { buildMercadoLivreAffiliateUrl } from "@/lib/mercadolivre";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/**
 * Redirecionador oficial de cupons (/go-cupom/[id]):
 * - Garante 100% de atribuição de afiliado em produção (Shopee shortlink + ML matt_word/matt_tool)
 * - Valida domínio permitido contra Open Redirect
 * - Contabiliza cliques no cupom sem bloquear o redirecionamento
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.length > 80) {
    return NextResponse.redirect(new URL("/cupons", req.url));
  }

  const all = await listAllCoupons();
  const coupon = all.find((c) => c.id === id);

  if (!coupon) {
    return NextResponse.redirect(new URL("/cupons", req.url));
  }

  let destination = coupon.affiliateUrl;

  if (coupon.store === "mercadolivre") {
    const base = isAllowedAffiliateUrl(coupon.originalUrl)
      ? coupon.originalUrl!
      : isAllowedAffiliateUrl(coupon.affiliateUrl)
      ? coupon.affiliateUrl
      : "https://www.mercadolivre.com.br/ofertas";
    const clean = stripTrackingParams(base);
    destination = buildMercadoLivreAffiliateUrl(clean);
  } else {
    // Shopee: preserva shortlink oficial já gerado (https://s.shopee.com.br/...) ou gera agora
    const isShort =
      typeof destination === "string" &&
      destination.startsWith("https://s.shopee.com.br/") &&
      !/cupom-de-desconto/i.test(coupon.originalUrl || "");

    if (!isShort) {
      const sourceUrl =
        coupon.originalUrl && !/cupom-de-desconto/i.test(coupon.originalUrl)
          ? coupon.originalUrl
          : "https://shopee.com.br/m/cupons-diarios";
      destination = await resolveCouponAffiliateLink("shopee", sourceUrl);
    }
  }

  if (!isAllowedAffiliateUrl(destination)) {
    destination = getDefaultStoreCouponUrl(coupon.store);
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "anon";
  const rate = checkRateLimit(`go-coupon:${ip}:${coupon.id}`, 6, 60_000);
  if (rate.allowed) {
    after(async () => {
      try {
        await incrementCouponUse(coupon.id);
      } catch (err: any) {
        console.warn("[go-cupom] Falha ao contabilizar clique:", err?.message);
      }
    });
  }

  return NextResponse.redirect(destination, { status: 307 });
}
