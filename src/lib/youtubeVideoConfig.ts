export const DEFAULT_SITE_URL = "https://achadinhos-do-dia-seven.vercel.app";

export const VIDEO_COUNT_PRESETS = [5, 8, 10, 12, 15, 20] as const;

export const MIN_VIDEO_PRODUCTS = 3;
export const MAX_VIDEO_PRODUCTS = 25;
export const DEFAULT_VIDEO_PRODUCTS = 10;

export const DEFAULT_VOICE_ID = "pt-br-commercial-5";

export interface VoiceOption {
  id: string;
  label: string;
  description: string;
  gender: "male" | "female";
}

export const VOICE_OPTIONS: readonly VoiceOption[] = [
  {
    id: "pt-br-commercial-5",
    label: "Lucas — Influenciador Animado (Padrão)",
    description: "Masculina 27 anos • Tom quente, natural e empolgado de YouTube Brasil",
    gender: "male",
  },
  {
    id: "pt-br-commercial-4",
    label: "Rafael — Conversacional Amigável",
    description: "Masculina 28 anos • Leve, próxima e super espontânea",
    gender: "male",
  },
  {
    id: "pt-br-commercial-2",
    label: "Camila — Influenciadora Confiante",
    description: "Feminina 29 anos • Clara, expressiva e ótima para casa/beleza/moda",
    gender: "female",
  },
  {
    id: "pt-br-podcaster-12",
    label: "Ana — Jovem Dinâmica",
    description: "Feminina 35 anos • Ritmo ágil, alegre e envolvente",
    gender: "female",
  },
] as const;

export type CutPacingMode = "snappy" | "natural";

export const CUT_PACING_OPTIONS: ReadonlyArray<{
  id: CutPacingMode;
  label: string;
  breathSeconds: number;
  description: string;
}> = [
  { id: "snappy", label: "⚡ Rápido YouTube (0,14s)", breathSeconds: 0.14, description: "Cortes dinâmicos sem pausas (maior retenção)" },
  { id: "natural", label: "🎙️ Natural (0,26s)", breathSeconds: 0.26, description: "Respiro suave entre um produto e outro" },
];

export interface VideoChapter {
  timestamp: string;
  label: string;
  startSec?: number;
  durationSec?: number;
}

export function clampVideoProductCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_VIDEO_PRODUCTS;
  }
  return Math.min(MAX_VIDEO_PRODUCTS, Math.max(MIN_VIDEO_PRODUCTS, Math.round(parsed)));
}

export function resolveVoiceId(voiceId: unknown): string {
  if (typeof voiceId === "string" && VOICE_OPTIONS.some((v) => v.id === voiceId)) {
    return voiceId;
  }
  return DEFAULT_VOICE_ID;
}

export function resolveBreathSeconds(pacing: unknown): number {
  const found = CUT_PACING_OPTIONS.find((p) => p.id === pacing);
  return found ? found.breathSeconds : 0.14;
}

export function formatChapterTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function injectChaptersIntoDescription(
  description: string,
  chapters: VideoChapter[]
): string {
  if (!chapters || chapters.length === 0) return description;

  const chapterLines = [
    "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    "⏱️ CAPÍTULOS DO VÍDEO:",
    "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    ...chapters.map((c) => `${c.timestamp} ${c.label}`),
  ].join("\n");

  const existingBlockRegex =
    /━+\n⏱️ CAPÍTULOS DO VÍDEO:\n━+\n(?:[\d]{2}:[\d]{2} [^\n]+\n?)*/g;

  if (existingBlockRegex.test(description)) {
    return description.replace(existingBlockRegex, `${chapterLines}\n`).trim();
  }

  const hashtagIdx = description.search(/\n#[a-zA-Z0-9_]/);
  if (hashtagIdx >= 0) {
    const before = description.slice(0, hashtagIdx).trimEnd();
    const after = description.slice(hashtagIdx).trimStart();
    return `${before}\n\n${chapterLines}\n\n${after}`;
  }

  return `${description.trimEnd()}\n\n${chapterLines}`;
}

export function estimateVideoDurationLabel(productCount: number): string {
  const n = clampVideoProductCount(productCount);
  const avgSeconds = n * 19 + 60;
  const minMins = Math.max(2, Math.floor(avgSeconds / 60));
  const maxMins = minMins + 1;
  return `~${minMins} a ${maxMins} min`;
}

function formatBRLShort(price: number): string {
  return `R$ ${price.toFixed(2).replace(".", ",")}`;
}

const TRAILING_TITLE_CONNECTORS_RE =
  /\s+(?:de|da|do|das|dos|em|na|no|nas|nos|para|com|que|e|a|o|um|uma|por|sem)$/iu;

const LOWERCASE_TITLE_WORDS = new Set([
  "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos", "para", "com", "e", "a", "o", "por", "sem",
]);

function truncateAtWordBoundary(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  const sliced = trimmed.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  let cut = lastSpace >= Math.floor(maxLen * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  cut = cut.replace(/[\s&,\-–—:]+$/u, "").trim();
  while (TRAILING_TITLE_CONNECTORS_RE.test(cut)) {
    const stripped = cut.replace(TRAILING_TITLE_CONNECTORS_RE, "").trim();
    if (stripped.length < 4) break;
    cut = stripped;
  }
  return cut;
}

function formatThemeCase(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  // Só aplica Title Case quando o usuário digitou tudo em minúsculas ou tudo em maiúsculas
  const isAllLower = trimmed === trimmed.toLowerCase();
  const isAllUpper = trimmed === trimmed.toUpperCase() && /[A-ZÀ-Ú]/.test(trimmed);
  if (!isAllLower && !isAllUpper) return trimmed;

  return trimmed
    .toLowerCase()
    .split(" ")
    .map((word, idx) => {
      if (!word) return "";
      if (idx > 0 && LOWERCASE_TITLE_WORDS.has(word)) return word;
      if (/^(led|usb|rgb|tv|pet)$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function stripRedundantThemeDecorators(raw?: string | null): string {
  return String(raw || "")
    .replace(/^\s*top\s+\d+\s+/i, "")
    .replace(/^\s*\d+\s+(?:melhores\s+|super\s+)?(?:achadinhos|ofertas)\s*(?:imperd[ií]veis\s*|virais\s*)?(?:de|da|do|em)?\s*/i, "")
    .replace(/^(?:achadinhos|ofertas)(?:\s+(?:imperd[ií]veis|virais|rel[aâ]mpago))?(?:\s+(?:de|da|do|na|em)\s+)?/i, "")
    .replace(/\s+(?:da|na)\s+shopee\s*(?:que\s+valem\s+a\s+pena|que\s+facilitam.*)?$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type YouTubeTitleVariant = "default" | "flash" | "most_clicked" | "search" | "category";

/**
 * Gera um título completo, claro e direto para YouTube (padrão <= 60 caracteres),
 * evitando cortes no meio de palavras/frases no feed ou no nome do arquivo MP4.
 */
export function buildCleanYouTubeTitle(params: {
  count?: number;
  theme?: string | null;
  variant?: YouTubeTitleVariant;
  periodLabel?: string;
  maxLength?: number;
}): string {
  const count = Math.max(1, Math.round(Number(params.count) || DEFAULT_VIDEO_PRODUCTS));
  const maxLength = Math.max(32, Math.round(Number(params.maxLength) || 60));
  const variant = params.variant || "default";
  const noun = count === 1 ? "Achadinho" : "Achadinhos";
  const melhorNoun = count === 1 ? "Melhor" : "Melhores";
  const ofertaNoun = count === 1 ? "Oferta" : "Ofertas";

  if (variant === "most_clicked") {
    const period = (params.periodLabel || "").replace(/\s+/g, " ").trim();
    const candidates = [
      period ? `Top ${count} Achadinhos Mais Clicados da Shopee ${period}` : "",
      `Top ${count} Achadinhos Mais Clicados da Shopee`,
      `Top ${count} Mais Clicados da Shopee`,
    ].filter(Boolean);
    const hit = candidates.find((c) => c.length <= maxLength);
    return hit || truncateAtWordBoundary(candidates[candidates.length - 1], maxLength);
  }

  const rawCleaned = formatThemeCase(stripRedundantThemeDecorators(params.theme));
  const isGeneric = !rawCleaned || /^(shopee|achadinhos|ofertas|destaque)$/i.test(rawCleaned);

  if (isGeneric) {
    const genericCandidates =
      variant === "flash"
        ? [
            `${count} ${ofertaNoun} Relâmpago da Shopee Hoje`,
            `Top ${count} ${ofertaNoun} da Shopee`,
          ]
        : [
            `${count} ${melhorNoun} ${noun} da Shopee que Valem a Pena`,
            `${count} ${noun} da Shopee que Valem a Pena`,
            `Top ${count} ${noun} da Shopee`,
          ];
    const hit = genericCandidates.find((c) => c.length <= maxLength);
    return hit || truncateAtWordBoundary(genericCandidates[genericCandidates.length - 1], maxLength);
  }

  const candidates: string[] =
    variant === "flash"
      ? [
          `${count} ${ofertaNoun} Relâmpago de ${rawCleaned} na Shopee`,
          `${count} ${ofertaNoun} de ${rawCleaned} na Shopee`,
          `Top ${count} ${ofertaNoun} ${rawCleaned} Shopee`,
        ]
      : variant === "search"
        ? [
            `${count} ${noun} de ${rawCleaned} da Shopee que Valem a Pena`,
            `${count} ${melhorNoun} ${rawCleaned} da Shopee que Valem a Pena`,
            `${count} ${noun} de ${rawCleaned} na Shopee`,
            `Top ${count} ${rawCleaned} da Shopee`,
          ]
        : [
            `${count} ${noun} de ${rawCleaned} da Shopee que Valem a Pena`,
            `${count} ${melhorNoun} ${noun} de ${rawCleaned} na Shopee`,
            `${count} ${noun} de ${rawCleaned} na Shopee`,
            `Top ${count} ${rawCleaned} da Shopee`,
          ];

  const fit = candidates.find((c) => c.length <= maxLength);
  if (fit) return fit;

  const prefix = variant === "flash" ? `Top ${count} ${ofertaNoun} de ` : `Top ${count} `;
  const suffix = " da Shopee";
  const maxThemeLen = Math.max(10, maxLength - prefix.length - suffix.length);
  const compactTheme = truncateAtWordBoundary(rawCleaned, maxThemeLen);
  return `${prefix}${compactTheme}${suffix}`;
}

const TRAILING_SLUG_CONNECTORS_RE =
  /-(?:de|da|do|das|dos|em|na|no|nas|nos|para|com|que|e|a|o|um|uma|por|sem)$/;

/**
 * Gera um slug de arquivo de vídeo seguro sem cortar palavras pela metade
 * nem terminar com conectivos soltos (evita títulos truncados ao subir no YouTube).
 */
export function buildSafeVideoSlug(rawTitle: string, maxLength = 60): string {
  const normalized = String(rawTitle || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (!normalized) return "";
  if (normalized.length <= maxLength) return normalized;

  const windowSlice = normalized.slice(0, maxLength + 1);
  const lastDash = windowSlice.lastIndexOf("-");
  let slug = lastDash >= Math.floor(maxLength * 0.4) ? windowSlice.slice(0, lastDash) : normalized.slice(0, maxLength);
  slug = slug.replace(/-+$/, "");

  while (TRAILING_SLUG_CONNECTORS_RE.test(slug)) {
    const stripped = slug.replace(TRAILING_SLUG_CONNECTORS_RE, "");
    if (stripped.length < 8) break;
    slug = stripped;
  }

  return slug;
}

export function generateHighCtrTitles(params: {
  theme: string;
  products: Array<{ name: string; price?: number | null }>;
}): string[] {
  const count = params.products.length || DEFAULT_VIDEO_PRODUCTS;
  const rawTheme = stripRedundantThemeDecorators(params.theme);

  const cleanTheme = truncateAtWordBoundary(rawTheme, 34);
  const isGenericShopee = !cleanTheme || /^shopee$/i.test(cleanTheme);

  const minPrice = [...params.products]
    .map((p) => Number(p.price))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b)[0];

  const priceHook = minPrice ? `A Partir de ${formatBRLShort(minPrice)}` : "Ofertas Reais";
  const noun = count === 1 ? "Achadinho" : "Achadinhos";
  const viralNoun = count === 1 ? "Achadinho Viral" : "Achadinhos Virais";
  const themePhrase = isGenericShopee ? "" : ` de ${cleanTheme}`;
  const verbParecem = count === 1 ? "Que Parece Caro" : "Que Parecem Caros";
  const verbFacilitam = count === 1 ? "Que Facilita a Vida!" : "Que Facilitam a Vida!";
  const maisVendidos = count === 1 ? "Mais Vendido" : "Mais Vendidos";

  return [
    `${count} ${noun}${themePhrase} na Shopee ${verbParecem} (${priceHook})`,
    `TOP ${count} ${noun}${themePhrase} ${maisVendidos} da Shopee (${priceHook})`,
    `Vale a Pena? ${count} ${viralNoun}${themePhrase} na Shopee ${verbFacilitam}`,
  ];
}

export function generatePinnedComment(params: {
  theme?: string;
  siteUrl?: string;
  products: Array<{ name: string; link?: string; affiliateLink?: string; slug?: string }>;
}): string {
  const siteUrl = params.siteUrl || DEFAULT_SITE_URL;
  const n = params.products.length;
  const first = params.products[0];
  const mid = params.products[Math.floor(n / 2)];
  const last = params.products[n - 1];

  const resolveLink = (p?: { link?: string; affiliateLink?: string; slug?: string }) =>
    p?.link || p?.affiliateLink || (p?.slug ? `${siteUrl}/go/${p.slug}` : siteUrl);

  const highlights: string[] = [];
  if (first) highlights.push(`#1 ${first.name.slice(0, 40)} 👉 ${resolveLink(first)}`);
  if (mid && mid !== first && mid !== last) {
    highlights.push(`#${Math.floor(n / 2) + 1} ${mid.name.slice(0, 40)} 👉 ${resolveLink(mid)}`);
  }
  if (last && last !== first) {
    highlights.push(`#${n} ${last.name.slice(0, 40)} 👉 ${resolveLink(last)}`);
  }

  return [
    `🔥 QUAL DESSES ${n} ACHADINHOS FOI O SEU FAVORITO? Comenta aqui embaixo o número que você mais curtiu! 👇`,
    ``,
    `🌐 Nosso site com Ofertas Relâmpago ao vivo e comparação Shopee × Mercado Livre:`,
    `👉 ${siteUrl}`,
    ``,
    `⭐ Destaques mais clicados do vídeo:`,
    ...highlights,
    ``,
    `📋 Todos os ${n} links oficiais numerados estão na descrição do vídeo!`,
  ].join("\n");
}

export type ReorderDirection = "up" | "down" | "top" | "bottom";

export function reorderItemsImmutable<T>(
  items: readonly T[],
  index: number,
  direction: ReorderDirection
): T[] {
  if (index < 0 || index >= items.length) return [...items];
  const copy = [...items];
  const [moved] = copy.splice(index, 1);

  if (direction === "up") {
    copy.splice(Math.max(0, index - 1), 0, moved);
  } else if (direction === "down") {
    copy.splice(Math.min(copy.length, index + 1), 0, moved);
  } else if (direction === "top") {
    copy.unshift(moved);
  } else if (direction === "bottom") {
    copy.push(moved);
  }

  return copy;
}

export function isSafeVideoFilename(filename: string): boolean {
  if (!filename || typeof filename !== "string") return false;
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) return false;
  return /^[a-zA-Z0-9._-]+\.(mp4|png|webm|mov)$/i.test(filename);
}

const TAG_STOPWORDS = new Set([
  "para", "com", "sem", "uma", "uns", "umas", "dos", "das", "que", "por", "mais",
  "novo", "nova", "original", "super", "mega", "kit", "promocao", "oferta",
]);

/**
 * Gera tags de SEO prontas para colar no campo Tags do YouTube Studio (limite <= 500 caracteres)
 * e adaptáveis para TikTok / Kwai / Instagram Reels.
 */
export function generateShortsVideoTags(params: {
  productName: string;
  categoryName?: string | null;
  extraTags?: string[];
  maxTotalChars?: number;
}): string[] {
  const maxChars = params.maxTotalChars ?? 485;
  const cleanName = (params.productName || "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const words = cleanName
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const shortPhrase = words.slice(0, 4).join(" ").toLowerCase();
  const mediumPhrase = words.slice(0, 6).join(" ").toLowerCase();
  const coreKeywords = words
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= 4 && !TAG_STOPWORDS.has(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))
    .slice(0, 4);

  const cleanCat = (params.categoryName || "")
    .replace(/[&/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  const candidates: string[] = [];

  if (shortPhrase.length >= 4) {
    candidates.push(shortPhrase);
    candidates.push(`${shortPhrase} shopee`);
    candidates.push(`${shortPhrase} vale a pena`);
  }
  if (mediumPhrase.length >= 4 && mediumPhrase !== shortPhrase) {
    candidates.push(mediumPhrase);
  }
  if (Array.isArray(params.extraTags)) {
    for (const raw of params.extraTags) {
      const cleaned = String(raw || "").replace(/^#+/, "").trim().toLowerCase();
      if (cleaned.length >= 2) candidates.push(cleaned);
    }
  }
  for (const kw of coreKeywords) {
    candidates.push(`${kw} shopee`);
  }
  if (cleanCat && cleanCat.length >= 3 && cleanCat !== "achadinhos shopee") {
    candidates.push(cleanCat);
    candidates.push(`achadinhos ${cleanCat}`);
  }

  candidates.push(
    "achadinhos da shopee",
    "achadinhos shopee",
    "achadinhos do dia",
    "shopee brasil",
    "comprinhas da shopee",
    "produtos virais shopee",
    "vale a pena comprar na shopee",
    "review shopee",
    "dicas de compras",
    "shorts shopee",
    "achadinhos baratos",
    "ofertas shopee"
  );

  const seen = new Set<string>();
  const result: string[] = [];
  let totalLen = 0;

  for (const raw of candidates) {
    const tag = raw.replace(/^#+/, "").replace(/[,]+/g, " ").replace(/\s+/g, " ").trim();
    if (!tag || tag.length < 2 || tag.length > 55) continue;
    const norm = tag
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (seen.has(norm)) continue;

    const addedLen = (result.length > 0 ? 2 : 0) + tag.length;
    if (totalLen + addedLen > maxChars) continue;

    seen.add(norm);
    result.push(tag);
    totalLen += addedLen;
  }

  return result;
}
