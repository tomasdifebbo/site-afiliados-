/**
 * Achadinhos do YouTube (server-only)
 *
 * 1. Busca no YouTube vídeos recentes sobre "achadinhos da Shopee" (vídeos longos + Shorts)
 * 2. Lê a descrição completa de cada vídeo
 * 3. Encontra os links da Shopee (s.shopee.com.br, shope.ee, shopee.com.br) e o nome citado ao lado
 * 4. Resolve o link curto -> shopId/itemId exatos do produto
 * 5. Consulta a Shopee Affiliate API pelo itemId (dados oficiais + SEU link de afiliado)
 *    - fallback: busca por palavra-chave usando o nome citado no vídeo
 */
import { getProductOfferById, searchProductOffers, type ShopeeProductOffer } from "@/lib/shopee";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const YT_HEADERS = { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.6" };

export interface YouTubeAchadinhoVideo {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  url: string;
  isShort: boolean;
  publishedTime?: string;
  views?: string;
}

export interface ShopeeMention {
  name: string;
  url: string;
}

export interface IdentifiedProduct extends ShopeeProductOffer {
  mentionedAs: string;
  matchType: "link" | "keyword";
  sourceVideoId: string;
  sourceVideoTitle: string;
  sourceChannel: string;
}

export interface VideoWithProducts extends YouTubeAchadinhoVideo {
  mentions: number;
  products: IdentifiedProduct[];
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 12000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

/** Executa tarefas com limite de concorrência, preservando a ordem. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

function extractJsonVar(html: string, varName: string): any | null {
  const re = new RegExp(`(?:var\\s+)?${varName}\\s*=\\s*(\\{[\\s\\S]*?\\});\\s*(?:var\\s|</script>)`);
  const m = html.match(re);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

const textOf = (t: any): string => t?.simpleText || t?.runs?.map((r: any) => r.text).join("") || t?.content || "";

// ---------------------------------------------------------------------------
// 1. Busca de vídeos no YouTube
// ---------------------------------------------------------------------------

/**
 * Busca vídeos no YouTube. `recent=true` ordena por data de envio (vídeos mais novos primeiro).
 */
export async function searchYouTubeAchadinhos(
  query = "achadinhos da shopee",
  maxVideos = 8,
  recent = true
): Promise<YouTubeAchadinhoVideo[]> {
  // sp=CAI%3D -> ordenar por data de envio
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}${recent ? "&sp=CAI%253D" : ""}`;
  const res = await fetchWithTimeout(url, { headers: YT_HEADERS });
  if (!res.ok) throw new Error(`YouTube respondeu HTTP ${res.status}`);

  const data = extractJsonVar(await res.text(), "ytInitialData");
  if (!data) throw new Error("Não foi possível ler os resultados do YouTube (layout alterado).");

  const sections = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const videos: YouTubeAchadinhoVideo[] = [];
  const seen = new Set<string>();

  const push = (v: YouTubeAchadinhoVideo) => {
    if (!v.videoId || seen.has(v.videoId)) return;
    seen.add(v.videoId);
    videos.push(v);
  };

  for (const section of sections) {
    for (const item of section.itemSectionRenderer?.contents || []) {
      const v = item.videoRenderer;
      if (v?.videoId) {
        const lengthText = textOf(v.lengthText);
        push({
          videoId: v.videoId,
          title: textOf(v.title).trim(),
          channel: textOf(v.ownerText) || textOf(v.longBylineText),
          thumbnail: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
          isShort: /^0?:?\d{1,2}$/.test(lengthText) || /^0:\d{2}$/.test(lengthText),
          publishedTime: textOf(v.publishedTimeText) || undefined,
          views: textOf(v.shortViewCountText) || textOf(v.viewCountText) || undefined,
        });
      }

      // Prateleira de Shorts (layout clássico reelShelfRenderer e novo gridShelfViewModel)
      const shortShelfItems = [
        ...(item.reelShelfRenderer?.items || []),
        ...(item.gridShelfViewModel?.contents || []),
      ];
      for (const sh of shortShelfItems) {
        const r = sh.reelItemRenderer;
        const lv = sh.shortsLockupViewModel;
        const id =
          r?.videoId ||
          lv?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
          lv?.entityId?.replace(/^shorts-shelf-item-/, "");
        if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) continue;
        push({
          videoId: id,
          title: textOf(r?.headline) || lv?.overlayMetadata?.primaryText?.content || "Short",
          channel: "",
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          url: `https://www.youtube.com/shorts/${id}`,
          isShort: true,
          views: textOf(r?.viewCountText) || lv?.overlayMetadata?.secondaryText?.content || undefined,
        });
      }
    }
  }

  return videos.slice(0, maxVideos);
}

// ---------------------------------------------------------------------------
// 2. Detalhes / descrição do vídeo
// ---------------------------------------------------------------------------

export async function getYouTubeVideoInfo(videoId: string): Promise<{ title: string; channel: string; description: string }> {
  const res = await fetchWithTimeout(`https://www.youtube.com/watch?v=${videoId}`, { headers: YT_HEADERS });
  if (!res.ok) return { title: "", channel: "", description: "" };
  const html = await res.text();
  const player = extractJsonVar(html, "ytInitialPlayerResponse");
  const d = player?.videoDetails || {};
  return {
    title: d.title || "",
    channel: d.author || "",
    description: d.shortDescription || "",
  };
}

export function extractYouTubeId(urlOrId: string): string | null {
  const s = (urlOrId || "").trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*?v=|shorts\/|embed\/|live\/))([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------
// 3. Extração de menções da Shopee na descrição
// ---------------------------------------------------------------------------

const SHOPEE_LINK_RE = /https?:\/\/(?:s\.shopee\.com\.br|br\.shp\.ee|shp\.ee|shope\.ee|(?:www\.)?shopee\.com\.br)\/[^\s)\]}>"']+/gi;

const NOISE_RE =
  /inscrev|canal|grupo|telegram|whatsapp|instagram|tiktok|cupom|cupons|links? de todos|link(s)? d(os|as) produtos|ofertas e|comunidade|parceria|siga|segue|contato|e-?mail|aviso|afiliad|comiss/i;

function cleanMentionName(raw: string): string {
  return raw
    .replace(SHOPEE_LINK_RE, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^[\s•\-–—*·►▶➡➜→👉👇✅✔️🔗🛒🛍️📦🔥⭐✨💥😍❤️\d.)(:#]+/u, "")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/[:\-–—|]+\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isValidName(name: string): boolean {
  if (name.length < 4 || name.length > 140) return false;
  if (NOISE_RE.test(name)) return false;
  if (/^(shopee|amazon|mercado ?livre|magalu|aliexpress|shein|link|aqui|clique aqui|compre aqui|comprar)$/i.test(name)) return false;
  if (!/[a-zA-ZÀ-ú]{3,}/.test(name)) return false;
  return true;
}

/** Retorna pares { nome citado, link da Shopee } encontrados na descrição. */
export function extractShopeeMentions(description: string, fallbackTitle = ""): ShopeeMention[] {
  const lines = description.split(/\r?\n/).map((l) => l.trim());
  const mentions: ShopeeMention[] = [];
  const seenUrls = new Set<string>();
  let lastName = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    const links = line.match(SHOPEE_LINK_RE);
    if (!links) {
      // Linha só de texto: candidata a nome do próximo link
      const c = cleanMentionName(line);
      if (isValidName(c)) lastName = c;
      continue;
    }

    // Nome na mesma linha ("Produto: https://...") ou na linha anterior
    const inline = cleanMentionName(line.split(links[0])[0]);
    const name = isValidName(inline) ? inline : lastName || fallbackTitle;

    for (const raw of links) {
      const url = raw.replace(/[.,;!?]+$/, "");
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      mentions.push({ name, url });
    }
  }

  return mentions;
}

// ---------------------------------------------------------------------------
// 4. Resolução do link -> shopId / itemId
// ---------------------------------------------------------------------------

function parseIdsFromShopeeUrl(url: string): { shopId: string; itemId: string } | null {
  const m =
    url.match(/-i\.(\d+)\.(\d+)/) ||
    url.match(/\/product\/(\d+)\/(\d+)/) ||
    url.match(/shopee\.com\.br\/[^/?#]+\/(\d{4,})\/(\d{6,})/);
  return m ? { shopId: m[1], itemId: m[2] } : null;
}

const linkCache = new Map<string, { shopId: string; itemId: string } | null>();

export async function resolveShopeeLink(url: string): Promise<{ shopId: string; itemId: string } | null> {
  if (linkCache.has(url)) return linkCache.get(url)!;

  let ids = parseIdsFromShopeeUrl(url);
  let current = url;
  for (let hop = 0; !ids && hop < 4; hop++) {
    try {
      const res = await fetchWithTimeout(current, { redirect: "manual", headers: { "User-Agent": UA } }, 8000);
      const loc = res.headers.get("location");
      if (!loc) break;
      current = new URL(loc, current).toString();
      ids = parseIdsFromShopeeUrl(current);
    } catch {
      break;
    }
  }

  linkCache.set(url, ids);
  return ids;
}

// ---------------------------------------------------------------------------
// 5. Identificação do produto na Shopee Affiliate API
// ---------------------------------------------------------------------------

async function identifyMention(
  mention: ShopeeMention,
  video: YouTubeAchadinhoVideo
): Promise<IdentifiedProduct | null> {
  const base = {
    mentionedAs: mention.name,
    sourceVideoId: video.videoId,
    sourceVideoTitle: video.title,
    sourceChannel: video.channel,
  };

  // a) Produto exato pelo link
  const ids = await resolveShopeeLink(mention.url);
  if (ids) {
    try {
      const offer = await getProductOfferById(ids.itemId);
      if (offer) return { ...offer, ...base, matchType: "link" };
    } catch {}
  }

  // b) Fallback por palavra-chave (nome citado no vídeo)
  const kw = mention.name.split(/\s+/).slice(0, 8).join(" ");
  if (kw.length >= 4) {
    try {
      const res = await searchProductOffers({ keyword: kw, limit: 1, sortType: 2 });
      const offer = res.nodes?.[0];
      if (offer) return { ...offer, ...base, matchType: "keyword" };
    } catch {}
  }
  return null;
}

/** Identifica os produtos citados em um vídeo específico. */
export async function identifyProductsInVideo(
  video: YouTubeAchadinhoVideo,
  maxProductsPerVideo = 15
): Promise<VideoWithProducts> {
  const info = await getYouTubeVideoInfo(video.videoId);
  const merged: YouTubeAchadinhoVideo = {
    ...video,
    title: info.title || video.title,
    channel: info.channel || video.channel,
  };

  const mentions = extractShopeeMentions(info.description, merged.title).slice(0, maxProductsPerVideo);
  const found = await mapLimit(mentions, 2, async (m) => {
    const res = await identifyMention(m, merged);
    await new Promise((r) => setTimeout(r, 80));
    return res;
  });

  // Remove duplicados (mesmo produto com 2 links)
  const seen = new Set<string>();
  const products = found.filter((p): p is IdentifiedProduct => {
    if (!p) return false;
    const key = String(p.itemId);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return { ...merged, mentions: mentions.length, products };
}

// ---------------------------------------------------------------------------
// Orquestração + cache
// ---------------------------------------------------------------------------

const resultCache = new Map<string, { at: number; data: VideoWithProducts[] }>();
const CACHE_MS = 30 * 60 * 1000;

export async function getYouTubeAchadinhos(options: {
  query?: string;
  maxVideos?: number;
  recent?: boolean;
  force?: boolean;
} = {}): Promise<VideoWithProducts[]> {
  const query = options.query?.trim() || "achadinhos da shopee";
  const maxVideos = Math.min(15, Math.max(1, options.maxVideos || 8));
  const recent = options.recent !== false;
  const key = `${query}|${maxVideos}|${recent}`;

  const cached = resultCache.get(key);
  if (!options.force && cached && Date.now() - cached.at < CACHE_MS) return cached.data;

  // Busca um pouco mais de vídeos, pois alguns não têm links da Shopee
  const videos = await searchYouTubeAchadinhos(query, maxVideos * 2, recent);
  const results = await mapLimit(videos, 2, (v) =>
    identifyProductsInVideo(v, 10).catch(() => ({ ...v, mentions: 0, products: [] as IdentifiedProduct[] }))
  );

  const withProducts = results.filter((r) => r.products.length > 0).slice(0, maxVideos);
  // Nunca faz cache de lista vazia para não travar a tela por 30 min após falha transitória
  if (withProducts.length > 0) {
    resultCache.set(key, { at: Date.now(), data: withProducts });
  }
  return withProducts;
}
