import { prisma } from "@/lib/prisma";

export const VALID_CLICK_DAYS = [7, 30, 90, 0] as const;
export type ClickPeriodDays = (typeof VALID_CLICK_DAYS)[number];

export function normalizeClickDays(raw: unknown): ClickPeriodDays {
  const n = typeof raw === "number" ? raw : parseInt(String(raw ?? "30"), 10);
  if (n === 0 || n === 7 || n === 30 || n === 90) return n;
  return 30;
}

export interface MostClickedProductRecord {
  id: string;
  name: string;
  slug: string;
  price: number;
  imageUrl: string;
  affiliateLink: string;
  itemId: string | null;
  shopId: string | null;
  sales: number;
  ratingStar: number;
  discountRate: number | null;
  commissionRate: number | null;
  videoUrl: string | null;
  categoryId: string;
  categoryName: string;
  clicks: number;
}

/**
 * Ordena produtos carregados do Prisma seguindo exatamente a ordem de cliques
 * retornada pelo groupBy (sem mutar os arrays de entrada).
 */
export function mergeProductsWithClickCounts<
  T extends { id: string }
>(
  grouped: ReadonlyArray<{ productId: string; clicks: number }>,
  products: readonly T[]
): Array<T & { clicks: number }> {
  const byId = new Map(products.map((p) => [p.id, p]));
  const ordered: Array<T & { clicks: number }> = [];
  for (const row of grouped) {
    const prod = byId.get(row.productId);
    if (!prod) continue;
    ordered.push({ ...prod, clicks: row.clicks });
  }
  return ordered;
}

/**
 * Busca os produtos mais clicados no site dentro do período (7, 30, 90 dias ou 0 = todo período).
 * Quando `padToLimit` é true e há menos itens clicados no período do que `limit`, completa
 * primeiro com mais clicados de todo o período e depois com mais vendidos do catálogo.
 */
export async function getMostClickedProducts(options: {
  days?: number;
  limit?: number;
  padToLimit?: boolean;
} = {}): Promise<{
  days: ClickPeriodDays;
  clickedCountInPeriod: number;
  products: MostClickedProductRecord[];
}> {
  const days = normalizeClickDays(options.days);
  const limit = Math.min(50, Math.max(1, options.limit ?? 20));
  const padToLimit = Boolean(options.padToLimit);

  const whereClause =
    days > 0 ? { timestamp: { gte: new Date(Date.now() - days * 24 * 3600 * 1000) } } : undefined;

  const grouped = await prisma.click.groupBy({
    by: ["productId"],
    where: whereClause,
    _count: { productId: true },
    orderBy: { _count: { productId: "desc" } },
    take: limit,
  });

  const groupedSimple = grouped.map((g) => ({
    productId: g.productId,
    clicks: g._count.productId,
  }));

  const rawProducts =
    groupedSimple.length > 0
      ? await prisma.product.findMany({
          where: { id: { in: groupedSimple.map((g) => g.productId) } },
          include: { category: { select: { name: true } } },
        })
      : [];

  const toRecord = (p: (typeof rawProducts)[number], clicks: number): MostClickedProductRecord => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    price: Number(p.price) || 0,
    imageUrl: p.imageUrl || "",
    affiliateLink: p.affiliateLink || "",
    itemId: p.itemId || null,
    shopId: p.shopId || null,
    sales: p.sales || 0,
    ratingStar: p.ratingStar || 4.8,
    discountRate: p.discountRate ?? null,
    commissionRate: p.commissionRate ?? null,
    videoUrl: p.videoUrl || null,
    categoryId: p.categoryId,
    categoryName: p.category?.name || "Mais Clicados",
    clicks,
  });

  const merged = mergeProductsWithClickCounts(
    groupedSimple,
    rawProducts.map((p) => toRecord(p, 0))
  );
  const clickedCountInPeriod = merged.length;

  const finalList: MostClickedProductRecord[] = [...merged];
  const usedIds = new Set(finalList.map((p) => p.id));

  // Se o operador pediu Top N (ex.: Top 10) e houve menos cliques no período curto,
  // completa primeiro com mais clicados de todo o período
  if (padToLimit && finalList.length < limit && days > 0) {
    const allTimeGrouped = await prisma.click.groupBy({
      by: ["productId"],
      _count: { productId: true },
      orderBy: { _count: { productId: "desc" } },
      take: limit * 2,
    });
    const extraIds = allTimeGrouped
      .filter((g) => !usedIds.has(g.productId))
      .slice(0, limit - finalList.length);

    if (extraIds.length > 0) {
      const extraProds = await prisma.product.findMany({
        where: { id: { in: extraIds.map((g) => g.productId) } },
        include: { category: { select: { name: true } } },
      });
      const extraMerged = mergeProductsWithClickCounts(
        extraIds.map((g) => ({ productId: g.productId, clicks: g._count.productId })),
        extraProds.map((p) => toRecord(p, 0))
      );
      for (const item of extraMerged) {
        if (finalList.length >= limit) break;
        if (!usedIds.has(item.id)) {
          usedIds.add(item.id);
          finalList.push(item);
        }
      }
    }
  }

  // Último fallback caso ainda falte algum produto para completar o Top N solicitado
  if (padToLimit && finalList.length < limit) {
    const topCatalog = await prisma.product.findMany({
      where: {
        id: { notIn: [...usedIds] },
        price: { gt: 0 },
        imageUrl: { not: "" },
      },
      include: { category: { select: { name: true } } },
      orderBy: [{ sales: "desc" }, { ratingStar: "desc" }],
      take: limit - finalList.length,
    });
    for (const p of topCatalog) {
      finalList.push(toRecord(p, 0));
    }
  }

  return {
    days,
    clickedCountInPeriod,
    products: finalList.slice(0, limit),
  };
}

/** Busca um único produto do catálogo por ID já enriquecido com sua contagem de cliques. */
export async function getProductByIdWithClicks(productId: string, days = 30): Promise<MostClickedProductRecord | null> {
  const prod = await prisma.product.findUnique({
    where: { id: productId },
    include: { category: { select: { name: true } } },
  });
  if (!prod) return null;

  const cleanDays = normalizeClickDays(days);
  const clicks = await prisma.click.count({
    where: {
      productId: prod.id,
      ...(cleanDays > 0 ? { timestamp: { gte: new Date(Date.now() - cleanDays * 24 * 3600 * 1000) } } : {}),
    },
  });

  return {
    id: prod.id,
    name: prod.name,
    slug: prod.slug,
    price: Number(prod.price) || 0,
    imageUrl: prod.imageUrl || "",
    affiliateLink: prod.affiliateLink || "",
    itemId: prod.itemId || null,
    shopId: prod.shopId || null,
    sales: prod.sales || 0,
    ratingStar: prod.ratingStar || 4.8,
    discountRate: prod.discountRate ?? null,
    commissionRate: prod.commissionRate ?? null,
    videoUrl: prod.videoUrl || null,
    categoryId: prod.categoryId,
    categoryName: prod.category?.name || "Mais Clicados",
    clicks,
  };
}
