import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  extractYouTubeId,
  getYouTubeAchadinhos,
  identifyProductsInVideo,
} from "@/lib/youtubeAchadinhos";

export const maxDuration = 60;

/**
 * GET /api/admin/youtube/achadinhos
 *   ?q=achadinhos da shopee   termo de busca no YouTube
 *   &videos=8                 quantidade de vídeos com produtos (1-15)
 *   &recent=1                 1 = mais recentes primeiro, 0 = relevância
 *   &force=1                  ignora o cache de 30 min
 *   &url=<link do YouTube>    analisa um vídeo específico
 *
 * Retorna os vídeos encontrados com os produtos da Shopee identificados em cada um,
 * e `nodes` (lista única de produtos) no mesmo formato da busca da Shopee.
 */
export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const sp = req.nextUrl.searchParams;

  try {
    let videos;
    const url = sp.get("url")?.trim();

    if (url) {
      const videoId = extractYouTubeId(url);
      if (!videoId) {
        return NextResponse.json({ success: false, error: "Link do YouTube inválido." }, { status: 400 });
      }
      const single = await identifyProductsInVideo(
        {
          videoId,
          title: "",
          channel: "",
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          isShort: url.includes("/shorts/"),
        },
        25
      );
      videos = [single];
    } else {
      videos = await getYouTubeAchadinhos({
        query: sp.get("q") || undefined,
        maxVideos: Number(sp.get("videos")) || 8,
        recent: sp.get("recent") !== "0",
        force: sp.get("force") === "1",
      });
    }

    const seen = new Set<string>();
    const nodes = videos.flatMap((v) => v.products).filter((p) => {
      const k = String(p.itemId);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    return NextResponse.json({
      success: true,
      totalVideos: videos.length,
      totalProducts: nodes.length,
      videos,
      nodes,
    });
  } catch (e: any) {
    console.error("Erro em Achadinhos do YouTube:", e);
    return NextResponse.json(
      { success: false, error: e?.message || "Erro ao buscar achadinhos do YouTube." },
      { status: 500 }
    );
  }
}
