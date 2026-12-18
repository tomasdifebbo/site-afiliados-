import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { searchProductOffers } from "@/lib/shopee";
import { generateSingleItemNarration } from "@/lib/geminiTechZoneScript";
import { extractShopeeProductVideo } from "@/lib/shopeeVideoExtractor";
import { DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";

function parseShopeeIds(input: string): { shopId?: string; itemId?: string } {
  const m1 = input.match(/product\/(\d+)\/(\d+)/i);
  if (m1) return { shopId: m1[1], itemId: m1[2] };
  const m2 = input.match(/-i\.(\d+)\.(\d+)/i);
  if (m2) return { shopId: m2[1], itemId: m2[2] };
  return {};
}

/**
 * POST /api/admin/youtube/add-product
 * Permite adicionar manualmente um produto específico ao roteiro 16:9
 * colando um link da Shopee ou digitando o nome do produto.
 */
export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const rawInput = String(body?.queryOrUrl || "").trim();
    const pos = Math.max(1, Number(body?.position) || 1);
    const tryExtractVideo = body?.extractVideo !== false && !process.env.VERCEL;
    const siteUrl = String(body?.siteUrl || DEFAULT_SITE_URL);

    if (!rawInput) {
      return NextResponse.json({ error: "Cole um link da Shopee ou digite o nome do produto." }, { status: 400 });
    }

    let resolvedUrl = rawInput;
    if (/^https?:\/\/(s\.shopee|shope\.ee)/i.test(rawInput)) {
      try {
        const res = await fetch(rawInput, { redirect: "follow", signal: AbortSignal.timeout(10000) });
        if (res.url) resolvedUrl = res.url;
      } catch {}
    }

    const { shopId, itemId } = parseShopeeIds(resolvedUrl);
    let node: any = null;

    if (itemId) {
      const search = await searchProductOffers({
        itemId,
        shopId,
        limit: 5,
      });
      node = search.nodes?.[0] || null;
    }

    if (!node) {
      const cleanQuery = rawInput.replace(/https?:\/\/\S+/g, "").trim() || rawInput;
      const search = await searchProductOffers({
        keyword: cleanQuery,
        sortType: 2,
        limit: 8,
      });
      node = search.nodes?.[0] || null;
    }

    if (!node) {
      return NextResponse.json(
        { error: "Não encontramos esse produto na API da Shopee. Tente outro termo ou link direto." },
        { status: 404 }
      );
    }

    const priceNum = parseFloat(node.price) || 0;
    const origPrice = node.priceMax ? parseFloat(node.priceMax) : null;
    const discountRate =
      node.priceDiscountRate ||
      (origPrice && origPrice > priceNum ? Math.round((1 - priceNum / origPrice) * 100) : null);

    let sellerVideoUrl: string | null = null;
    if (tryExtractVideo && node.shopId && node.itemId) {
      try {
        const ext = await extractShopeeProductVideo(`https://shopee.com.br/product/${node.shopId}/${node.itemId}`, {
          timeoutMs: 22000,
        });
        if (ext.success && ext.videoUrl) sellerVideoUrl = ext.videoUrl;
      } catch {}
    }

    const slug = node.productName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);

    const product = {
      id: String(node.itemId),
      itemId: String(node.itemId),
      shopId: String(node.shopId),
      slug,
      categoryName: "Adicionado Manual",
      name: node.productName,
      price: priceNum,
      originalPrice: origPrice,
      ratingStar: parseFloat(node.ratingStar) || 4.8,
      sales: node.sales || 0,
      discountRate,
      discount: discountRate,
      imageUrl: node.imageUrl,
      videoUrl: sellerVideoUrl,
      sellerVideoUrl,
      affiliateLink: node.offerLink || node.productLink,
      link: node.offerLink || node.productLink || `${siteUrl}/go/${slug}`,
    };

    const scriptItem = await generateSingleItemNarration({
      product: {
        name: product.name,
        price: product.price,
        sales: product.sales,
        ratingStar: product.ratingStar,
        discountRate: product.discountRate,
      },
      pos,
      categoryName: product.categoryName,
    });

    return NextResponse.json({
      success: true,
      product,
      scriptItem,
    });
  } catch (err: any) {
    console.error("[add-product] Erro:", err);
    return NextResponse.json({ error: err.message || "Erro ao adicionar produto" }, { status: 500 });
  }
}
