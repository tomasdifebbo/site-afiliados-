import { AFFILIATE_ID, isAllowedAffiliateUrl } from "./affiliateUrl";
import { buildMercadoLivreAffiliateUrl } from "./mercadolivre";
import { generateShortLink } from "./shopee";
import {
  getDefaultStoreCouponUrl,
  normalizeCouponCode,
  normalizeCouponStore,
  parseIsoDateOrNull,
  type CouponInput,
  type CouponStore,
} from "./coupons";

export interface ExtractedCouponCandidate {
  code: string | null;
  store: CouponStore;
  title: string;
  discountLabel: string;
  minSpend: string | null;
  category: string;
  rules: string | null;
  originalUrl: string | null;
  affiliateUrl: string;
  expiresAt: string | null;
  source: "whatsapp";
  isFeatured: boolean;
}

export interface ExtractCouponsResult {
  candidates: ExtractedCouponCandidate[];
  detectedStore: CouponStore;
  provider: "gemini" | "heuristic";
  warnings: string[];
}

const TRACKING_PARAMS = new Set([
  "mmp_pid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "aff_sid",
  "aff_id",
  "af_siteid",
  "pid",
  "c",
  "sub_id",
  "matt_word",
  "matt_tool",
  "forceInApp",
  "ref",
  "fbclid",
  "gclid",
]);

const NON_COUPON_WORDS = new Set([
  "HTTPS",
  "HTTP",
  "SHOPEE",
  "MERCADO",
  "LIVRE",
  "OFICIAL",
  "BRASIL",
  "CUPOM",
  "CUPONS",
  "CODIGO",
  "CÓDIGO",
  "DESCONTO",
  "FRETE",
  "GRATIS",
  "GRÁTIS",
  "OFERTA",
  "OFERTAS",
  "VALIDO",
  "VÁLIDO",
  "ACIMA",
  "COMPRAS",
  "HOJE",
  "AGORA",
  "LINK",
  "LOJA",
  "APP",
  "PIX",
  "COMISSAO",
  "COMISSÃO",
  "AFILIADOS",
  "CRIADORES",
]);

const shortLinkCache = new Map<string, { url: string; expiresAt: number }>();
const SHORT_LINK_CACHE_TTL_MS = 30 * 60 * 1000;

export function detectStoreFromText(
  rawText: string,
  hint?: CouponStore | "auto"
): CouponStore {
  if (hint === "shopee" || hint === "mercadolivre") return hint;
  const lower = rawText.toLowerCase();

  let mlScore = 0;
  let shopeeScore = 0;

  if (/mercadolivre\.com|meli\.la|mercado\s+livre|\bmeli\b/.test(lower)) mlScore += 3;
  if (/afiliados\s+e\s+criadores\s+mercado\s+livre/.test(lower)) mlScore += 5;

  if (/shopee\.com|s\.shopee|shope\.ee|\bshopee\b/.test(lower)) shopeeScore += 3;
  if (/criadores\s+e\s+afiliados\s+shopee/.test(lower)) shopeeScore += 5;

  return mlScore > shopeeScore ? "mercadolivre" : "shopee";
}

export function stripTrackingParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_, key) => {
      const lower = key.toLowerCase();
      if (TRACKING_PARAMS.has(key) || TRACKING_PARAMS.has(lower) || lower.startsWith("utm_")) {
        keysToDelete.push(key);
      }
    });
    for (const k of keysToDelete) {
      parsed.searchParams.delete(k);
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"')\]}]+/gi) || [];
  return Array.from(
    new Set(
      matches
        .map((u) => u.replace(/[.,;:!?]+$/, ""))
        .filter((u) => isAllowedAffiliateUrl(u))
    )
  );
}

function extractDiscountLabel(segment: string): string {
  const moneyOff = segment.match(/R\$\s*\d+(?:[.,]\d{2})?\s*(?:OFF|de\s+desconto)/i);
  if (moneyOff) return moneyOff[0].replace(/\s+/g, " ").replace(/de desconto/i, "OFF").trim().toUpperCase();

  const pctOff = segment.match(/\d{1,2}\s*%\s*(?:OFF|de\s+desconto)/i);
  if (pctOff) return pctOff[0].replace(/\s+/g, " ").replace(/de desconto/i, "OFF").trim().toUpperCase();

  if (/frete\s+gr[aá]tis/i.test(segment)) return "Frete Grátis";

  const moneyOnly = segment.match(/R\$\s*\d+(?:[.,]\d{2})?/i);
  if (moneyOnly && /desconto|off|cupom/i.test(segment)) {
    return `${moneyOnly[0].replace(/\s+/g, " ")} OFF`;
  }

  return "Cupom Ativo";
}

function extractMinSpend(segment: string): string | null {
  const m = segment.match(/(?:acima\s+de|m[ií]nimo(?:\s+de)?|em\s+compras\s+(?:a\s+partir|acima)\s+de|compras\s+acima\s+de)\s*R\$\s*\d+(?:[.,]\d{2})?/i);
  if (!m) return null;
  const val = m[0].match(/R\$\s*\d+(?:[.,]\d{2})?/i)?.[0];
  return val ? `Acima de ${val.replace(/\s+/g, " ")}` : m[0].trim();
}

function inferRelativeExpiryIso(segment: string, now: Date = new Date()): string | null {
  const lower = segment.toLowerCase();
  if (/s[oó]\s+hoje|at[eé]\s+(?:23[:h]59|meia[- ]noite|hoje)/i.test(lower)) {
    // Fim do dia em America/Sao_Paulo (-03:00)
    const brDateStr = now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    return `${brDateStr}T23:59:59-03:00`;
  }

  const dateMatch = lower.match(/at[eé]\s+(?:dia\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (dateMatch) {
    const day = dateMatch[1].padStart(2, "0");
    const month = dateMatch[2].padStart(2, "0");
    const rawYear = dateMatch[3];
    const year = rawYear ? (rawYear.length === 2 ? `20${rawYear}` : rawYear) : String(now.getFullYear());
    const iso = `${year}-${month}-${day}T23:59:59-03:00`;
    return parseIsoDateOrNull(iso);
  }

  return null;
}

function isPlausibleCouponCode(raw: string): boolean {
  const code = normalizeCouponCode(raw);
  if (!code) return false;
  if (code.length < 4 || code.length > 24) return false;
  if (NON_COUPON_WORDS.has(code)) return false;
  if (/^MLB\d{6,}$/.test(code)) return false; // ID de anúncio do ML
  if (/^\d+$/.test(code)) return false; // apenas números
  if (/^R\$/.test(raw)) return false;
  // Precisa conter pelo menos uma letra e ter dígitos OU ser explícito com >= 5 letras
  const hasLetter = /[A-Z]/.test(code);
  const hasDigit = /\d/.test(code);
  return hasLetter && (hasDigit || code.length >= 5);
}

export function extractCouponsHeuristic(
  rawText: string,
  storeHint: CouponStore | "auto" = "auto",
  now: Date = new Date()
): Omit<ExtractedCouponCandidate, "affiliateUrl">[] {
  const text = (rawText || "").trim();
  if (!text) return [];

  const detectedStore = detectStoreFromText(text, storeHint);
  const allUrls = extractUrls(text);
  const defaultUrl = allUrls[0] || null;

  const lines = text.split(/\r?\n/);
  const found = new Map<string, Omit<ExtractedCouponCandidate, "affiliateUrl">>();

  const codePatterns = [
    /(?:🎟️|🎫|🏷️|🔖)\s*[:\-]?\s*([A-Z0-9][A-Z0-9_-]{3,23})\b/gi,
    /(?:cupom|c[oó]digo|voucher|use(?:\s+o\s+cupom)?)\s*[:\-–]?\s*[`"'\*]*([A-Z0-9][A-Z0-9_-]{3,23})[`"'\*]*/gi,
    /^\s*[`"'\*]([A-Z0-9]{5,20})[`"'\*]\s*(?:[-–—:]|$)/gim,
  ];

  lines.forEach((line, idx) => {
    const contextWindow = lines.slice(Math.max(0, idx - 1), Math.min(lines.length, idx + 4)).join("\n");
    const windowUrls = extractUrls(contextWindow);
    const lineUrl = windowUrls[0] || defaultUrl;

    for (const pattern of codePatterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(line)) !== null) {
        const rawCandidate = match[1];
        if (!rawCandidate || !isPlausibleCouponCode(rawCandidate)) continue;
        const code = normalizeCouponCode(rawCandidate);
        if (!code || found.has(code)) continue;

        // Evita capturar palavras comuns em minúsculas que não têm dígito
        const isUppercaseOriginal = rawCandidate === rawCandidate.toUpperCase();
        const hasDigit = /\d/.test(code);
        if (!isUppercaseOriginal && !hasDigit) continue;

        const itemStore =
          storeHint !== "auto"
            ? storeHint
            : lineUrl
            ? detectStoreFromText(lineUrl, "auto")
            : detectedStore;

        const discountLabel = extractDiscountLabel(contextWindow);
        const minSpend = extractMinSpend(contextWindow);
        const expiresAt = inferRelativeExpiryIso(contextWindow, now);

        const cleanTitle =
          discountLabel !== "Cupom Ativo"
            ? `${discountLabel}${minSpend ? ` (${minSpend})` : ""} — ${itemStore === "mercadolivre" ? "Mercado Livre" : "Shopee"}`
            : `Cupom ${code} — ${itemStore === "mercadolivre" ? "Mercado Livre" : "Shopee"}`;

        found.set(code, {
          code,
          store: itemStore,
          title: cleanTitle,
          discountLabel,
          minSpend,
          category: "Geral",
          rules: minSpend ? `Válido para compras ${minSpend.toLowerCase()}.` : null,
          originalUrl: lineUrl,
          expiresAt,
          source: "whatsapp",
          isFeatured: false,
        });
      }
    }
  });

  return Array.from(found.values());
}

/**
 * Converte qualquer URL de campanha/produto Shopee ou Mercado Livre para o SEU link de afiliado.
 * Remove rastreamentos de terceiros antes de assinar e valida domínio permitido contra Open Redirect/SSRF.
 */
export async function resolveCouponAffiliateLink(
  store: CouponStore,
  rawUrl?: string | null
): Promise<string> {
  const fallback = getDefaultStoreCouponUrl(store);
  const candidate = rawUrl && isAllowedAffiliateUrl(rawUrl) ? rawUrl.trim() : null;

  if (store === "mercadolivre") {
    let target = candidate || "https://www.mercadolivre.com.br/ofertas";
    try {
      const parsed = new URL(target);
      // Resolve meli.la com segurança apenas se redirecionar para mercadolivre.com.br
      if (parsed.hostname.toLowerCase().endsWith("meli.la")) {
        const res = await fetch(target, {
          method: "HEAD",
          redirect: "follow",
          signal: AbortSignal.timeout(5000),
        }).catch(() => null);
        if (res?.url && isAllowedAffiliateUrl(res.url) && res.url.includes("mercadolivre.com")) {
          target = res.url;
        } else {
          target = "https://www.mercadolivre.com.br/ofertas";
        }
      }
      const cleanUrl = stripTrackingParams(target);
      return buildMercadoLivreAffiliateUrl(cleanUrl);
    } catch {
      return fallback;
    }
  }

  // Shopee: limpa parâmetros de terceiros e converte via Shopee Open API generateShortLink
  let shopeeTarget = candidate || "https://shopee.com.br/m/cupons-diarios";
  // Corrige automaticamente slug antigo /m/cupom-de-desconto para /m/cupons-diarios
  if (/shopee\.com\.br\/m\/cupom-de-desconto/i.test(shopeeTarget)) {
    shopeeTarget = "https://shopee.com.br/m/cupons-diarios";
  }
  try {
    const parsed = new URL(shopeeTarget);
    const host = parsed.hostname.toLowerCase();
    // Se for um shortlink de terceiros (s.shopee.com.br / shope.ee), resolve o destino real antes de gerar o SEU link
    if (host === "s.shopee.com.br" || host === "shope.ee" || host.endsWith(".shp.ee")) {
      const res = await fetch(shopeeTarget, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(5000),
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36",
        },
      }).catch(() => null);
      if (res?.url && isAllowedAffiliateUrl(res.url) && res.url.includes("shopee.com.br")) {
        shopeeTarget = res.url;
      } else {
        shopeeTarget = "https://shopee.com.br/m/cupons-diarios";
      }
    }
  } catch {
    shopeeTarget = "https://shopee.com.br/m/cupons-diarios";
  }

  const cleanShopee = stripTrackingParams(shopeeTarget);
  const cached = shortLinkCache.get(cleanShopee);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  try {
    const shortLink = await generateShortLink(cleanShopee);
    if (shortLink && isAllowedAffiliateUrl(shortLink)) {
      shortLinkCache.set(cleanShopee, {
        url: shortLink,
        expiresAt: Date.now() + SHORT_LINK_CACHE_TTL_MS,
      });
      return shortLink;
    }
  } catch (err: any) {
    console.warn("[couponExtractor] Fallback de link Shopee sem generateShortLink:", err?.message);
  }

  // Fallback seguro anexando AFFILIATE_ID
  try {
    const u = new URL(cleanShopee);
    u.searchParams.set("mmp_pid", AFFILIATE_ID);
    u.searchParams.set("utm_source", AFFILIATE_ID);
    u.searchParams.set("utm_medium", "affiliates");
    return u.toString();
  } catch {
    return fallback;
  }
}

async function extractWithGemini(
  rawText: string,
  storeHint: CouponStore | "auto",
  now: Date
): Promise<Omit<ExtractedCouponCandidate, "affiliateUrl">[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const brNow = now.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const brDateIso = now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  const prompt = `Você é um extrator preciso de cupons de desconto a partir de mensagens de canais oficiais de afiliados no WhatsApp (Shopee Brasil e Mercado Livre Brasil).

Data/hora atual no Brasil (America/Sao_Paulo): ${brNow} (hoje = ${brDateIso}).
Dica de loja selecionada: ${storeHint === "auto" ? "auto-detectar pelo texto/links" : storeHint}.

REGRAS ESTRITAS:
1. Extraia TODOS os cupons de desconto para clientes finais encontrados no texto (códigos promocionais como "F1MD012", "SHOPEE15", "MELI20", ou ofertas especiais de cupom com link).
2. NUNCA invente códigos que não estejam no texto. Se uma oferta oficial não tiver código alfanumérico, use "code": null apenas se for um benefício real para o comprador (ex.: Frete Grátis, Desconto na página).
3. IGNORE mensagens que falem EXCLUSIVAMENTE de "comissão para afiliados" (ex: "ganhe 10% de comissão") se não houver cupom de desconto para o cliente — nunca escreva "comissão" nos títulos ou regras exibidos ao cliente!
4. Para cada cupom, identifique:
   - "code": código em MAIÚSCULAS (ou null se não houver código)
   - "store": "shopee" ou "mercadolivre"
   - "title": título curto, atrativo e limpo para o cliente final (máx 90 caracteres)
   - "discountLabel": selo curto de impacto (ex: "R$ 20 OFF", "15% OFF", "Frete Grátis", "Até 50% OFF")
   - "minSpend": valor mínimo se mencionado (ex: "Acima de R$ 99") ou null
   - "category": categoria curta (ex: "Geral", "Beleza", "Casa", "Eletrônicos", "Moda", "12.12")
   - "rules": regra curta para o comprador (máx 160 chars) ou null
   - "originalUrl": URL da Shopee ou Mercado Livre relacionada a este cupom (exatamente como está no texto) ou null
   - "expiresAt": data/hora de expiração em ISO 8601 com fuso -03:00 (ex: "${brDateIso}T23:59:59-03:00" se disser "só hoje" ou "até 23h59"), ou null se não mencionada.

TEXTO DAS MENSAGENS DO WHATSAPP:
"""
${rawText.slice(0, 12000)}
"""

Retorne estritamente JSON no formato:
{
  "coupons": [
    {
      "code": "F1MD012",
      "store": "shopee",
      "title": "R$ 20 OFF em compras selecionadas na Shopee",
      "discountLabel": "R$ 20 OFF",
      "minSpend": "Acima de R$ 99",
      "category": "Geral",
      "rules": "Válido no app Shopee enquanto durarem os cupons.",
      "originalUrl": "https://shopee.com.br/m/cupom-de-desconto",
      "expiresAt": "${brDateIso}T23:59:59-03:00"
    }
  ]
}`;

  const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite"];
  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(18000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.15,
          },
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawJson) continue;
      const parsed = JSON.parse(rawJson);
      if (!Array.isArray(parsed?.coupons)) continue;

      const detectedStore = detectStoreFromText(rawText, storeHint);
      const valid: Omit<ExtractedCouponCandidate, "affiliateUrl">[] = [];

      for (const item of parsed.coupons) {
        const code = normalizeCouponCode(item?.code);
        const title = String(item?.title || "").trim();
        if (!code && !title) continue;
        // Garante que não vazou nota interna de comissão
        if (/comiss[aã]o/i.test(title) && !code) continue;

        const store =
          storeHint !== "auto"
            ? storeHint
            : item?.store
            ? normalizeCouponStore(item.store)
            : detectedStore;

        const origUrl =
          typeof item?.originalUrl === "string" && isAllowedAffiliateUrl(item.originalUrl)
            ? item.originalUrl.trim()
            : null;

        valid.push({
          code,
          store,
          title: title.slice(0, 140) || `Cupom ${code}`,
          discountLabel: String(item?.discountLabel || (code ? "Cupom Ativo" : "Oferta Oficial")).trim().slice(0, 48),
          minSpend: item?.minSpend ? String(item.minSpend).trim().slice(0, 80) : null,
          category: String(item?.category || "Geral").trim().slice(0, 60) || "Geral",
          rules: item?.rules ? String(item.rules).trim().slice(0, 260) : null,
          originalUrl: origUrl,
          expiresAt: parseIsoDateOrNull(item?.expiresAt),
          source: "whatsapp",
          isFeatured: false,
        });
      }

      return valid;
    } catch {
      continue;
    }
  }

  return null;
}

export async function extractCouponsFromWhatsAppText(params: {
  rawText: string;
  storeHint?: CouponStore | "auto";
}): Promise<ExtractCouponsResult> {
  const rawText = (params.rawText || "").trim();
  const storeHint = params.storeHint ?? "auto";
  const detectedStore = detectStoreFromText(rawText, storeHint);
  const warnings: string[] = [];

  if (!rawText) {
    return { candidates: [], detectedStore, provider: "heuristic", warnings: ["Cole ao menos uma mensagem do WhatsApp."] };
  }

  const now = new Date();
  const heuristicItems = extractCouponsHeuristic(rawText, storeHint, now);
  const geminiItems = await extractWithGemini(rawText, storeHint, now);

  let baseItems: Omit<ExtractedCouponCandidate, "affiliateUrl">[];
  let provider: "gemini" | "heuristic";

  if (geminiItems && geminiItems.length > 0) {
    provider = "gemini";
    // Mescla qualquer código explícito detectado pelo regex que a IA eventualmente tenha deixado passar
    const seenCodes = new Set(geminiItems.map((c) => c.code).filter(Boolean));
    baseItems = [...geminiItems];
    for (const h of heuristicItems) {
      if (h.code && !seenCodes.has(h.code)) {
        seenCodes.add(h.code);
        baseItems.push(h);
      }
    }
  } else {
    provider = "heuristic";
    baseItems = heuristicItems;
    if (!process.env.GEMINI_API_KEY) {
      warnings.push("GEMINI_API_KEY não configurada — extração feita pelo modo rápido (regex).");
    }
  }

  if (baseItems.length === 0) {
    warnings.push("Nenhum cupom de desconto para clientes foi encontrado nessas mensagens.");
    return { candidates: [], detectedStore, provider, warnings };
  }

  const cappedItems = baseItems.slice(0, 25);

  // Converte todos os links para o SEU link de afiliado em paralelo controlado (máx 4 por vez)
  const resolved: ExtractedCouponCandidate[] = [];
  for (let i = 0; i < cappedItems.length; i += 4) {
    const batch = cappedItems.slice(i, i + 4);
    const converted = await Promise.all(
      batch.map(async (item) => {
        const affiliateUrl = await resolveCouponAffiliateLink(item.store, item.originalUrl);
        return {
          ...item,
          affiliateUrl,
        };
      })
    );
    resolved.push(...converted);
  }

  return {
    candidates: resolved,
    detectedStore,
    provider,
    warnings,
  };
}

export function candidateToCouponInput(c: ExtractedCouponCandidate): CouponInput {
  return {
    code: c.code,
    store: c.store,
    title: c.title,
    discountLabel: c.discountLabel,
    minSpend: c.minSpend,
    category: c.category,
    rules: c.rules,
    originalUrl: c.originalUrl,
    affiliateUrl: c.affiliateUrl,
    expiresAt: c.expiresAt,
    source: "whatsapp",
    isFeatured: c.isFeatured,
    active: true,
  };
}
