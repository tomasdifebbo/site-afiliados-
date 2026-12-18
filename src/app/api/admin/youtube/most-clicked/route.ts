import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  getMostClickedProducts,
  getProductByIdWithClicks,
  normalizeClickDays,
} from "@/lib/mostClickedProducts";
import { DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";
import { buildDirectMaskedProductUrl } from "@/lib/goRedirectResolver";

export const dynamic = "force-dynamic";

function toPipelineNode(p: Awaited<ReturnType<typeof getMostClickedProducts>>["products"][number]) {
  const maskedUrl = buildDirectMaskedProductUrl({
    siteUrl: DEFAULT_SITE_URL,
    slug: p.slug,
    itemId: p.itemId,
    shopId: p.shopId,
  });

  return {
    productId: p.id,
    itemId: p.itemId || p.id,
    shopId: p.shopId || "",
    productName: p.name,
    price: p.price,
    imageUrl: p.imageUrl,
    sales: p.sales,
    ratingStar: p.ratingStar,
    discountRate: p.discountRate ?? undefined,
    priceDiscountRate: p.discountRate ?? undefined,
    productLink: p.affiliateLink,
    offerLink: p.affiliateLink,
    videoUrl: p.videoUrl,
    slug: p.slug,
    maskedUrl,
    categoryName: p.categoryName,
    clicks: p.clicks,
  };
}

/**
 * GET /api/admin/youtube/most-clicked
 *   ?days=30          7, 30, 90 ou 0 (todo o período)
 *   &limit=30         máx 50
 *   &productId=<id>   retorna 1 produto específico para abrir direto no Passo 2 do Shorts 9:16
 */
export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const sp = req.nextUrl.searchParams;
    const days = normalizeClickDays(sp.get("days"));
    const productId = sp.get("productId")?.trim();

    if (productId) {
      const single = await getProductByIdWithClicks(productId, days);
      if (!single) {
        return NextResponse.json({ error: "Produto não encontrado no catálogo." }, { status: 404 });
      }
      const node = toPipelineNode(single);
      return NextResponse.json({
        success: true,
        days,
        product: node,
        nodes: [node],
      });
    }

    const limit = Math.min(50, Math.max(1, parseInt(sp.get("limit") || "30", 10) || 30));
    const { products, clickedCountInPeriod } = await getMostClickedProducts({
      days,
      limit,
      padToLimit: false,
    });

    return NextResponse.json({
      success: true,
      days,
      clickedCountInPeriod,
      nodes: products.map(toPipelineNode),
    });
  } catch (err: any) {
    console.error("[youtube/most-clicked] Erro:", err);
    return NextResponse.json(
      { error: err?.message || "Erro ao carregar produtos mais clicados" },
      { status: 500 }
    );
  }
}
