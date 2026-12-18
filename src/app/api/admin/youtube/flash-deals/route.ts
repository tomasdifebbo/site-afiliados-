import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { loadLiveFlashDeals, type FlashDealsSort } from "@/lib/flashDealsService";
import { DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";
import { buildDirectMaskedProductUrl } from "@/lib/goRedirectResolver";

export const dynamic = "force-dynamic";

const ALLOWED_SORTS = new Set<FlashDealsSort>(["popular", "discount", "price_asc", "price_desc", "sales"]);

/**
 * GET /api/admin/youtube/flash-deals
 * Carrega produtos das Ofertas Relâmpago da Shopee para geração de Shorts 9:16
 * com narrativa exclusiva de expiração até o fim do dia + link com preço atualizado.
 */
export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const sp = req.nextUrl.searchParams;
    const categoryId = parseInt(sp.get("categoryId") || "0", 10) || 0;
    const rawSort = (sp.get("sort") || "popular") as FlashDealsSort;
    const sort: FlashDealsSort = ALLOWED_SORTS.has(rawSort) ? rawSort : "popular";
    const limit = Math.min(200, Math.max(8, parseInt(sp.get("limit") || "60", 10) || 60));
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const bypassCache = sp.get("refresh") === "1";

    const payload = await loadLiveFlashDeals({
      categoryId,
      limit,
      page,
      sort,
      bypassCache,
    });

    const seenItems = new Set<string>();
    const nodes = payload.items
      .filter((item) => {
        const key = String(item.itemId || item.id);
        if (!key || seenItems.has(key)) return false;
        seenItems.add(key);
        return true;
      })
      .map((item) => {
        const maskedUrl = buildDirectMaskedProductUrl({
          siteUrl: DEFAULT_SITE_URL,
          slug: item.slug,
          itemId: item.itemId,
          shopId: item.shopId,
        });

        return {
          productId: item.id.startsWith("flash_") ? undefined : item.id,
          itemId: item.itemId,
          shopId: item.shopId,
          productName: item.name,
          price: item.price,
          originalPrice: item.originalPrice,
          imageUrl: item.imageUrl,
          sales: item.sales,
          ratingStar: item.ratingStar ?? 4.9,
          discountRate: item.discountRate ?? undefined,
          priceDiscountRate: item.discountRate ?? undefined,
          productLink: item.shopeeHref,
          offerLink: item.shopeeHref,
          slug: item.slug,
          maskedUrl,
          isFlashDeal: true,
        };
      });

    const seenCats = new Set<number>();
    const categories = (payload.categories || []).filter((c) => {
      if (seenCats.has(c.id)) return false;
      seenCats.add(c.id);
      return true;
    });

    return NextResponse.json({
      success: true,
      source: payload.source,
      promotionId: payload.promotionId,
      sessionEndTime: payload.sessionEndTime,
      categories,
      activeCategoryId: payload.activeCategoryId,
      fetchedAt: payload.fetchedAt,
      page: payload.page,
      hasNextPage: payload.hasNextPage,
      nodes,
    });
  } catch (err: any) {
    console.error("[youtube/flash-deals] Erro:", err);
    return NextResponse.json(
      { error: err?.message || "Erro ao carregar produtos das Ofertas Relâmpago" },
      { status: 500 }
    );
  }
}
