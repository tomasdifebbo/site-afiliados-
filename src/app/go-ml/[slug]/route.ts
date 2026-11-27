import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import {
  buildMercadoLivreAffiliateUrl,
  isStrictSameProduct,
  verifyMercadoLivreProductInStock,
} from "@/lib/mercadolivre";
import {
  buildMlCleanSearchUrl,
  resolveMercadoLivreWithAI,
  sanitizeQueryFallback,
} from "@/lib/mercadolivreAI";

/**
 * Redireciona diretamente para a página do produto no Mercado Livre (/p/MLB...)
 * identificada em segundo plano como a opção disponível mais barata, e registra o clique.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const preResolvedMlb = request.nextUrl.searchParams.get("mlb")?.trim();

  let product = await prisma.product.findUnique({
    where: { slug },
    select: { id: true, name: true, price: true, mlTitle: true, mlPrice: true, mlLink: true, mlAffiliateLink: true },
  });

  if (!product) {
    try {
      const decodedSlug = decodeURIComponent(slug);
      product = await prisma.product.findFirst({
        where: {
          OR: [
            { slug: decodedSlug },
            { itemId: slug },
            { id: slug },
            { name: { contains: decodedSlug } },
          ],
        },
        select: { id: true, name: true, price: true, mlTitle: true, mlPrice: true, mlLink: true, mlAffiliateLink: true },
      });
    } catch {}
  }

  // 1. Se o card em segundo plano já identificou e validou o ID do produto mais barato (?mlb=MLB...), abre direto!
  if (preResolvedMlb && /^MLB\d{6,12}$/.test(preResolvedMlb)) {
    const directUrl = `https://www.mercadolivre.com.br/p/${preResolvedMlb}`;
    const origin = request.nextUrl.searchParams.get("origin") || "direct";
    const device = /mobile/i.test(request.headers.get("user-agent") || "") ? "mobile" : "desktop";
    if (product) {
      prisma.click
        .create({ data: { productId: product.id, origin: `ml_${origin}`, device } })
        .catch(() => {});
    }
    return NextResponse.redirect(buildMercadoLivreAffiliateUrl(directUrl, product?.mlAffiliateLink));
  }

  const queryName = request.nextUrl.searchParams.get("q")?.trim();
  const searchName = product?.name || queryName || decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();

  let targetUrl = product?.mlAffiliateLink || product?.mlLink;
  let isVerifiedDirectProduct = false;

  if (targetUrl) {
    if (product?.mlAffiliateLink && product.mlAffiliateLink.startsWith("http")) {
      isVerifiedDirectProduct = true;
    } else if (targetUrl.includes("produto.mercadolivre.com.br")) {
      isVerifiedDirectProduct = true;
    } else if (targetUrl.includes("/p/MLB")) {
      const [inStock, sameProd] = await Promise.all([
        verifyMercadoLivreProductInStock(targetUrl),
        Promise.resolve(!product?.mlTitle || isStrictSameProduct(searchName, product.mlTitle)),
      ]);
      if (inStock && sameProd) {
        isVerifiedDirectProduct = true;
      } else {
        targetUrl = null;
      }
    }
  }

  if (!isVerifiedDirectProduct) {
    try {
      const aiResult = await resolveMercadoLivreWithAI(searchName, product?.price);
      if (aiResult?.url) {
        targetUrl = aiResult.url;
        if (product) {
          prisma.product
            .update({
              where: { id: product.id },
              data:
                aiResult.type === "direct_product"
                  ? {
                      mlLink: aiResult.url,
                      mlItemId: aiResult.matchedId,
                      mlTitle: aiResult.matchedTitle,
                      mlPrice: aiResult.matchedPrice ?? product.mlPrice,
                      mlCheckedAt: new Date(),
                    }
                  : {
                      mlLink: aiResult.url,
                      mlItemId: null,
                      mlTitle: sanitizeQueryFallback(product.name).slice(0, 60),
                    },
            })
            .catch(() => {});
        }
      }
    } catch (e) {
      console.warn("Erro ao buscar produto com IA no ML:", e);
    }
  }

  if (!targetUrl) {
    targetUrl = buildMlCleanSearchUrl(sanitizeQueryFallback(searchName));
  }

  const origin = request.nextUrl.searchParams.get("origin") || "direct";
  const device = /mobile/i.test(request.headers.get("user-agent") || "") ? "mobile" : "desktop";

  if (product) {
    prisma.click
      .create({ data: { productId: product.id, origin: `ml_${origin}`, device } })
      .catch((err: Error) => console.error("Tracking Error (ML):", err));
  }

  return NextResponse.redirect(buildMercadoLivreAffiliateUrl(targetUrl, product?.mlAffiliateLink));
}
