import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { extractShopeeProductVideo } from "@/lib/shopeeVideoExtractor";

interface InputProduct {
  id?: string;
  itemId?: string | number;
  shopId?: string | number;
  slug?: string;
  name: string;
  link?: string;
  affiliateLink?: string;
  sellerVideoUrl?: string | null;
  videoUrl?: string | null;
  [key: string]: unknown;
}

/**
 * POST /api/admin/youtube/extract-videos-batch
 * Busca vídeos reais da Shopee em lotes paralelos de 3 para todos os produtos
 * de uma lista de vídeo 16:9 que ainda estejam sem `sellerVideoUrl`.
 */
export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const inputProducts: InputProduct[] = Array.isArray(body?.products) ? body.products : [];
    if (inputProducts.length === 0) {
      return NextResponse.json({ error: "Nenhum produto informado para extração." }, { status: 400 });
    }

    if (process.env.VERCEL) {
      return NextResponse.json(
        {
          error:
            "A extração automática de vídeos com navegador roda no computador local (http://localhost:3000/admin/youtube). Na nuvem você pode colar links diretos (.mp4 / vod.susercontent.com) em cada card.",
        },
        { status: 400 }
      );
    }

    const updatedProducts = inputProducts.map((p) => ({ ...p }));
    const toExtractIndices: number[] = [];

    // 1. Verifica primeiro se já existe vídeo salvo no banco (Product ou DarkVideo)
    for (let i = 0; i < updatedProducts.length; i++) {
      const p = updatedProducts[i];
      if (p.sellerVideoUrl || p.videoUrl) {
        const existing = String(p.sellerVideoUrl || p.videoUrl);
        p.sellerVideoUrl = existing;
        p.videoUrl = existing;
        continue;
      }

      try {
        const dbProd = p.itemId
          ? await prisma.product.findUnique({ where: { itemId: String(p.itemId) } })
          : p.id
          ? await prisma.product.findUnique({ where: { id: String(p.id) } })
          : p.slug
          ? await prisma.product.findUnique({ where: { slug: String(p.slug) } })
          : null;

        if (dbProd?.videoUrl) {
          p.sellerVideoUrl = dbProd.videoUrl;
          p.videoUrl = dbProd.videoUrl;
          if (!p.shopId && dbProd.shopId) p.shopId = dbProd.shopId;
          if (!p.itemId && dbProd.itemId) p.itemId = dbProd.itemId;
          continue;
        }
        if (dbProd) {
          if (!p.shopId && dbProd.shopId) p.shopId = dbProd.shopId;
          if (!p.itemId && dbProd.itemId) p.itemId = dbProd.itemId;
        }
      } catch {}

      try {
        const dv = await prisma.darkVideo.findFirst({
          where: p.id
            ? { OR: [{ productId: String(p.id) }, { productName: p.name }] }
            : { productName: p.name },
          orderBy: { updatedAt: "desc" },
          select: { sellerVideoUrl: true },
        });
        if (dv?.sellerVideoUrl) {
          p.sellerVideoUrl = dv.sellerVideoUrl;
          p.videoUrl = dv.sellerVideoUrl;
          continue;
        }
      } catch {}

      toExtractIndices.push(i);
    }

    // 2. Extrai os restantes via Puppeteer Stealth em lotes paralelos de 3
    for (let b = 0; b < toExtractIndices.length; b += 3) {
      const batch = toExtractIndices.slice(b, b + 3);
      await Promise.all(
        batch.map(async (idx) => {
          const p = updatedProducts[idx];
          const targetUrl =
            p.shopId && p.itemId
              ? `https://shopee.com.br/product/${p.shopId}/${p.itemId}`
              : String(p.affiliateLink || p.link || "");
          if (!targetUrl) return;

          try {
            const ext = await extractShopeeProductVideo(targetUrl, { timeoutMs: 28000 });
            if (ext.success && ext.videoUrl) {
              p.sellerVideoUrl = ext.videoUrl;
              p.videoUrl = ext.videoUrl;

              // Persiste no banco para nunca mais precisar extrair este item
              if (p.itemId) {
                await prisma.product
                  .update({ where: { itemId: String(p.itemId) }, data: { videoUrl: ext.videoUrl } })
                  .catch(() => {});
              } else if (p.id) {
                await prisma.product
                  .update({ where: { id: String(p.id) }, data: { videoUrl: ext.videoUrl } })
                  .catch(() => {});
              }
            }
          } catch {}
        })
      );
    }

    const withVideoCount = updatedProducts.filter((p) => Boolean(p.sellerVideoUrl)).length;
    const missingProducts = updatedProducts
      .map((p, idx) => ({
        index: idx,
        number: idx + 1,
        name: p.name,
        shopeeUrl:
          p.shopId && p.itemId
            ? `https://shopee.com.br/product/${p.shopId}/${p.itemId}`
            : String(p.affiliateLink || p.link || ""),
        hasVideo: Boolean(p.sellerVideoUrl),
      }))
      .filter((item) => !item.hasVideo);

    return NextResponse.json({
      success: true,
      products: updatedProducts,
      total: updatedProducts.length,
      withVideoCount,
      missingCount: missingProducts.length,
      missingProducts,
    });
  } catch (err: any) {
    console.error("[extract-videos-batch] Erro:", err);
    return NextResponse.json({ error: err.message || "Erro ao extrair vídeos em lote" }, { status: 500 });
  }
}
