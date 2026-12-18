import { NextRequest, NextResponse } from "next/server";
import { FlashDealsSort, loadLiveFlashDeals } from "@/lib/flashDealsService";

export const dynamic = "force-dynamic";

const ALLOWED_SORTS = new Set<FlashDealsSort>(["popular", "discount", "price_asc", "price_desc", "sales"]);

/**
 * GET /api/shopee/flash-deals?categoryId=0&limit=36&sort=popular&refresh=1
 * Retorna os itens em Oferta Relâmpago ao vivo da Shopee (com fallback resiliente em 3 níveis).
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const rawCat = Number(searchParams.get("categoryId") || 0);
    const categoryId = Number.isFinite(rawCat) && rawCat >= 0 ? Math.floor(rawCat) : 0;
    const rawLimit = Number(searchParams.get("limit") || 60);
    const limit = Math.min(200, Math.max(8, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 60));
    const rawPage = Number(searchParams.get("page") || 1);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const rawSort = (searchParams.get("sort") || "popular") as FlashDealsSort;
    const sort: FlashDealsSort = ALLOWED_SORTS.has(rawSort) ? rawSort : "popular";
    const bypassCache = searchParams.get("refresh") === "1";
    const rawMin = searchParams.get("minPrice");
    const rawMax = searchParams.get("maxPrice");
    const minPrice = rawMin !== null && rawMin !== "" && Number.isFinite(Number(rawMin)) ? Number(rawMin) : null;
    const maxPrice = rawMax !== null && rawMax !== "" && Number.isFinite(Number(rawMax)) ? Number(rawMax) : null;

    const payload = await loadLiveFlashDeals({ categoryId, limit, page, sort, bypassCache });
    const filteredItems = payload.items.filter((item) => {
      if (minPrice !== null && item.price < minPrice) return false;
      if (maxPrice !== null && item.price > maxPrice) return false;
      return true;
    });
    return NextResponse.json({
      success: true,
      ...payload,
      items: filteredItems,
      total: filteredItems.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erro ao carregar Ofertas Relâmpago";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
