import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { extractShopeeProductVideo } from "@/lib/shopeeVideoExtractor";

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const { url, productId, darkVideoId, fallbackImageUrl } = body || {};

    let targetUrl = typeof url === "string" ? url.trim() : "";
    let primaryImage = typeof fallbackImageUrl === "string" ? fallbackImageUrl.trim() : "";

    if (!targetUrl && darkVideoId) {
      const darkItem = await prisma.darkVideo.findUnique({ where: { id: darkVideoId } });
      if (darkItem) {
        targetUrl = darkItem.affiliateLink || "";
        primaryImage = primaryImage || darkItem.imageUrl || "";
      }
    }

    if (productId) {
      const product = await prisma.product.findUnique({ where: { id: productId } });
      if (product) {
        primaryImage = primaryImage || product.imageUrl || "";
        if (!targetUrl) {
          targetUrl =
            product.shopId && product.itemId
              ? `https://shopee.com.br/product/${product.shopId}/${product.itemId}`
              : product.affiliateLink || "";
        }
      }
    }

    if (!targetUrl) {
      return NextResponse.json(
        { error: "URL ou identificador do anúncio da Shopee é obrigatório." },
        { status: 400 }
      );
    }

    const extraction = await extractShopeeProductVideo(targetUrl, { timeoutMs: 35000 });
    const merged: string[] = [];
    const pushUnique = (u?: string | null) => {
      if (!u || typeof u !== "string") return;
      const clean = u.trim();
      if (!clean || merged.includes(clean)) return;
      merged.push(clean);
    };

    pushUnique(primaryImage);
    for (const img of extraction.allImages || []) {
      pushUnique(img);
    }

    if (merged.length === 0) {
      return NextResponse.json(
        {
          success: false,
          requiresLogin: Boolean(extraction.requiresLogin),
          desktopUrl: extraction.desktopUrl || null,
          error:
            extraction.error ||
            "Nenhuma foto da galeria foi capturada automaticamente. Suba as fotos do computador ou cole os links das imagens.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      images: merged,
      extractedCount: (extraction.allImages || []).length,
      requiresLogin: Boolean(extraction.requiresLogin),
      desktopUrl: extraction.desktopUrl || null,
    });
  } catch (err: any) {
    console.error("[extract-images] Erro:", err);
    return NextResponse.json(
      { error: err?.message || "Falha ao extrair fotos do anúncio." },
      { status: 500 }
    );
  }
}
