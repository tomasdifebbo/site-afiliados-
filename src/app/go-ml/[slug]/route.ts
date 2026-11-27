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

/** Redireciona para o anúncio equivalente e comprovadamente em estoque no Mercado Livre (com link de afiliado) e registra o clique. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let product = await prisma.product.findUnique({
    where: { slug },
    select: { id: true, name: true, price: true, mlTitle: true, mlLink: true, mlAffiliateLink: true },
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
        select: { id: true, name: true, price: true, mlTitle: true, mlLink: true, mlAffiliateLink: true },
      });
    } catch {}
  }

  const queryName = request.nextUrl.searchParams.get("q")?.trim();
  const searchName = product?.name || queryName || decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();

  let targetUrl = product?.mlAffiliateLink || product?.mlLink;
  let isVerifiedDirectProduct = false;

  // Se o banco já tinha um link manual de afiliado (/sec/ ou produto.mercadolivre.com.br), mantém;
  // se era um link de catálogo (/p/MLB...), verifica se realmente está em estoque e se é o mesmo produto!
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

  // Se não temos um link direto auditado e com estoque ativo comprovado,
  // executa a resolução com IA + filtro estrito de estoque e equivalência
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

  // Fallback seguro caso tudo falhe (sem truncar palavras ao meio)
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
