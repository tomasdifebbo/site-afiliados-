import { after, NextRequest, NextResponse } from "next/server";
import { AFFILIATE_ID, isAllowedAffiliateUrl } from "@/lib/affiliateUrl";
import { incrementCouponShopClick, listAllCouponShops } from "@/lib/couponShopStorage";
import { checkRateLimit } from "@/lib/rateLimit";
import { generateShortLink, getShopOffers } from "@/lib/shopee";
import { normalizeUtmBucket, recordUtmEvent, UTM_COOKIE_NAME } from "@/lib/utmTracking";

export const dynamic = "force-dynamic";

/**
 * Redirecionador de afiliado por loja Shopee (/go-loja/[shopId]):
 * - Garante redirecionamento direto para o link oficial de afiliado da loja (https://s.shopee.com.br/...)
 * - Se necessário, gera shortlink oficial da loja na hora via Shopee Open API
 * - Contabiliza cliques sem bloquear a navegação
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ shopId: string }> }
) {
  const { shopId: rawParam } = await context.params;
  const shopId = (rawParam || "").replace(/^shop_/, "").replace(/\D/g, "");
  if (!shopId || shopId.length > 24) {
    return NextResponse.redirect(new URL("/lojas-com-cupom", req.url));
  }

  const allShops = await listAllCouponShops();
  const found = allShops.find((s) => s.shopId === shopId);

  let destination = found?.affiliateUrl || "";
  const isOfficialShort = destination.startsWith("https://s.shopee.com.br/");

  if (!isOfficialShort) {
    try {
      const apiMatches = await getShopOffers({ shopId, limit: 1 });
      if (apiMatches[0]?.offerLink && isAllowedAffiliateUrl(apiMatches[0].offerLink)) {
        destination = apiMatches[0].offerLink;
      }
    } catch {
      // tenta generateShortLink abaixo
    }
  }

  if (!destination || !isAllowedAffiliateUrl(destination)) {
    const cleanShopUrl = `https://shopee.com.br/shop/${shopId}`;
    try {
      const short = await generateShortLink(cleanShopUrl);
      destination = isAllowedAffiliateUrl(short) ? short : cleanShopUrl;
    } catch {
      destination = `${cleanShopUrl}?mmp_pid=${AFFILIATE_ID}&utm_source=${AFFILIATE_ID}&utm_medium=affiliates`;
    }
  }

  if (found) {
    const rawUtm =
      req.nextUrl.searchParams.get("utm_source") ||
      req.cookies.get(UTM_COOKIE_NAME)?.value ||
      null;
    const utmBucket = normalizeUtmBucket(rawUtm, req.headers.get("referer"));
    const shopLabel = found.shopName;

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "anon";
    const rate = checkRateLimit(`go-shop:${ip}:${shopId}`, 6, 60_000);
    if (rate.allowed) {
      after(async () => {
        try {
          await incrementCouponShopClick(shopId);
        } catch (err: any) {
          console.warn("[go-loja] Falha ao contabilizar clique:", err?.message);
        }
        try {
          await recordUtmEvent({
            source: utmBucket,
            type: "store_click",
            label: shopLabel,
          });
        } catch {
          // telemetria não-bloqueante
        }
      });
    }
  }

  return NextResponse.redirect(destination, { status: 307 });
}
