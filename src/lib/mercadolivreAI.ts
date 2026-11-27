import {
  MLCandidate,
  isStrictSameProduct,
  searchMercadoLivreCatalog,
} from "./mercadolivre";

export interface MLSmartMatchResult {
  url: string;
  type: "direct_product" | "clean_search";
  matchedId?: string;
  matchedTitle?: string;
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
  reason: string;
}

const GEMINI_MODELS: Array<{ model: string; noThink: boolean }> = [
  { model: "gemini-3.1-flash-lite", noThink: true },
  { model: "gemini-3-flash-preview", noThink: true },
  { model: "gemini-2.5-flash", noThink: true },
  { model: "gemini-3.5-flash-lite", noThink: false },
];

const aiMatchCache = new Map<string, { result: MLSmartMatchResult; expiresAt: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

export function sanitizeQueryFallback(productName: string): string {
  let text = productName || "";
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

  return words.slice(0, 7).join(" ");
}

export function buildMlCleanSearchUrl(query: string): string {
  const clean = (query || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = (clean || "ofertas").split(" ").filter(Boolean).slice(0, 7);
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
 * Resolve o melhor destino no Mercado Livre usando análise semântica com Gemini +
 * catálogo oficial ML filtrado APENAS para produtos 100% comprovados com estoque ativo
 * e verificação estrita de equivalência (mesmo modelo, mesma função, mesmo kit).
 */
export async function resolveMercadoLivreWithAI(
  productName: string,
  shopeePrice?: number | null
): Promise<MLSmartMatchResult> {
  const startedAt = Date.now();
  const DEADLINE_MS = 8500;
  const cacheKey = `v3::${productName.trim().toLowerCase()}::${shopeePrice ?? ""}`;
  const cached = aiMatchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const fallbackQuery = sanitizeQueryFallback(productName) || productName.trim();
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return {
      url: buildMlCleanSearchUrl(fallbackQuery),
      type: "clean_search",
      reason: "Sem GEMINI_API_KEY configurada",
    };
  }

  // Etapa 1: Análise semântica e geração de termos curtos e precisos
  const analysisPrompt = `Analise este título de produto da Shopee (corrija traduções literais erradas como "prego" = unha):
"${productName}"

Tarefa:
1. Identifique o produto exato, modelo (ex: D20, G86, L-99), tipo de alimentação (ex: USB recarregável vs tomada 110V/220V) e se é Kit/Combo de várias peças ou unidade avulsa.
2. Crie "cleanSearchQuery": 4 a 6 palavras completas em português que descrevam EXATAMENTE esse mesmo produto/modelo/kit para busca no Mercado Livre (mantenha "Kit X" ou "Mini" ou o modelo se fizer parte do produto).
3. Crie "searchTerms": lista de 3 termos para buscar no catálogo do Mercado Livre:
   - Termo 1: nome curto principal + modelo/material em 2 ou 3 palavras (ex: "smartwatch d20", "cozedor ovos eletrico", "broca tungstenio unha", "espelho organico couro").
   - Termo 2: produto + especificação/quantidade em 3 ou 4 palavras (ex: "kit 6 brocas unha", "espremedor eletrico portatil usb").
   - Termo 3: variação sinônima mantendo o mesmo domínio.
4. Liste "essentialKeywords" (2 a 4 palavras obrigatórias) e "category".

Retorne APENAS JSON:
{"cleanSearchQuery":"...","searchTerms":["termo 1","termo 2","termo 3"],"essentialKeywords":["k1","k2"],"category":"..."}`;

  const analysis = await callGeminiJson<GeminiAnalysis>(apiKey, analysisPrompt, 3000);
  const cleanSearchQuery = analysis?.cleanSearchQuery?.trim() || fallbackQuery;

  const rawTerms = [
    ...(analysis?.searchTerms || []),
    fallbackQuery.split(" ").slice(0, 2).join(" "),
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

  // Etapa 2: Busca paralela no catálogo ML retornando APENAS produtos comprovadamente EM ESTOQUE
  const searchGroups = await Promise.all(
    searchTerms.map((term) => searchMercadoLivreCatalog(term, 6, false).catch(() => [] as MLCandidate[]))
  );

  const uniqueMap = new Map<string, MLCandidate>();
  for (const list of searchGroups) {
    for (const item of list) {
      if (item.id && !uniqueMap.has(item.id)) {
        // Pré-filtro determinístico rigoroso: rejeita modelos diferentes, kits vs avulso e USB vs tomada
        if (isStrictSameProduct(productName, item.title)) {
          uniqueMap.set(item.id, item);
        }
      }
    }
  }

  const candidates = Array.from(uniqueMap.values()).slice(0, 10);

  if (candidates.length === 0) {
    const res: MLSmartMatchResult = {
      url: buildMlCleanSearchUrl(cleanSearchQuery),
      type: "clean_search",
      reason: "Nenhum candidato de catálogo com estoque ativo passou no filtro estrito de equivalência",
    };
    aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
    return res;
  }

  // Etapa 3: Verificação semântica rigorosa com Gemini
  const remainingMs = DEADLINE_MS - (Date.now() - startedAt);
  if (remainingMs < 1500) {
    return {
      url: buildMlCleanSearchUrl(cleanSearchQuery),
      type: "clean_search",
      reason: "Tempo limite atingido antes da verificação final",
    };
  }

  const formattedCandidates = candidates
    .map((c) => `- ID: ${c.id} | Título: ${c.title}${c.price > 0 ? ` | Preço: R$ ${c.price.toFixed(2)}` : ""}`)
    .join("\n");

  const matchPrompt = `Você é um auditor rigoroso de comparação de produtos. Compare o produto da Shopee com os candidatos em estoque no Mercado Livre:

Produto Shopee: "${productName}"
Categoria/Uso esperado: "${analysis?.category || cleanSearchQuery}"
${shopeePrice ? `Preço na Shopee: R$ ${shopeePrice.toFixed(2)}` : ""}

Candidatos em estoque no Mercado Livre:
${formattedCandidates}

Regras ESTRITAS de equivalência:
1. Escolha um candidato APENAS se for EXATAMENTE o mesmo produto, mesma função, mesmo modelo e mesma configuração (kit com kit, unidade com unidade, portátil USB com portátil USB).
2. REJEITE (retorne "bestId": null) se:
   - O modelo for diferente (ex: Moto G85 vs Moto G86; D18 vs D20).
   - O produto da Shopee for um Kit/Combo de várias peças (ex: Kit 6 brocas, Celular + Relógio + Fone) e o candidato for 1 peça avulsa.
   - O produto da Shopee for portátil/sem fio/USB e o candidato for aparelho grande de tomada 110V/220V (ou vice-versa).
   - O candidato for apenas um acessório, refil ou peça de reposição do produto principal.
3. Em caso de qualquer dúvida, retorne "bestId": null e "confidence": 0 (é muito melhor abrir a busca exata com vários anúncios ativos do que mandar o cliente para um produto diferente!).

Retorne APENAS JSON:
{"bestId":"MLB... ou null","confidence":0.0,"reason":"breve justificativa"}`;

  const pick = await callGeminiJson<GeminiMatchPick>(apiKey, matchPrompt, Math.min(3000, remainingMs));

  if (pick?.bestId && (pick.confidence ?? 0) >= 0.85) {
    const chosen = candidates.find((c) => c.id === pick.bestId);
    if (chosen?.permalink && isStrictSameProduct(productName, chosen.title)) {
      const res: MLSmartMatchResult = {
        url: chosen.permalink,
        type: "direct_product",
        matchedId: chosen.id,
        matchedTitle: chosen.title,
        reason: pick.reason,
      };
      aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
      return res;
    }
  }

  const res: MLSmartMatchResult = {
    url: buildMlCleanSearchUrl(cleanSearchQuery),
    type: "clean_search",
    reason: pick?.reason || "Redirecionado para busca exata com anúncios ativos",
  };
  aiMatchCache.set(cacheKey, { result: res, expiresAt: Date.now() + CACHE_TTL_MS });
  return res;
}
