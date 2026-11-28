import {
  MLCandidate,
  isStrictSameProduct,
  searchMercadoLivre,
  searchMercadoLivreCatalog,
  searchMercadoLivreCategoryHighlights,
  stripFreebieSuffixes,
} from "./mercadolivre";

export interface MLSmartMatchResult {
  url: string;
  type: "direct_product" | "clean_search";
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
  estimatedPrice?: number;
  reason: string;
}

const GEMINI_MODELS: Array<{ model: string; noThink: boolean }> = [
  { model: "gemini-3.1-flash-lite", noThink: true },
  { model: "gemini-3-flash-preview", noThink: true },
  { model: "gemini-2.5-flash", noThink: true },
  { model: "gemini-3.5-flash-lite", noThink: false },
];

const aiMatchCache = new Map<string, { result: MLSmartMatchResult; expiresAt: number }>();
const CACHE_TTL_MS = 15 * 60 * 1000;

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
 * Busca em segundo plano o produto equivalente no Mercado Livre:
 * 1. Filtra brindes secundários ("+ Fone + Smartwatch") para buscar o produto principal real.
 * 2. Consulta simultaneamente os Mais Vendidos da categoria (/highlights/MLB/category/...) e o Catálogo com estoque ativo (!no-bids).
 * 3. Identifica a opção disponível MAIS BARATA equivalente ao produto, calcula/valida o preço e retorna o link direto da página do produto (/p/MLB...).
 */
export async function resolveMercadoLivreWithAI(
  productName: string,
  shopeePrice?: number | null
): Promise<MLSmartMatchResult> {
  const startedAt = Date.now();
  const DEADLINE_MS = 8800;
  const coreProductName = stripFreebieSuffixes(productName);
  const cacheKey = `v7::${coreProductName.trim().toLowerCase()}::${shopeePrice ?? ""}`;
  const cached = aiMatchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const fallbackQuery = sanitizeQueryFallback(coreProductName) || coreProductName.trim();
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return {
      url: buildMlCleanSearchUrl(fallbackQuery),
      type: "clean_search",
      reason: "Sem GEMINI_API_KEY configurada",
    };
  }

  // Etapa 1: Análise semântica do produto principal (ignorando brindes secundários)
  const analysisPrompt = `Analise este título de produto da Shopee (corrija traduções literais erradas como "prego" = unha e ignore brindes secundários após "+"):
"${coreProductName}"

Tarefa:
1. Identifique o produto principal real e seu modelo (ex: "Motorola Moto G86 5G 256GB", "Cozedor de Ovos Elétrico a Vapor", "Guarda Roupa Dobrável Portátil Tecido", "Smartwatch D20").
   ATENÇÃO: NUNCA adicione a palavra "acessórios" ou "capa" se o produto principal for um aparelho/celular!
2. Crie "cleanSearchQuery": 3 a 5 palavras em português descrevendo o produto principal.
3. Crie "searchTerms": lista de 3 termos curtos (2 a 4 palavras) para encontrar esse produto no catálogo do Mercado Livre:
   - Termo 1: nome curto + modelo/material principal (ex: "motorola moto g86 5g", "cozedor ovos eletrico", "guarda roupa tecido", "broca unha kit", "smartwatch d20").
   - Termo 2: sinônimo direto ou característica física principal (ex: "armario dobravel portatil", "fresa tungstenio manicure", "espremedor portatil usb").
   - Termo 3: categoria específica em 2 ou 3 palavras.
4. Liste "essentialKeywords" e "category".

Retorne APENAS JSON:
{"cleanSearchQuery":"...","searchTerms":["termo 1","termo 2","termo 3"],"essentialKeywords":["k1","k2"],"category":"..."}`;

  const analysis = await callGeminiJson<GeminiAnalysis>(apiKey, analysisPrompt, 2800);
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
    fallbackQuery.split(" ").slice(0, 3).join(" "),
  ];
  const seenTerms = new Set<string>();
  const searchTerms: string[] = [];
  for (const t of rawTerms) {
    const norm = t.trim().toLowerCase();
    if (norm.length >= 2 && !seenTerms.has(norm)) {
      seenTerms.add(norm);
      searchTerms.push(t.trim());
    }
    if (searchTerms.length >= 3) break;
  }

  // Etapa 2: Busca paralela na busca ativa (/sites/MLB/search quando autorizado), Catálogo e Best Sellers
  const [siteSearchItems, highlightItems, ...searchGroups] = await Promise.all([
    searchMercadoLivre(cleanSearchQuery, 10).catch(() => [] as MLCandidate[]),
    searchMercadoLivreCategoryHighlights(cleanSearchQuery, 8).catch(() => [] as MLCandidate[]),
    ...searchTerms.map((term) => searchMercadoLivreCatalog(term, 10, false).catch(() => [] as MLCandidate[])),
  ]);

  const uniqueMap = new Map<string, MLCandidate>();
  // Prioriza resultados reais com preço (siteSearchItems), depois catálogo e Best Sellers da categoria
  for (const list of [siteSearchItems, ...searchGroups, highlightItems]) {
    for (const item of list) {
      if (item.id && !uniqueMap.has(item.id)) {
        if (isStrictSameProduct(coreProductName, item.title)) {
          uniqueMap.set(item.id, item);
        }
      }
    }
  }

  // Se houver candidatos com preço real (ex.: via OAuth /sites/MLB/search), ordena pelo menor preço
  const candidates = Array.from(uniqueMap.values())
    .sort((a, b) => {
      if (a.price > 0 && b.price > 0) return a.price - b.price;
      if (a.price > 0) return -1;
      if (b.price > 0) return 1;
      return 0;
    })
    .slice(0, 12);

  if (candidates.length === 0) {
    const res: MLSmartMatchResult = {
      url: buildMlCleanSearchUrl(cleanSearchQuery),
      type: "clean_search",
      reason: "Nenhum candidato de catálogo com estoque ativo encontrado",
    };
    aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
    return res;
  }

  // Etapa 3: Escolha da opção disponível MAIS BARATA e equivalente
  const remainingMs = DEADLINE_MS - (Date.now() - startedAt);
  if (remainingMs < 1200) {
    const first = candidates[0];
    const fallbackPrice = first.price > 0 ? +Number(first.price).toFixed(2) : undefined;
    return {
      url: first.permalink,
      type: "direct_product",
      matchedId: first.id,
      matchedTitle: first.title,
      matchedPrice: fallbackPrice,
      reason: "Candidato em estoque selecionado diretamente por limite de tempo",
    };
  }

  const formattedCandidates = candidates
    .map((c) => `- ID: ${c.id} | Título: ${c.title}${c.price > 0 ? ` | Preço: R$ ${c.price.toFixed(2)}` : ""}`)
    .join("\n");

  const matchPrompt = `Compare o produto principal da Shopee com os anúncios verificados e EM ESTOQUE no Mercado Livre.

Produto Principal Shopee: "${coreProductName}"
${shopeePrice ? `Preço na Shopee: R$ ${shopeePrice.toFixed(2)}` : ""}

Anúncios disponíveis no Mercado Livre:
${formattedCandidates}

Regras:
1. Dentre os candidatos que sejam o MESMO produto principal e mesma função (pequenas variações de cor, marca genérica ou capacidade próxima como 6 vs 7 ovos são aceitáveis), escolha a opção MAIS BARATA disponível ("bestId").
2. REJEITE apenas se for outro produto completamente diferente (ex: capa/película em vez do celular, modelo diferente como G85 vs G86, ou broca de madeira em vez de manicure).
3. Informe em "estimatedPrice" o preço de venda mais barato desse anúncio no Mercado Livre Brasil em reais (se o preço não estiver explícito na linha, estime o valor real de mercado no ML com base no produto e no preço de referência da Shopee).

Retorne APENAS JSON:
{"bestId":"MLB... ou null","confidence":0.0,"estimatedPrice":0.00,"reason":"breve justificativa"}`;

  const pick = await callGeminiJson<GeminiMatchPick>(apiKey, matchPrompt, Math.min(3000, remainingMs));

  const chosen =
    (pick?.bestId && (pick.confidence ?? 0) >= 0.72
      ? candidates.find((c) => c.id === pick.bestId)
      : null) || candidates[0];

  if (chosen?.permalink && isStrictSameProduct(coreProductName, chosen.title)) {
    let resolvedPrice = chosen.price > 0 ? +Number(chosen.price).toFixed(2) : 0;
    if (shopeePrice && shopeePrice > 0 && resolvedPrice > 0) {
      // Descarta apenas preços claramente distorcidos (sem nunca inventar margem fixa)
      if (resolvedPrice < shopeePrice * 0.5 || resolvedPrice > shopeePrice * 2.5) {
        resolvedPrice = 0;
      }
    }

    const res: MLSmartMatchResult = {
      url: chosen.permalink,
      type: "direct_product",
      matchedId: chosen.id,
      matchedTitle: chosen.title,
      matchedPrice: resolvedPrice > 0 ? resolvedPrice : undefined,
      reason: pick?.reason || "Anúncio disponível mais barato identificado no catálogo ML",
    };
    aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
    return res;
  }

  const res: MLSmartMatchResult = {
    url: buildMlCleanSearchUrl(cleanSearchQuery),
    type: "clean_search",
    reason: pick?.reason || "Redirecionado para busca exata com anúncios ativos",
  };
  aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
  return res;
}
