import { fetchShopeeFlashSaleSessions, FlashSaleCategory } from "@/lib/shopee";

export interface LocalCategoryInput {
  id: string;
  name: string;
  slug: string;
  productCount: number;
  thumbUrl: string | null;
  topSalesSum?: number;
  weeklyClicks?: number;
}

export interface TrendingCategoryItem {
  id: string;
  name: string;
  slug: string;
  productCount: number;
  thumbUrl: string | null;
  rank: number;
  isLiveShopeeRanked: boolean;
}

const SHOPEE_RANK_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora
let cachedShopeeCategories: { categories: FlashSaleCategory[]; expiresAt: number } | null = null;

export function clearTrendingCategoriesCache(): void {
  cachedShopeeCategories = null;
}

function normalizeLabel(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const IGNORED_SHOPEE_CATS = new Set([
  "mais populares",
  "lojas oficiais",
  "ofertas internacionais",
  "mais ofertas locais",
]);

/** Mapeia um nome de categoria em alta na Shopee para os slugs locais correspondentes. */
const SHOPEE_TO_LOCAL_SLUG_RULES: Array<{ test: RegExp; slugs: string[] }> = [
  { test: /\bmoda feminina\b/, slugs: ["moda-feminina"] },
  { test: /\bmoda masculina\b/, slugs: ["moda-masculina"] },
  { test: /\bbeleza|cuidado pessoal\b/, slugs: ["beleza---cuidados"] },
  { test: /\bcasa|cozinha\b/, slugs: ["casa---eletro"] },
  { test: /\bcelulares|dispositivos|smartphone\b/, slugs: ["celulares---gadgets"] },
  { test: /\beletronicos|eletrodomesticos\b/, slugs: ["eletrodomesticos", "audio"] },
  { test: /\baudio|som|fone\b/, slugs: ["audio"] },
  { test: /\bmercado|pets|pet\b/, slugs: ["pets", "alimentos---bebidas"] },
  { test: /\bbebe|mamae\b/, slugs: ["mamae---bebe"] },
  { test: /\bcalcados masculinos\b/, slugs: ["calcados-masculinos"] },
  { test: /\bcalcados femininos\b/, slugs: ["calcados-femininos"] },
  { test: /\bcalcados|tenis|sapato\b/, slugs: ["calcados-masculinos", "calcados-femininos"] },
  { test: /\bbolsas femininas\b/, slugs: ["bolsas-femininas"] },
  { test: /\bbolsas masculinas\b/, slugs: ["bolsas-masculinas"] },
  { test: /\bbolsas|mochila\b/, slugs: ["bolsas-femininas", "bolsas-masculinas"] },
  { test: /\bviagem|malas\b/, slugs: ["viagem---malas"] },
  { test: /\brelogios\b/, slugs: ["relogios"] },
  { test: /\bsaude\b/, slugs: ["saude"] },
  { test: /\binfantil|brinquedos\b/, slugs: ["moda-infantil"] },
  { test: /\bgames|consoles|computadores\b/, slugs: ["games---consoles"] },
  { test: /\bmoda|acessorios\b/, slugs: ["moda---acessorios"] },
];

function matchShopeeCategoryToSlugs(shopeeCatName: string): string[] {
  const norm = normalizeLabel(shopeeCatName);
  if (!norm || IGNORED_SHOPEE_CATS.has(norm)) return [];

  for (const rule of SHOPEE_TO_LOCAL_SLUG_RULES) {
    if (rule.test.test(norm)) {
      return rule.slugs;
    }
  }
  return [];
}

async function getLiveShopeeRankedCategories(): Promise<FlashSaleCategory[]> {
  if (cachedShopeeCategories && cachedShopeeCategories.expiresAt > Date.now()) {
    return cachedShopeeCategories.categories;
  }

  try {
    const sessionRes = await fetchShopeeFlashSaleSessions();
    const cats = sessionRes.ongoingMeta?.categories || [];
    if (cats.length > 0) {
      cachedShopeeCategories = {
        categories: cats,
        expiresAt: Date.now() + SHOPEE_RANK_CACHE_TTL_MS,
      };
      return cats;
    }
  } catch (err) {
    console.warn(
      "[TrendingCategories] Não foi possível consultar ranking ao vivo da Shopee:",
      err instanceof Error ? err.message : err
    );
  }

  return [];
}

/**
 * Ordena e retorna as categorias mais buscadas na Shopee na semana:
 * 1. Usa a ordem ao vivo do ranker de categorias em alta da Shopee (cache 1h).
 * 2. Combina com demanda real dos últimos 7 dias (cliques) e volume de vendas.
 * 3. Retorna até `limit` categorias com foto de referência e posição (#1..#N).
 */
export async function getWeeklyTrendingShopeeCategories(
  localCategories: readonly LocalCategoryInput[],
  limit = 10
): Promise<{ items: TrendingCategoryItem[]; isLiveFromShopee: boolean }> {
  const validLocals = localCategories.filter((c) => c.productCount > 0);
  if (validLocals.length === 0) {
    return { items: [], isLiveFromShopee: false };
  }

  const bySlug = new Map(validLocals.map((c) => [c.slug, c]));
  const liveShopeeCats = await getLiveShopeeRankedCategories();

  const shopeeRankPosition = new Map<string, number>();
  let pos = 0;

  for (const liveCat of liveShopeeCats) {
    const matchedSlugs = matchShopeeCategoryToSlugs(liveCat.name);
    for (const slug of matchedSlugs) {
      if (bySlug.has(slug) && !shopeeRankPosition.has(slug)) {
        shopeeRankPosition.set(slug, pos);
        pos++;
      }
    }
  }

  const isLiveFromShopee = shopeeRankPosition.size > 0;

  const scored = validLocals.map((cat) => {
    const livePos = shopeeRankPosition.get(cat.slug);
    const liveScore = livePos !== undefined ? Math.max(100, 1000 - livePos * 40) : 0;
    const clickScore = Math.min(30, (cat.weeklyClicks || 0) * 3);
    const salesScore = Math.min(20, Math.log10(Math.max(1, (cat.topSalesSum || 0) + 1)) * 5);
    const countScore = Math.min(10, Math.log10(Math.max(1, cat.productCount + 1)) * 3);

    return {
      cat,
      totalScore: liveScore + clickScore + salesScore + countScore,
      isLiveShopeeRanked: livePos !== undefined,
    };
  });

  scored.sort((a, b) => b.totalScore - a.totalScore || b.cat.productCount - a.cat.productCount);

  const items: TrendingCategoryItem[] = scored.slice(0, limit).map((entry, idx) => ({
    id: entry.cat.id,
    name: entry.cat.name,
    slug: entry.cat.slug,
    productCount: entry.cat.productCount,
    thumbUrl: entry.cat.thumbUrl,
    rank: idx + 1,
    isLiveShopeeRanked: entry.isLiveShopeeRanked,
  }));

  return { items, isLiveFromShopee };
}
