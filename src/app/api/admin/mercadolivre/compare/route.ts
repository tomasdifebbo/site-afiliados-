import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  findBestMatch,
  isMercadoLivreConfigured,
  MIN_EXACT_MATCH_SCORE,
} from "@/lib/mercadolivre";
import { resolveMercadoLivreWithAI } from "@/lib/mercadolivreAI";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET /api/admin/mercadolivre/compare
 * Status da comparação: quantos produtos já foram verificados / casados com match exato real.
 */
export async function GET() {
  const [total, checked, matchedRows] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { mlCheckedAt: { not: null } } }),
    prisma.product.findMany({
      where: {
        mlPrice: { gt: 0 },
        OR: [
          { mlAffiliateLink: { not: null } },
          {
            mlMatchScore: { gte: MIN_EXACT_MATCH_SCORE },
            OR: [
              { mlLink: { contains: "/p/MLB" } },
              { mlLink: { contains: "produto.mercadolivre.com.br" } },
            ],
          },
        ],
      },
      select: { price: true, mlPrice: true },
    }),
  ]);
  const matched = matchedRows.length;
  const mlCheaper = matchedRows.filter((r) => r.price && r.mlPrice && r.mlPrice < r.price).length;

  return NextResponse.json({
    configured: isMercadoLivreConfigured(),
    hasRefreshToken: Boolean(process.env.ML_REFRESH_TOKEN),
    affiliateTag: Boolean(process.env.ML_AFFILIATE_TAG || process.env.ML_AFFILIATE_TOOL),
    tag: process.env.ML_AFFILIATE_TAG || "",
    tool: process.env.ML_AFFILIATE_TOOL || "",
    clientId: process.env.ML_CLIENT_ID || "",
    minScore: MIN_EXACT_MATCH_SCORE,
    total,
    checked,
    matched,
    mlCheaper,
  });
}

interface VerifiedExactMatch {
  id: string;
  title: string;
  price: number;
  permalink: string;
  score: number;
}

async function resolveVerifiedExactMatch(
  name: string,
  shopeePrice?: number | null,
  shopeeImageUrl?: string | null
): Promise<VerifiedExactMatch | null> {
  if (process.env.GEMINI_API_KEY) {
    const ai = await resolveMercadoLivreWithAI(name, shopeePrice, shopeeImageUrl);
    if (
      ai.type === "direct_product" &&
      ai.matchType === "exact" &&
      ai.matchedId &&
      ai.matchedTitle &&
      ai.matchedPrice &&
      ai.matchedPrice > 0 &&
      (ai.matchScore ?? 0) >= MIN_EXACT_MATCH_SCORE
    ) {
      return {
        id: ai.matchedId,
        title: ai.matchedTitle,
        price: ai.matchedPrice,
        permalink: ai.url,
        score: ai.matchScore ?? MIN_EXACT_MATCH_SCORE,
      };
    }
    return null;
  }

  const match = await findBestMatch(name, shopeePrice);
  if (match && match.price > 0 && match.score >= MIN_EXACT_MATCH_SCORE) {
    return {
      id: match.id,
      title: match.title,
      price: match.price,
      permalink: match.permalink,
      score: match.score,
    };
  }
  return null;
}

/**
 * POST /api/admin/mercadolivre/compare
 * Body: { limit?: number (1-50), productIds?: string[], featuredOnly?: boolean, force?: boolean }
 *
 * Processa um lote: para cada produto da Shopee busca o MESMO produto exato no Mercado Livre
 * com preço real da API e grava preço + link + score. Se não confirmar match exato, limpa campos antigos.
 */
export async function POST(req: NextRequest) {
  if (!isMercadoLivreConfigured()) {
    return NextResponse.json(
      { success: false, error: "Defina ML_CLIENT_ID e ML_CLIENT_SECRET no .env e reinicie o servidor." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const limit = Math.min(50, Math.max(1, Number(body?.limit) || 20));
  const productIds: string[] | undefined = Array.isArray(body?.productIds) ? body.productIds : undefined;
  const force = body?.force === true;

  const where: Record<string, unknown> = {};
  if (productIds?.length) where.id = { in: productIds };
  else {
    if (!force) where.mlCheckedAt = null;
    if (body?.featuredOnly) where.isFeatured = true;
  }

  const products = await prisma.product.findMany({
    where,
    orderBy: [{ isFeatured: "desc" }, { sales: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: { id: true, name: true, price: true, imageUrl: true },
  });

  const details: Array<Record<string, unknown>> = [];
  let matched = 0;

  for (const p of products) {
    try {
      const match = await resolveVerifiedExactMatch(p.name, p.price, p.imageUrl);
      await prisma.product.update({
        where: { id: p.id },
        data: match
          ? {
              mlItemId: match.id,
              mlTitle: match.title,
              mlPrice: match.price,
              mlLink: match.permalink,
              mlMatchScore: match.score,
              mlCheckedAt: new Date(),
            }
          : {
              mlItemId: null,
              mlTitle: null,
              mlPrice: null,
              mlLink: null,
              mlMatchScore: null,
              mlCheckedAt: new Date(),
            },
      });

      if (match) matched++;
      details.push({
        id: p.id,
        name: p.name,
        shopeePrice: p.price,
        status: match ? "matched" : "not_found",
        ml: match ? { title: match.title, price: match.price, score: match.score, link: match.permalink } : null,
      });
    } catch (e: unknown) {
      const err = e as { message?: string; status?: number };
      details.push({ id: p.id, name: p.name, status: "error", error: err.message || "Erro desconhecido" });
      if (err.status === 401 || err.status === 403 || err.status === 429) {
        return NextResponse.json(
          {
            success: false,
            error: err.message,
            processed: details.length,
            matched,
            details,
          },
          { status: err.status === 429 ? 429 : 502 }
        );
      }
    }
    await sleep(250);
  }

  const remaining = await prisma.product.count({ where: { mlCheckedAt: null } });

  return NextResponse.json({ success: true, processed: details.length, matched, remaining, details });
}

/**
 * PATCH /api/admin/mercadolivre/compare
 * Body: { productId, mlAffiliateLink?: string | null, clear?: boolean }
 * Ajuste manual: colar link do gerador de afiliados ML ou remover um match errado.
 */
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (!body?.productId) {
    return NextResponse.json({ success: false, error: "productId obrigatório" }, { status: 400 });
  }

  const data = body.clear
    ? { mlItemId: null, mlTitle: null, mlPrice: null, mlLink: null, mlAffiliateLink: null, mlMatchScore: null }
    : { mlAffiliateLink: body.mlAffiliateLink || null };

  const product = await prisma.product.update({ where: { id: body.productId }, data });
  return NextResponse.json({ success: true, product });
}

/**
 * DELETE /api/admin/mercadolivre/compare
 * Limpa matches legados/automáticos (preservando links de afiliado colados manualmente)
 * para permitir reavaliação limpa com o novo motor rigoroso.
 */
export async function DELETE() {
  const result = await prisma.product.updateMany({
    where: {
      OR: [{ mlAffiliateLink: null }, { mlAffiliateLink: "" }],
    },
    data: {
      mlItemId: null,
      mlTitle: null,
      mlPrice: null,
      mlLink: null,
      mlMatchScore: null,
      mlCheckedAt: null,
    },
  });

  return NextResponse.json({ success: true, cleared: result.count });
}
