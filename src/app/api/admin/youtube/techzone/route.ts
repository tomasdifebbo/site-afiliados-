import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getTechZoneShopeeProducts } from "@/lib/techzoneProducts";

export const maxDuration = 60;

/**
 * GET /api/admin/youtube/techzone
 *   ?force=1        ignora o cache de 30 min e reanalisa o canal @techzone3887
 *   &maxVideos=5    quantidade de vídeos de gadgets do TechZone a analisar (1-8)
 */
export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const sp = req.nextUrl.searchParams;
  const force = sp.get("force") === "1";
  const maxVideos = Number(sp.get("maxVideos")) || 5;

  try {
    const result = await getTechZoneShopeeProducts({
      maxVideos,
      maxProductsPerVideo: 4,
      force,
    });

    return NextResponse.json({
      success: true,
      channelUrl: result.channelUrl,
      channelId: result.channelId,
      analyzedAt: result.analyzedAt,
      totalVideos: result.videos.length,
      totalProducts: result.nodes.length,
      videos: result.videos,
      nodes: result.nodes,
    });
  } catch (e: any) {
    console.error("[API TechZone] Erro ao analisar canal @techzone3887:", e);
    return NextResponse.json(
      { success: false, error: e?.message || "Erro ao localizar produtos do canal TechZone." },
      { status: 500 }
    );
  }
}
