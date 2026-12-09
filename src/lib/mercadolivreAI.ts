import {
  MIN_EXACT_MATCH_SCORE,
  MLCandidate,
  isSiteSearchTemporarilyBlocked,
  isStrictSameProduct,
  searchMercadoLivre,
  searchMercadoLivreCatalog,
  searchMercadoLivreCategoryHighlights,
  similarity,
  stripFreebieSuffixes,
} from "./mercadolivre";

export interface MLSmartMatchResult {
  url: string;
  type: "direct_product" | "clean_search";
  matchType?: "exact" | "search";
  priceSource?: "api" | null;
  matchScore?: number;
  matchedId?: string;
  matchedTitle?: string;
  matchedPrice?: number;
  reason?: string;
}

interface GeminiAnalysis {
  cleanSearchQuery: string;
  searchTerms: string[];
  essentialKeywords: string[];
  category: string;
}

interface GeminiMatchPick {
  bestId: string | null;
  confidence: number;
  matchType?: "exact" | "similar" | "different";
  reason: string;
}

const GEMINI_MODELS: Array<{ model: string; noThink: boolean }> = [
  { model: "gemini-3.1-flash-lite-preview", noThink: true },
  { model: "gemini-2.5-flash", noThink: true },
];

const MIN_GEMINI_EXACT_CONFIDENCE = 0.82;

const aiMatchCache = new Map<string, { result: MLSmartMatchResult; expiresAt: number }>();
const CACHE_TTL_MS = 15 * 60 * 1000;

export function clearAiMatchCache(): void {
  aiMatchCache.clear();
}

export function sanitizeQueryFallback(productName: string): string {
  let text = stripFreebieSuffixes(productName || "");
  if (/fresa|broca|manicure|unha|lixadeira/i.test(text)) {
    text = text.replace(/\bprego\b/gi, "unha");
  }
  const words = text
    .replace(/[/\\|()[\]{}+]+/g, " ")
    .replace(
      /\b(envio imediato|pronta entrega|original|promoção|promocao|oferta|alta precisão|alta precisao|frete gratis|frete grátis|lancamento|lançamento|profissional|luxo)\b/gi,
      " "
    )
    .replace(/[-_,:;!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length >= 2 || /^\d+$/.test(w));

  return words.slice(0, 6).join(" ");
}

export function buildMlCleanSearchUrl(query: string): string {
  const clean = (query || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = (clean || "ofertas").split(" ").filter(Boolean).slice(0, 6);
  const slug = words.join("-").toLowerCase();
  return `https://lista.mercadolivre.com.br/${encodeURIComponent(slug)}`;
}

function resolveValidatedApiPrice(
  apiPrice: number | undefined,
  shopeePrice?: number | null
): number | undefined {
  if (typeof apiPrice !== "number" || !Number.isFinite(apiPrice) || apiPrice <= 0) {
    return undefined;
  }
  const rounded = +apiPrice.toFixed(2);
  if (shopeePrice && shopeePrice > 0) {
    const ratio = rounded / shopeePrice;
    if (ratio < 0.4 || ratio > 2.6) {
      return undefined;
    }
  }
  return rounded;
}

async function callGeminiJson<T>(apiKey: string, prompt: string, timeoutMs = 3200): Promise<T | null> {
  for (const { model, noThink } of GEMINI_MODELS) {
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        responseMimeType: "application/json",
      };
      if (noThink) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig,
          }),
        }
      );

      if (!res.ok) continue;

      const data = await res.json();
      const rawText: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (!rawText) continue;

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]) as T;
      }
    } catch {
      // Timeout ou falha de parse — tenta próximo modelo
    }
  }
  return null;
}

/**
 * Busca no Mercado Livre APENAS o MESMO produto exato em estoque e com preço real da API.
 * Nunca faz fallback para produtos similares nem inventa preço estimado:
 * se não houver correspondência exata com alta confiança e preço real, retorna busca limpa de similares.
 */
export async function resolveMercadoLivreWithAI(
  productName: string,
  shopeePrice?: number | null
): Promise<MLSmartMatchResult> {
  const startedAt = Date.now();
  const DEADLINE_MS = 8800;
  const coreProductName = stripFreebieSuffixes(productName);
  const cacheKey = `v9::${coreProductName.trim().toLowerCase()}::${shopeePrice ?? ""}`;
  const cached = aiMatchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const fallbackQuery = sanitizeQueryFallback(coreProductName) || coreProductName.trim();
  const apiKey = process.env.GEMINI_API_KEY;

  // Etapa 1: Análise semântica do produto principal para buscar o item exato
  const analysisPrompt = `Analise este título de produto da Shopee (corrija traduções literais erradas como "prego" = unha e ignore brindes secundários após "+"):
"${coreProductName}"

Tarefa:
1. Identifique o produto principal exato, preservando marca, modelo, capacidade, potência e medidas (ex: "Motorola Moto G86 5G 256GB", "Comedouro Automático 1L Jelplast", "Árvore de Natal Nevada 1.80m 320 Galhos").
   ATENÇÃO: NUNCA adicione a palavra "acessórios" ou "capa" se o produto principal for um aparelho/celular!
2. Crie "cleanSearchQuery": 3 a 5 palavras em português descrevendo o produto exato.
3. Crie "searchTerms": lista de 2 termos curtos (2 a 5 palavras) para encontrar o MESMO produto no Mercado Livre.
4. Liste "essentialKeywords" e "category".

Retorne APENAS JSON:
{"cleanSearchQuery":"...","searchTerms":["termo 1","termo 2"],"essentialKeywords":["k1","k2"],"category":"..."}`;

  const analysis = apiKey ? await callGeminiJson<GeminiAnalysis>(apiKey, analysisPrompt, 2800) : null;
  const cleanSearchQuery = analysis?.cleanSearchQuery?.trim() || fallbackQuery;

  const isNailBit = /fresa|broca/i.test(coreProductName) && /unha|manicure|prego|polimento/i.test(coreProductName);
  const domainExtraTerms = isNailBit
    ? /kit|conjunto|pecas|peças/i.test(coreProductName)
      ? ["broca unha kit", "kit brocas unha"]
      : ["broca tungstenio unha", "broca unha kit"]
    : [];

  const rawTerms = [
    ...domainExtraTerms,
    ...(analysis?.searchTerms || []),
    cleanSearchQuery,
    fallbackQuery.split(" ").slice(0, 4).join(" "),
  ];
  const seenTerms = new Set<string>();
  const searchTerms: string[] = [];
  for (const t of rawTerms) {
    const norm = t.trim().toLowerCase();
    if (norm.length >= 2 && !seenTerms.has(norm)) {
      seenTerms.add(norm);
      searchTerms.push(t.trim());
    }
    if (searchTerms.length >= 2) break;
  }

  // Etapa 2: Busca paralela no ML (anúncios reais, catálogo e destaques)
  const shouldCallSiteSearch = !isSiteSearchTemporarilyBlocked();
  const [siteSearchItems, highlightItems, ...catalogGroups] = await Promise.all([
    shouldCallSiteSearch
      ? searchMercadoLivre(cleanSearchQuery, 8).catch(() => [] as MLCandidate[])
      : Promise.resolve([] as MLCandidate[]),
    searchMercadoLivreCategoryHighlights(cleanSearchQuery, 6).catch(() => [] as MLCandidate[]),
    ...searchTerms.map((term) => searchMercadoLivreCatalog(term, 6, false).catch(() => [] as MLCandidate[])),
  ]);

  const exactMap = new Map<string, MLCandidate>();

  // Aceita APENAS candidatos que passem no filtro rigoroso de mesmo produto E possuam preço real da API
  for (const list of [siteSearchItems, ...catalogGroups, highlightItems]) {
    for (const item of list) {
      if (!item.id) continue;
      const validPrice = resolveValidatedApiPrice(item.price, shopeePrice);
      if (validPrice === undefined) continue;
      if (!isStrictSameProduct(coreProductName, item.title)) continue;

      const existing = exactMap.get(item.id);
      if (!existing || validPrice < existing.price) {
        exactMap.set(item.id, { ...item, price: validPrice });
      }
    }
  }

  const exactCandidates = Array.from(exactMap.values())
    .sort((a, b) => a.price - b.price)
    .slice(0, 10);

  if (exactCandidates.length === 0) {
    const res: MLSmartMatchResult = {
      url: buildMlCleanSearchUrl(cleanSearchQuery),
      type: "clean_search",
      matchType: "search",
      priceSource: null,
      reason: "Nenhum anúncio exato com preço real confirmado no ML",
    };
    aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
    return res;
  }

  // Etapa 3: Auditoria estrita com Gemini (ou piso lexical alto sem Gemini)
  const remainingMs = DEADLINE_MS - (Date.now() - startedAt);
  if (!apiKey || remainingMs < 1200) {
    const first = exactCandidates[0];
    const lexicalScore = similarity(coreProductName, first.title);
    if (lexicalScore >= MIN_EXACT_MATCH_SCORE) {
      const res: MLSmartMatchResult = {
        url: first.permalink,
        type: "direct_product",
        matchType: "exact",
        priceSource: "api",
        matchScore: lexicalScore,
        matchedId: first.id,
        matchedTitle: first.title,
        matchedPrice: first.price,
        reason: "Produto exato com preço real confirmado por alta similaridade determinística",
      };
      aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
      return res;
    }

    const res: MLSmartMatchResult = {
      url: buildMlCleanSearchUrl(cleanSearchQuery),
      type: "clean_search",
      matchType: "search",
      priceSource: null,
      reason: "Similaridade determinística insuficiente para confirmar produto exato sem auditoria IA",
    };
    aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
    return res;
  }

  const formattedCandidates = exactCandidates
    .map((c) => `- ID: ${c.id} | Título: ${c.title} | Preço real: R$ ${c.price.toFixed(2)}`)
    .join("\n");

  const matchPrompt = `Você é um auditor rigoroso de comparação de preços entre Shopee e Mercado Livre.
Sua tarefa é aprovar UM candidato APENAS se ele for COMPROVADAMENTE O MESMO PRODUTO EXATO.

Produto Principal Shopee: "${coreProductName}"
${shopeePrice ? `Preço na Shopee: R$ ${shopeePrice.toFixed(2)}` : ""}

Candidatos disponíveis com preço real no Mercado Livre:
${formattedCandidates}

Regras obrigatórias de auditoria:
1. Verifique TODOS os detalhes críticos: marca, modelo, capacidade/volume (L/mL), peso (g/kg), medidas/altura (cm/m), potência (W/V), armazenamento/RAM (GB), quantidade de peças/galhos/LEDs e subtipo (ex: automático vs lento, nevada vs slim/tradicional, kit vs unidade avulsa).
2. Se for apenas um produto SIMILAR (outra marca, outro modelo, outra capacidade, outra quantidade de galhos/peças ou outro subtipo), REJEITE retornando "bestId": null e "matchType": "similar" ou "different".
3. Na dúvida, SEMPRE retorne "bestId": null. Prefira não casar do que exibir um produto errado.
4. Só retorne "bestId" preenchido com "matchType": "exact" e "confidence" >= 0.82 quando tiver certeza de que é o mesmo produto; se houver mais de um exato, escolha o de menor preço real.

Retorne APENAS JSON:
{"bestId":"MLB... ou null","confidence":0.0,"matchType":"exact","reason":"breve justificativa"}`;

  const pick = await callGeminiJson<GeminiMatchPick>(apiKey, matchPrompt, Math.min(3200, remainingMs));

  const pickedCandidate =
    pick?.bestId &&
    pick.matchType === "exact" &&
    (pick.confidence ?? 0) >= MIN_GEMINI_EXACT_CONFIDENCE
      ? exactCandidates.find((c) => c.id === pick.bestId) || null
      : null;

  if (pickedCandidate?.permalink && isStrictSameProduct(coreProductName, pickedCandidate.title)) {
    const validPrice = resolveValidatedApiPrice(pickedCandidate.price, shopeePrice);
    if (validPrice !== undefined) {
      const res: MLSmartMatchResult = {
        url: pickedCandidate.permalink,
        type: "direct_product",
        matchType: "exact",
        priceSource: "api",
        matchScore: Math.round((pick?.confidence ?? MIN_EXACT_MATCH_SCORE) * 1000) / 1000,
        matchedId: pickedCandidate.id,
        matchedTitle: pickedCandidate.title,
        matchedPrice: validPrice,
        reason: pick?.reason || "Mesmo produto exato confirmado no Mercado Livre com preço real",
      };
      aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
      return res;
    }
  }

  const res: MLSmartMatchResult = {
    url: buildMlCleanSearchUrl(cleanSearchQuery),
    type: "clean_search",
    matchType: "search",
    priceSource: null,
    reason: pick?.reason || "Nenhum candidato confirmado como mesmo produto exato",
  };
  aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
  return res;
}
