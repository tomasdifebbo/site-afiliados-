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
  visualVerified?: boolean;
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
  visualMatch?: boolean;
  reason: string;
}

interface InlineImageData {
  mimeType: string;
  data: string;
}

const GEMINI_MODELS: Array<{ model: string; noThink: boolean }> = [
  { model: "gemini-3.1-flash-lite-preview", noThink: true },
  { model: "gemini-2.5-flash", noThink: true },
];

const MIN_GEMINI_EXACT_CONFIDENCE = 0.82;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const PRIVATE_HOST_RE =
  /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|172\.(?:1[6-9]|2\d|3[01])\.)/i;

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

function normalizeSafeImageUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  let candidate = rawUrl.trim();
  if (/^http:\/\/[a-z0-9.-]*mlstatic\.com\//i.test(candidate)) {
    candidate = candidate.replace(/^http:\/\//i, "https://");
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (PRIVATE_HOST_RE.test(host) || host.endsWith(".local") || host.endsWith(".internal")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchImageAsInlineData(
  rawUrl?: string | null,
  timeoutMs = 2500
): Promise<InlineImageData | null> {
  const safeUrl = normalizeSafeImageUrl(rawUrl);
  if (!safeUrl) return null;

  try {
    const res = await fetch(safeUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "image/*" },
    });
    if (!res.ok) return null;

    const mimeType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!mimeType.startsWith("image/")) return null;

    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;

    return {
      mimeType,
      data: Buffer.from(buf).toString("base64"),
    };
  } catch {
    return null;
  }
}

async function callGeminiMultimodalJson<T>(
  apiKey: string,
  parts: Array<Record<string, unknown>>,
  timeoutMs = 5500
): Promise<T | null> {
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
            contents: [{ parts }],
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

async function callGeminiJson<T>(apiKey: string, prompt: string, timeoutMs = 3200): Promise<T | null> {
  return callGeminiMultimodalJson<T>(apiKey, [{ text: prompt }], timeoutMs);
}

/**
 * Busca no Mercado Livre APENAS o MESMO produto exato em estoque e com preço real da API.
 * Quando shopeeImageUrl é fornecido, realiza auditoria multimodal (Gemini Vision) comparando
 * a foto da Shopee com as fotos dos candidatos do Mercado Livre.
 * Se não houver correspondência exata com alta confiança e preço real, retorna busca limpa de similares.
 */
export async function resolveMercadoLivreWithAI(
  productName: string,
  shopeePrice?: number | null,
  shopeeImageUrl?: string | null
): Promise<MLSmartMatchResult> {
  const startedAt = Date.now();
  const DEADLINE_MS = 11000;
  const coreProductName = stripFreebieSuffixes(productName);
  const cacheKey = `v10::${coreProductName.trim().toLowerCase()}::${shopeePrice ?? ""}::${shopeeImageUrl ?? ""}`;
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
1. Identifique o produto principal exato, preservando marca, modelo, peça de roupa/subtipo, capacidade, potência e medidas (ex: "Motorola Moto G86 5G 256GB", "Conjunto Feminino Cropped Short Saia Fivela", "Comedouro Automático 1L Jelplast").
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

  // Etapa 3: Auditoria estrita com Gemini (multimodal com fotos quando disponíveis, ou texto)
  const remainingMs = DEADLINE_MS - (Date.now() - startedAt);
  if (!apiKey || remainingMs < 1500) {
    const first = exactCandidates[0];
    const lexicalScore = similarity(coreProductName, first.title);
    if (lexicalScore >= MIN_EXACT_MATCH_SCORE) {
      const res: MLSmartMatchResult = {
        url: first.permalink,
        type: "direct_product",
        matchType: "exact",
        priceSource: "api",
        matchScore: lexicalScore,
        visualVerified: false,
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

  // Tenta carregar foto da Shopee + miniaturas dos top 3 candidatos para verificação visual
  let usedVisualAudit = false;
  let pick: GeminiMatchPick | null = null;

  const candidatesWithThumb = exactCandidates.filter((c) => Boolean(c.thumbnail)).slice(0, 3);
  if (shopeeImageUrl && candidatesWithThumb.length > 0 && remainingMs >= 3000) {
    const [shopeeImg, ...candImgs] = await Promise.all([
      fetchImageAsInlineData(shopeeImageUrl, 2200),
      ...candidatesWithThumb.map((c) => fetchImageAsInlineData(c.thumbnail, 2200)),
    ]);

    const visualPairs = candidatesWithThumb
      .map((candidate, idx) => ({ candidate, image: candImgs[idx] }))
      .filter((entry): entry is { candidate: MLCandidate; image: InlineImageData } => Boolean(entry.image));

    if (shopeeImg && visualPairs.length > 0) {
      usedVisualAudit = true;
      const parts: Array<Record<string, unknown>> = [
        {
          text: `Você é um auditor visual e técnico rigoroso de comparação de preços entre Shopee e Mercado Livre.
Compare a IMAGEM DE REFERÊNCIA (Shopee) e o título dela com as imagens e títulos dos candidatos do Mercado Livre.

Produto Principal Shopee: "${coreProductName}"
${shopeePrice ? `Preço na Shopee: R$ ${shopeePrice.toFixed(2)}` : ""}

Regras obrigatórias de auditoria VISUAL + TÉCNICA:
1. Observe cuidadosamente a aparência real do produto nas fotos: formato, modelagem, tipo de peça (ex: cropped + short saia NÃO é cropped + calça pantalona), detalhes (fivela, textura, recortes), marca, modelo e especificações (capacidade, potência, medidas, quantidade).
2. Diferença APENAS de cor/estampa do mesmo modelo exato é aceitável, mas qualquer diferença de modelagem, peça de roupa, formato, marca, capacidade ou função DEVE ser rejeitada com "visualMatch": false e "bestId": null.
3. Na dúvida, SEMPRE retorne "bestId": null e "visualMatch": false.
4. Só aprove um candidato com "matchType": "exact", "visualMatch": true e "confidence" >= 0.82 quando as fotos e títulos confirmarem que é o MESMO produto; havendo mais de um igual, escolha o de menor preço real.`,
        },
        { text: "IMAGEM DE REFERÊNCIA (PRODUTO DA SHOPEE):" },
        { inlineData: shopeeImg },
      ];

      for (const { candidate, image } of visualPairs) {
        parts.push({
          text: `CANDIDATO ML — ID: ${candidate.id} | Título: ${candidate.title} | Preço real: R$ ${candidate.price.toFixed(2)}`,
        });
        parts.push({ inlineData: image });
      }

      parts.push({
        text: `Retorne APENAS JSON:
{"bestId":"MLB... ou null","confidence":0.0,"matchType":"exact","visualMatch":true,"reason":"breve justificativa visual e técnica"}`,
      });

      const visionTimeout = Math.max(2000, Math.min(5500, DEADLINE_MS - (Date.now() - startedAt)));
      pick = await callGeminiMultimodalJson<GeminiMatchPick>(apiKey, parts, visionTimeout);
    }
  }

  if (!usedVisualAudit) {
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
1. Verifique TODOS os detalhes críticos: marca, modelo, peça de roupa/subtipo (ex: short saia vs calça pantalona), capacidade/volume (L/mL), peso (g/kg), medidas/altura (cm/m), potência (W/V), armazenamento/RAM (GB), quantidade de peças/galhos/LEDs e subtipo (automático vs lento, nevada vs slim, kit vs unidade avulsa).
2. Se for apenas um produto SIMILAR (outra marca, outro modelo, outra peça de roupa, outra capacidade ou quantidade), REJEITE retornando "bestId": null e "matchType": "similar" ou "different".
3. Na dúvida, SEMPRE retorne "bestId": null. Prefira não casar do que exibir um produto errado.
4. Só retorne "bestId" preenchido com "matchType": "exact" e "confidence" >= 0.82 quando tiver certeza de que é o mesmo produto; se houver mais de um exato, escolha o de menor preço real.

Retorne APENAS JSON:
{"bestId":"MLB... ou null","confidence":0.0,"matchType":"exact","reason":"breve justificativa"}`;

    const textTimeout = Math.max(1500, Math.min(3200, DEADLINE_MS - (Date.now() - startedAt)));
    pick = await callGeminiJson<GeminiMatchPick>(apiKey, matchPrompt, textTimeout);
  }

  const passedVisualGate = !usedVisualAudit || pick?.visualMatch === true;
  const pickedCandidate =
    pick?.bestId &&
    pick.matchType === "exact" &&
    passedVisualGate &&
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
        visualVerified: usedVisualAudit,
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
    visualVerified: false,
    reason: pick?.reason || "Nenhum candidato confirmado como mesmo produto exato",
  };
  aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
  return res;
}
