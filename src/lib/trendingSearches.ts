import { searchProductOffers } from "@/lib/shopee";
import { isSpammyTranslatedTitle, normalizeCategoryText } from "@/lib/categoryRelevance";

export interface TrendingSearchTerm {
  term: string;
  slug: string;
  badge?: "hot" | "rising" | "deal";
  source: "shopee_trending" | "shopee_top_sales" | "curated";
}

export interface DailyTrendingSearchesResult {
  terms: TrendingSearchTerm[];
  updatedDate: string;
  source: string;
}

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas (renova automaticamente todo dia)
let cachedDaily: {
  dateKey: string;
  expiresAt: number;
  result: DailyTrendingSearchesResult;
} | null = null;

export function clearTrendingSearchesCache(): void {
  cachedDaily = null;
}

function getBrazilDateKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value || String(now.getFullYear());
    const m = parts.find((p) => p.type === "month")?.value || String(now.getMonth() + 1).padStart(2, "0");
    const d = parts.find((p) => p.type === "day")?.value || String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function getDayOfYear(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return 1;
  const start = Date.UTC(y, 0, 1);
  const current = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((current - start) / 86_400_000) + 1);
}

const UPPER_ACRONYMS = new Set([
  "LED",
  "USB",
  "5G",
  "4G",
  "25V",
  "48V",
  "21V",
  "12V",
  "TV",
  "HD",
  "4K",
  "RGB",
  "EVA",
  "LCD",
  "GPS",
  "NFC",
  "TWS",
  "PS5",
  "PS4",
  "PC",
  "DIY",
  "UV",
]);

const LOWER_CONNECTORS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "sem", "a", "o"]);

const NOISE_WORDS = new Set([
  "original",
  "promocao",
  "oferta",
  "envio",
  "imediato",
  "pronta",
  "entrega",
  "frete",
  "gratis",
  "lancamento",
  "novo",
  "nova",
  "super",
  "mega",
  "top",
  "premium",
  "luxo",
  "profissional",
  "alta",
  "qualidade",
  "bivolt",
  "110v",
  "220v",
  "127v",
  "unidade",
  "unidades",
  "pecas",
  "pcs",
  "pçs",
  "barato",
  "melhor",
  "originalidade",
  "multifuncional",
  "universal",
]);

function toTitleCaseTerm(words: string[]): string {
  return words
    .map((word, idx) => {
      const cleanUpper = word.toUpperCase();
      if (UPPER_ACRONYMS.has(cleanUpper) || /^\d+(V|W|L|GB|TB|ML|CM|MM)$/i.test(word)) {
        return cleanUpper;
      }
      const lower = word.toLowerCase();
      if (idx > 0 && LOWER_CONNECTORS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function toSlug(term: string): string {
  return normalizeCategoryText(term).replace(/\s+/g, "-").slice(0, 60);
}

/**
 * Extrai um termo comercial curto e limpo (2 a 4 palavras) a partir de um título longo da Shopee.
 */
export function extractCleanSearchTermFromProductTitle(title: string): string | null {
  if (!title || isSpammyTranslatedTitle(title)) return null;

  let cleaned = title
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/【[^】]*】/g, " ")
    .replace(/\bR\$\s*\d+(?:[.,]\d+)?/gi, " ")
    .replace(/\b\d+\s*(?:\/\s*\d+)+/g, " ")
    .replace(/\b\d+x\b/gi, " ")
    .replace(/\b\d+\s*(?:pcs|pçs|peças|pecas|unidades|un|metros|m|cm|mm|kg|g|ml|l|w|mah)\b/gi, " ")
    .replace(/[/\\|+•–—,:;!?*"]+ /g, " ")
    .replace(/[/\\|+•–—,:;!?*"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  const rawTokens = cleaned.split(" ").filter(Boolean);
  const picked: string[] = [];

  for (const token of rawTokens) {
    const norm = normalizeCategoryText(token);
    if (!norm) continue;
    if (/^\d+$/.test(norm)) continue;
    if (picked.length === 0 && (LOWER_CONNECTORS.has(norm) || norm.length <= 2)) continue;
    if (NOISE_WORDS.has(norm)) {
      if (picked.length >= 2) break;
      continue;
    }
    picked.push(token);
    const nonConnectorCount = picked.filter((w) => !LOWER_CONNECTORS.has(normalizeCategoryText(w))).length;
    if (nonConnectorCount >= 3 || picked.length >= 4) break;
  }

  while (picked.length > 0 && LOWER_CONNECTORS.has(normalizeCategoryText(picked[picked.length - 1]))) {
    picked.pop();
  }

  if (picked.length < 2) return null;

  const formatted = toTitleCaseTerm(picked).trim();
  if (formatted.length < 5 || formatted.length > 34) return null;

  return formatted;
}

const DECEMBER_PRIORITY_TERMS: readonly string[] = [
  "Pisca Pisca Natal",
  "Árvore de Natal",
  "Parafusadeira 25V",
  "Kit de Ferramentas",
  "Air Fryer",
  "Fone Bluetooth",
  "Smartwatch",
  "Garrafa Térmica",
  "Esmerilhadeira",
  "Mop Spray",
  "Copo Térmico",
  "Chaleira Elétrica",
  "Mini Compressor de Ar",
  "Organizador Cozinha",
  "Caixa de Som Bluetooth",
  "Lousa Mágica Infantil",
  "Aspirador Portátil",
  "Luminária LED",
  "Balança Digital Cozinha",
  "Cozedor de Ovos",
  "Tênis Corrida",
  "Liquidificador",
  "Perfume Feminino",
  "Mochila Escolar",
  "Cortina LED",
  "Brinquedo Educativo",
  "Colchonete Academia",
  "Carregador Turbo",
];

const EVERGREEN_TERMS: readonly string[] = [
  "Parafusadeira 25V",
  "Air Fryer",
  "Fone Bluetooth",
  "Kit de Ferramentas",
  "Smartwatch",
  "Garrafa Térmica",
  "Mop Spray",
  "Chaleira Elétrica",
  "Esmerilhadeira",
  "Copo Térmico",
  "Mini Compressor de Ar",
  "Organizador Cozinha",
  "Caixa de Som Bluetooth",
  "Aspirador Portátil",
  "Luminária LED",
  "Balança Digital Cozinha",
  "Cozedor de Ovos",
  "Tênis Corrida",
  "Liquidificador",
  "Lousa Mágica Infantil",
  "Perfume Feminino",
  "Mochila Escolar",
  "Brinquedo Educativo",
  "Colchonete Academia",
  "Carregador Turbo",
  "Jogo de Panelas",
  "Batedor Mixer Elétrico",
  "Suporte Celular Carro",
];

async function fetchShopeePublicTrendingKeywords(): Promise<string[]> {
  try {
    const res = await fetch("https://shopee.com.br/api/v4/search/trending_search?limit=25&offset=0", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "application/json",
        Referer: "https://shopee.com.br/",
      },
      signal: AbortSignal.timeout(2800),
      cache: "no-store",
    });

    if (!res.ok) return [];
    const data: any = await res.json().catch(() => null);
    const list: any[] =
      data?.data?.querys ||
      data?.data?.items ||
      data?.querys ||
      data?.items ||
      [];

    if (!Array.isArray(list)) return [];

    const extracted: string[] = [];
    for (const item of list) {
      const raw =
        (typeof item === "string" ? item : item?.text || item?.keyword || item?.name || "")
          .replace(/\s+/g, " ")
          .trim();
      if (raw.length >= 3 && raw.length <= 36 && !isSpammyTranslatedTitle(raw)) {
        extracted.push(toTitleCaseTerm(raw.split(" ")));
      }
    }
    return extracted;
  } catch {
    return [];
  }
}

async function fetchTermsFromShopeeTopSales(): Promise<string[]> {
  try {
    const res = await searchProductOffers({
      sortType: 2,
      page: 1,
      limit: 40,
    });
    const extracted: string[] = [];
    for (const node of res.nodes || []) {
      const clean = extractCleanSearchTermFromProductTitle(node.productName);
      if (clean) extracted.push(clean);
    }
    return extracted;
  } catch {
    return [];
  }
}

function getRotatedCuratedTerms(dateKey: string): string[] {
  const month = Number(dateKey.split("-")[1]) || 1;
  const base = month === 12 || month === 11 ? [...DECEMBER_PRIORITY_TERMS] : [...EVERGREEN_TERMS];
  const day = getDayOfYear(dateKey);

  // Mantém os 4 primeiros âncoras sazonais/comerciais e rotaciona suavemente os demais a cada dia
  const anchors = base.slice(0, 4);
  const rest = base.slice(4);
  const shift = rest.length > 0 ? day % rest.length : 0;
  const rotatedRest = [...rest.slice(shift), ...rest.slice(0, shift)];
  return [...anchors, ...rotatedRest];
}

/**
 * Retorna os termos de "Buscas em alta hoje na Shopee" atualizados diariamente:
 * 1. Tenta API pública de trending_search da Shopee;
 * 2. Enriquece com termos limpos extraídos dos mais vendidos hoje via Shopee Open API;
 * 3. Completa com lista sazonal rotacionada por data (America/Sao_Paulo) para nunca ficar vazia.
 */
export async function getDailyTrendingSearches(limit = 24): Promise<DailyTrendingSearchesResult> {
  const safeLimit = Math.min(30, Math.max(4, Math.round(limit)));
  const dateKey = getBrazilDateKey();

  if (cachedDaily && cachedDaily.dateKey === dateKey && cachedDaily.expiresAt > Date.now()) {
    return {
      ...cachedDaily.result,
      terms: cachedDaily.result.terms.slice(0, safeLimit),
    };
  }

  const [publicTrending, topSalesTerms] = await Promise.all([
    fetchShopeePublicTrendingKeywords(),
    fetchTermsFromShopeeTopSales(),
  ]);

  const curated = getRotatedCuratedTerms(dateKey);
  const seen = new Set<string>();
  const combined: TrendingSearchTerm[] = [];

  const pushTerm = (term: string, source: TrendingSearchTerm["source"]) => {
    const key = normalizeCategoryText(term);
    if (!key || key.length < 4 || seen.has(key)) return;
    seen.add(key);
    const idx = combined.length;
    const badge: TrendingSearchTerm["badge"] =
      idx < 3 ? "hot" : idx < 6 ? "rising" : undefined;
    combined.push({
      term,
      slug: toSlug(term),
      badge,
      source,
    });
  };

  for (const t of publicTrending) pushTerm(t, "shopee_trending");
  for (const t of topSalesTerms) pushTerm(t, "shopee_top_sales");
  for (const t of curated) pushTerm(t, "curated");

  const primarySource =
    publicTrending.length > 0
      ? "shopee_trending"
      : topSalesTerms.length > 0
      ? "shopee_top_sales"
      : "curated";

  const fullResult: DailyTrendingSearchesResult = {
    terms: combined.slice(0, 30),
    updatedDate: dateKey,
    source: primarySource,
  };

  cachedDaily = {
    dateKey,
    expiresAt: Date.now() + CACHE_TTL_MS,
    result: fullResult,
  };

  return {
    ...fullResult,
    terms: fullResult.terms.slice(0, safeLimit),
  };
}
