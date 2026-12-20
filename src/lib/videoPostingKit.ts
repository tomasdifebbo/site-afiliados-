import {
  DEFAULT_SITE_URL,
  generateHighCtrTitles,
  generatePinnedComment,
  generateShortsVideoTags,
  injectChaptersIntoDescription,
  isSafeVideoFilename,
  type VideoChapter,
} from "./youtubeVideoConfig";

export interface VideoPostingKit {
  title: string;
  promoAdTitle?: string;
  promoAdText?: string;
  viralTitles: string[];
  pinnedComment: string;
  description: string;
  tags: string[];
  hashtags: string[];
  maskedLink?: string;
  scriptText?: string;
  chapters?: VideoChapter[];
  productCount?: number;
  updatedAt?: string;
}

export interface CloudPublicationInfo {
  cloudKey: string;
  videoUrl: string;
  downloadUrl: string;
  thumbnailUrl?: string | null;
  thumbnailDownloadUrl?: string | null;
  kitUrl?: string | null;
  publishedAt: string;
  sizeMB?: number;
}

export interface StoredVideoSidecar {
  format: "16:9" | "9:16";
  filename: string;
  title: string;
  postingKit: VideoPostingKit;
  cloud?: CloudPublicationInfo | null;
}

/**
 * Converte links http://localhost:3000/... ou vazios para o domínio oficial público,
 * garantindo que o link colado no YouTube/TikTok/Kwai funcione no celular do comprador.
 */
export function sanitizePublicAffiliateUrl(url?: string | null, siteUrl = DEFAULT_SITE_URL): string {
  const cleanSite = (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const raw = String(url || "").trim();
  if (!raw) return cleanSite;
  return raw.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i, cleanSite);
}

function replaceLocalhostInText(text: string, siteUrl = DEFAULT_SITE_URL): string {
  const cleanSite = (siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
  return text.replace(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/gi, cleanSite);
}

/** Gera hashtags limpas (#semacento) a partir das tags SEO, sem duplicatas. */
export function formatHashtagsFromTags(tags: readonly string[], maxCount = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of tags) {
    const body = String(raw || "")
      .replace(/^#+/, "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "")
      .toLowerCase();
    if (body.length < 2) continue;
    const tag = `#${body}`;
    if (seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= maxCount) break;
  }

  return out;
}

/** Gera título curto (<= 45 chars) e texto direto para anúncios de Promoções no YouTube Studio. */
export function buildPromoAdCopy(params: {
  titleOrProduct: string;
  benefitHint?: string | null;
  siteUrl?: string;
}): { promoAdTitle: string; promoAdText: string } {
  const cleanTitle = (params.titleOrProduct || "Achadinhos da Shopee")
    .replace(/[#@][^\s]+/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

  const shortSubject =
    cleanTitle
      .replace(/^(kit \d+x?|par de|jogo de|mini|super)\s+/i, "")
      .split(/[-,|—:]/)[0]
      .trim()
      .slice(0, 34) || cleanTitle.slice(0, 34);

  const promoAdTitle = `${shortSubject} na Shopee`.slice(0, 45).trim();
  const hint = (params.benefitHint || "").replace(/\s+/g, " ").trim();
  const host = (params.siteUrl || DEFAULT_SITE_URL).replace(/^https?:\/\//i, "").replace(/\/.*$/, "");

  const promoAdText = hint
    ? `${hint.slice(0, 58)} Confira a oferta verificada em ${host}.`
    : `Veja funcionando na prática e confira o preço atualizado em ${host}.`;

  return { promoAdTitle, promoAdText };
}

/** Monta o gabarito completo de postagem para vídeos verticais 9:16 (Shorts / TikTok / Kwai / Reels). */
export function buildShortsPostingKit(input: {
  productName: string;
  categoryName?: string | null;
  affiliateLink?: string | null;
  captionText?: string | null;
  scriptText?: string | null;
  pinnedComment?: string | null;
  viralTitles?: string[] | null;
  promoAdTitle?: string | null;
  promoAdText?: string | null;
  tags?: string[] | null;
  hashtags?: string[] | null;
  siteUrl?: string;
}): VideoPostingKit {
  const siteUrl = input.siteUrl || DEFAULT_SITE_URL;
  const cleanName = (input.productName || "Achadinho da Shopee").trim();
  const shortName = cleanName
    .replace(/^(kit \d+x?|par de|jogo de|mini|super)\s+/i, "")
    .split(/[-,|]/)[0]
    .trim()
    .slice(0, 48) || cleanName.slice(0, 48);

  const maskedLink = sanitizePublicAffiliateUrl(input.affiliateLink, siteUrl);

  const defaultViralTitles = [
    `${shortName} da Shopee na Prática — Veja Como Funciona! #shopee #achadinhos`,
    `🔥 ${shortName}: Achadinho da Shopee Que Facilita Muito o Dia a Dia!`,
    `⚡ Testando ${shortName} da Shopee — Vale a Pena? #review #shopee`,
  ];

  const viralTitles =
    Array.isArray(input.viralTitles) && input.viralTitles.filter(Boolean).length > 0
      ? input.viralTitles.map((t) => String(t).trim()).filter(Boolean)
      : defaultViralTitles;

  const title = viralTitles[0] || `${shortName} da Shopee na Prática!`;

  const tags =
    Array.isArray(input.tags) && input.tags.filter(Boolean).length > 0
      ? input.tags.map((t) => String(t).replace(/^#+/, "").trim()).filter(Boolean)
      : generateShortsVideoTags({
          productName: cleanName,
          categoryName: input.categoryName,
          extraTags: input.hashtags || [],
        });

  const hashtags =
    Array.isArray(input.hashtags) && input.hashtags.filter(Boolean).length > 0
      ? formatHashtagsFromTags(input.hashtags)
      : formatHashtagsFromTags(tags);

  const defaultPinned = [
    `🔥 LINK OFICIAL COM PREÇO ATUALIZADO E CUPOM:`,
    `👉 ${maskedLink}`,
    ``,
    `📦 Confira as fotos reais dos compradores e o valor promocional de hoje na Shopee!`,
    `🌐 Mais ofertas relâmpago ao vivo: ${siteUrl}`,
    `🔔 Quer ver mais achadinhos todo dia? Já se inscreve no canal!`,
    `💬 Comente "QUERO" para receber novos achadinhos em primeira mão!`,
  ].join("\n");

  const pinnedComment = input.pinnedComment?.trim()
    ? replaceLocalhostInText(input.pinnedComment.trim(), siteUrl)
    : defaultPinned;

  const defaultCaption = [
    `🔥 ${shortName.toUpperCase()} NA PRÁTICA!`,
    `⭐ Um dos achadinhos mais bem avaliados da Shopee!`,
    `💸 Confira o preço atualizado e cupons no link oficial:`,
    `👉 ${maskedLink}`,
    ``,
    `🔔 Quer ver mais achadinhos todo dia? Já se inscreve no canal!`,
    `💬 Comente "QUERO" ou clique no link do primeiro comentário fixado!`,
    `⚠️ Indicação oficial de afiliado. Preços e estoque podem variar na Shopee.`,
    ``,
    hashtags.slice(0, 10).join(" "),
  ].join("\n");

  const description = input.captionText?.trim()
    ? replaceLocalhostInText(input.captionText.trim(), siteUrl)
    : defaultCaption;

  const fallbackPromo = buildPromoAdCopy({
    titleOrProduct: shortName,
    siteUrl,
  });

  return {
    title,
    promoAdTitle: input.promoAdTitle?.trim() || fallbackPromo.promoAdTitle,
    promoAdText: input.promoAdText?.trim() || fallbackPromo.promoAdText,
    viralTitles,
    pinnedComment,
    description,
    tags,
    hashtags,
    maskedLink,
    scriptText: input.scriptText?.trim() || undefined,
    productCount: 1,
    updatedAt: new Date().toISOString(),
  };
}

/** Monta o gabarito completo de postagem para vídeos longos 16:9 (YouTube). */
export function buildLongVideoPostingKit(input: {
  title: string;
  viralTitles?: string[] | null;
  description?: string | null;
  pinnedComment?: string | null;
  tags?: string[] | null;
  hashtags?: string[] | null;
  chapters?: VideoChapter[] | null;
  scriptText?: string | null;
  products?: Array<{ name: string; price?: number | null; link?: string; affiliateLink?: string; slug?: string }>;
  siteUrl?: string;
}): VideoPostingKit {
  const siteUrl = input.siteUrl || DEFAULT_SITE_URL;
  const cleanTitle = (input.title || "Achadinhos da Shopee").trim();
  const products = Array.isArray(input.products) ? input.products : [];
  const chapters = Array.isArray(input.chapters) ? input.chapters : [];

  const generatedTitles = generateHighCtrTitles({
    theme: cleanTitle,
    products: products.length > 0 ? products : [{ name: cleanTitle, price: null }],
  });

  const viralTitles =
    Array.isArray(input.viralTitles) && input.viralTitles.filter(Boolean).length > 0
      ? input.viralTitles.map((t) => String(t).trim()).filter(Boolean)
      : generatedTitles;

  const tags =
    Array.isArray(input.tags) && input.tags.filter(Boolean).length > 0
      ? input.tags.map((t) => String(t).replace(/^#+/, "").trim()).filter(Boolean)
      : generateShortsVideoTags({
          productName: cleanTitle,
          extraTags: ["achadinhos da shopee", "top achadinhos", "compras na shopee", "melhores produtos shopee"],
        });

  const hashtags =
    Array.isArray(input.hashtags) && input.hashtags.filter(Boolean).length > 0
      ? formatHashtagsFromTags(input.hashtags)
      : formatHashtagsFromTags(tags);

  const pinnedComment = input.pinnedComment?.trim()
    ? replaceLocalhostInText(input.pinnedComment.trim(), siteUrl)
    : products.length > 0
    ? generatePinnedComment({ theme: cleanTitle, siteUrl, products })
    : [
        `🔥 QUAL DESSES ACHADINHOS FOI O SEU FAVORITO? Comenta aqui embaixo! 👇`,
        ``,
        `🌐 Todas as Ofertas Relâmpago ao vivo e comparação Shopee × Mercado Livre no nosso site oficial:`,
        `👉 ${siteUrl}`,
        ``,
        `📋 Todos os links oficiais estão na descrição do vídeo!`,
      ].join("\n");

  const productLinksBlock =
    products.length > 0
      ? products
          .map((p, idx) => {
            const link = sanitizePublicAffiliateUrl(
              p.link || p.affiliateLink || (p.slug ? `${siteUrl}/go/${p.slug}` : siteUrl),
              siteUrl
            );
            const priceLabel = p.price && p.price > 0 ? ` — R$ ${p.price.toFixed(2).replace(".", ",")}` : "";
            return `👉 #${idx + 1} ${p.name.slice(0, 62)}${priceLabel}\n🔗 ${link}`;
          })
          .join("\n\n")
      : `🌐 Confira todos os achadinhos e ofertas relâmpago atualizadas:\n👉 ${siteUrl}`;

  let description = input.description?.trim()
    ? replaceLocalhostInText(input.description.trim(), siteUrl)
    : [
        `🔥 ${cleanTitle}`,
        ``,
        `🌐 NOSSO SITE OFICIAL COM OFERTAS RELÂMPAGO AO VIVO:`,
        `👉 ${siteUrl}`,
        ``,
        `🛒 LINKS OFICIAIS VERIFICADOS NA SHOPEE:`,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        productLinksBlock,
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
        ``,
        `🔔 Curtiu? Deixe o LIKE, se inscreva no canal Achadinhos do Dia e comente qual número você mais gostou!`,
        ``,
        hashtags.slice(0, 10).join(" "),
      ].join("\n");

  if (chapters.length > 0) {
    description = injectChaptersIntoDescription(description, chapters);
  }

  const fallbackPromo = buildPromoAdCopy({
    titleOrProduct: cleanTitle,
    benefitHint: products.length > 0 ? `${products.length} achadinhos testados e com link oficial.` : null,
    siteUrl,
  });

  return {
    title: cleanTitle,
    promoAdTitle: fallbackPromo.promoAdTitle,
    promoAdText: fallbackPromo.promoAdText,
    viralTitles,
    pinnedComment,
    description,
    tags,
    hashtags,
    maskedLink: siteUrl,
    scriptText: input.scriptText?.trim() || undefined,
    chapters: chapters.length > 0 ? chapters : undefined,
    productCount: products.length || undefined,
    updatedAt: new Date().toISOString(),
  };
}

/** Faz merge imutável e seguro de um gabarito salvo (ou parcial) com o fallback. */
export function normalizePostingKit(
  raw: Partial<VideoPostingKit> | null | undefined,
  fallback: VideoPostingKit
): VideoPostingKit {
  if (!raw || typeof raw !== "object") return { ...fallback };

  const tags =
    Array.isArray(raw.tags) && raw.tags.length > 0
      ? raw.tags.map((t) => String(t).replace(/^#+/, "").trim()).filter(Boolean)
      : [...fallback.tags];

  const hashtags =
    Array.isArray(raw.hashtags) && raw.hashtags.length > 0
      ? formatHashtagsFromTags(raw.hashtags)
      : formatHashtagsFromTags(tags);

  const viralTitles =
    Array.isArray(raw.viralTitles) && raw.viralTitles.length > 0
      ? raw.viralTitles.map((t) => String(t).trim()).filter(Boolean)
      : [...fallback.viralTitles];

  return {
    ...fallback,
    title: typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : fallback.title,
    promoAdTitle:
      typeof raw.promoAdTitle === "string" && raw.promoAdTitle.trim()
        ? raw.promoAdTitle.trim()
        : fallback.promoAdTitle,
    promoAdText:
      typeof raw.promoAdText === "string" && raw.promoAdText.trim()
        ? raw.promoAdText.trim()
        : fallback.promoAdText,
    viralTitles,
    pinnedComment:
      typeof raw.pinnedComment === "string" && raw.pinnedComment.trim()
        ? replaceLocalhostInText(raw.pinnedComment.trim())
        : fallback.pinnedComment,
    description:
      typeof raw.description === "string" && raw.description.trim()
        ? replaceLocalhostInText(raw.description.trim())
        : fallback.description,
    tags,
    hashtags,
    maskedLink:
      typeof raw.maskedLink === "string" && raw.maskedLink.trim()
        ? sanitizePublicAffiliateUrl(raw.maskedLink)
        : fallback.maskedLink,
    scriptText: typeof raw.scriptText === "string" ? raw.scriptText : fallback.scriptText,
    chapters: Array.isArray(raw.chapters) && raw.chapters.length > 0 ? raw.chapters : fallback.chapters,
    productCount: typeof raw.productCount === "number" ? raw.productCount : fallback.productCount,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
  };
}

/**
 * Converte um id de biblioteca ("root:file.mp4" | "dark:file.mp4") numa chave segura para o Vercel Blob.
 * Retorna null se o formato ou nome for inválido (proteção contra path traversal).
 */
export function buildCloudVideoKey(id: string): string | null {
  const parts = String(id || "").split(":");
  if (parts.length !== 2) return null;
  const [scope, filename] = parts;
  if (scope !== "root" && scope !== "dark") return null;
  if (!isSafeVideoFilename(filename)) return null;
  const stem = filename.replace(/\.(mp4|webm|mov)$/i, "");
  return `${scope}__${stem}`;
}
