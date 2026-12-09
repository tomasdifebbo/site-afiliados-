import { prisma } from "@/lib/prisma";
import { after, NextRequest, NextResponse } from "next/server";
import { buildMercadoLivreAffiliateUrl, MIN_EXACT_MATCH_SCORE } from "@/lib/mercadolivre";
import { buildMlCleanSearchUrl, sanitizeQueryFallback } from "@/lib/mercadolivreAI";
import { isAllowedAffiliateUrl } from "@/lib/affiliateUrl";

function isDirectProductLink(url?: string | null): boolean {
  if (!url) return false;
  return url.includes("/p/MLB") || url.includes("produto.mercadolivre.com.br");
}

function hasVerifiedExactMatch(product: {
  mlPrice?: number | null;
  mlLink?: string | null;
  mlAffiliateLink?: string | null;
  mlMatchScore?: number | null;
} | null): boolean {
  if (!product || !product.mlPrice || product.mlPrice <= 0) return false;
  if (product.mlAffiliateLink && product.mlAffiliateLink.startsWith("http")) return true;
  return (
    isDirectProductLink(product.mlLink) &&
    typeof product.mlMatchScore === "number" &&
    product.mlMatchScore >= MIN_EXACT_MATCH_SCORE
  );
}

function safeMlRedirectUrl(candidate: string, fallbackQuery: string): string {
  if (isAllowedAffiliateUrl(candidate)) {
    return candidate;
  }
  const fallback = buildMlCleanSearchUrl(sanitizeQueryFallback(fallbackQuery));
  return buildMercadoLivreAffiliateUrl(fallback, null);
}

/**
 * Modo híbrido de redirecionamento Mercado Livre:
 * - Se o produto tiver match EXATO verificado com preço real (score >= 0.72 ou link manual),
 *   redireciona para o anúncio exato com link de afiliado.
 * - Caso contrário, redireciona imediatamente para a lista de produtos similares
 *   (lista.mercadolivre.com.br/...) com os parâmetros de afiliado configurados.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const productSelect = {
    id: true,
    name: true,
    mlLink: true,
    mlAffiliateLink: true,
    mlPrice: true,
    mlMatchScore: true,
  };

  let product = await prisma.product.findUnique({
    where: { slug },
    select: productSelect,
  });

  let decodedSlug = slug;
  try {
    decodedSlug = decodeURIComponent(slug);
  } catch {}

  if (!product) {
    try {
      product = await prisma.product.findFirst({
        where: {
          OR: [
            { slug: decodedSlug },
            { itemId: slug },
            { id: slug },
            { name: { contains: decodedSlug } },
          ],
        },
        select: productSelect,
      });
    } catch {}
  }

  const queryName = request.nextUrl.searchParams.get("q")?.trim();
  const searchName = product?.name || queryName || decodedSlug.replace(/[-_]+/g, " ").trim();
  const origin = request.nextUrl.searchParams.get("origin") || "direct";
  const device = /mobile/i.test(request.headers.get("user-agent") || "") ? "mobile" : "desktop";

  let candidate: string;
  if (hasVerifiedExactMatch(product)) {
    candidate = buildMercadoLivreAffiliateUrl(product?.mlLink || "", product?.mlAffiliateLink);
  } else {
    const cleanQuery = sanitizeQueryFallback(searchName);
    const searchUrl = buildMlCleanSearchUrl(cleanQuery);
    candidate = buildMercadoLivreAffiliateUrl(searchUrl, null);
  }

  const finalUrl = safeMlRedirectUrl(candidate, searchName);

  if (product) {
    const productId = product.id;
    after(async () => {
      try {
        await prisma.click.create({
          data: { productId, origin: `ml_${origin}`, device },
        });
      } catch (err) {
        console.error("Tracking Error (ML):", err);
      }
    });
  }

  return NextResponse.redirect(finalUrl);
}
