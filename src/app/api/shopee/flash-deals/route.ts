import { NextRequest, NextResponse } from "next/server";
import { FlashDealsSort, loadLiveFlashDeals } from "@/lib/flashDealsService";

export const dynamic = "force-dynamic";

const ALLOWED_SORTS = new Set<FlashDealsSort>(["popular", "discount", "price_asc", "sales"]);

/**
 * GET /api/shopee/flash-deals?categoryId=0&limit=36&sort=popular&refresh=1
 * Retorna os itens em Oferta Relâmpago ao vivo da Shopee (com fallback resiliente em 3 níveis).
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const rawCat = Number(searchParams.get("categoryId") || 0);
    const categoryId = Number.isFinite(rawCat) && rawCat >= 0 ? Math.floor(rawCat) : 0;
    const rawLimit = Number(searchParams.get("limit") || 36);
    const limit = Math.min(48, Math.max(8, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 36));
    const rawSort = (searchParams.get("sort") || "popular") as FlashDealsSort;
    const sort: FlashDealsSort = ALLOWED_SORTS.has(rawSort) ? rawSort : "popular";
    const bypassCache = searchParams.get("refresh") === "1";

    const payload = await loadLiveFlashDeals({ categoryId, limit, sort, bypassCache });
    return NextResponse.json({
      success: true,
      ...payload,
      total: payload.items.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erro ao carregar Ofertas Relâmpago";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
