import { NextRequest, NextResponse } from "next/server";
import { getDailyTrendingSearches } from "@/lib/trendingSearches";

export const dynamic = "force-dynamic";

/**
 * GET /api/shopee/trending-searches?limit=24
 * Retorna os termos de "Buscas em alta hoje na Shopee" (atualizados diariamente com cache 12h).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawLimit = parseInt(searchParams.get("limit") || "24", 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(30, Math.max(4, rawLimit)) : 24;

  try {
    const payload = await getDailyTrendingSearches(limit);
    return NextResponse.json(
      {
        success: true,
        ...payload,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=43200",
        },
      }
    );
  } catch (err: any) {
    console.error("[trending-searches] Erro:", err?.message || err);
    return NextResponse.json(
      { success: false, error: "Não foi possível carregar buscas em alta." },
      { status: 500 }
    );
  }
}
