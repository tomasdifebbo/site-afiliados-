import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  buildMercadoLivreAffiliateUrl,
  isStrictSameProduct,
  verifyMercadoLivreProductInStock,
} from "@/lib/mercadolivre";
import { resolveMercadoLivreWithAI } from "@/lib/mercadolivreAI";

/**
 * GET /api/mercadolivre/resolve?slug=...&q=...&price=...
 * Executado em segundo plano pelos cards de comparação de preço:
 * 1. Busca no Mercado Livre os anúncios equivalentes ao produto da Shopee.
 * 2. Verifica se o anúncio está disponível em estoque (!no-bids) e identifica o mais barato.
 * 3. Retorna o preço validado e o ID/URL direta da página do produto (/p/MLB...) para o card no site.
 */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim() || "";
  const queryName = request.nextUrl.searchParams.get("q")?.trim() || "";
  const rawPrice = Number(request.nextUrl.searchParams.get("price") || 0);

  let product = slug
    ? await prisma.product
        .findUnique({
          where: { slug },
          select: {
            id: true,
            name: true,
            price: true,
            mlItemId: true,
            mlTitle: true,
            mlPrice: true,
            mlLink: true,
            mlAffiliateLink: true,
          },
        })
        .catch(() => null)
    : null;

  if (!product && slug) {
    try {
      const decodedSlug = decodeURIComponent(slug);
      product = await prisma.product.findFirst({
        where: {
          OR: [{ slug: decodedSlug }, { itemId: slug }, { id: slug }],
        },
        select: {
          id: true,
          name: true,
          price: true,
          mlItemId: true,
          mlTitle: true,
          mlPrice: true,
          mlLink: true,
          mlAffiliateLink: true,
        },
      });
    } catch {}
  }

  const searchName =
    product?.name || queryName || decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
  const shopeePrice = product?.price || (rawPrice > 0 ? rawPrice : undefined);

  if (!searchName) {
    return NextResponse.json({ success: false, error: "Produto não informado" }, { status: 400 });
  }

  // Se o produto no banco já tem um link direto /p/MLB..., verifica se continua disponível e equivalente
  const existingUrl = product?.mlAffiliateLink || product?.mlLink;
  if (existingUrl && existingUrl.includes("/p/MLB")) {
    const [inStock, sameProd] = await Promise.all([
      verifyMercadoLivreProductInStock(existingUrl),
      Promise.resolve(!product?.mlTitle || isStrictSameProduct(searchName, product.mlTitle)),
    ]);

    if (inStock && sameProd) {
      const mlbMatch = existingUrl.match(/MLB\d{6,12}/);
      return NextResponse.json({
        success: true,
        type: "direct_product",
        url: buildMercadoLivreAffiliateUrl(existingUrl, product?.mlAffiliateLink),
        matchedId: product?.mlItemId || mlbMatch?.[0] || null,
        matchedTitle: product?.mlTitle || searchName,
        price: product?.mlPrice && product.mlPrice > 0 ? product.mlPrice : null,
        checkedAt: new Date().toISOString(),
      });
    }
  }

  // Resolve em segundo plano via IA + Catálogo verificado em estoque + Best Sellers da categoria
  const aiResult = await resolveMercadoLivreWithAI(searchName, shopeePrice);
  const resolvedPrice =
    aiResult.matchedPrice && aiResult.matchedPrice > 0
      ? aiResult.matchedPrice
      : product?.mlPrice && product.mlPrice > 0
      ? product.mlPrice
      : null;
  const checkedAt = new Date();

  if (product && aiResult.url) {
    await prisma.product
      .update({
        where: { id: product.id },
        data:
          aiResult.type === "direct_product"
            ? {
                mlLink: aiResult.url,
                mlItemId: aiResult.matchedId || null,
                mlTitle: aiResult.matchedTitle || null,
                mlPrice: resolvedPrice ?? product.mlPrice,
                mlCheckedAt: checkedAt,
              }
            : {
                mlLink: aiResult.url,
                mlItemId: null,
                mlPrice: resolvedPrice ?? product.mlPrice,
                mlCheckedAt: checkedAt,
              },
      })
      .catch(() => {});
  }

  return NextResponse.json({
    success: true,
    type: aiResult.type,
    url: buildMercadoLivreAffiliateUrl(aiResult.url, product?.mlAffiliateLink),
    matchedId: aiResult.matchedId || null,
    matchedTitle: aiResult.matchedTitle || null,
    price: resolvedPrice,
    checkedAt: checkedAt.toISOString(),
  });
}
