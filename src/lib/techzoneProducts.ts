/**
 * Produtos TechZone (server-only)
 *
 * 1. Lê o feed RSS público oficial do canal https://www.youtube.com/@techzone3887 (UCazlSPqeYlqRYynASgCRYRg)
 * 2. Filtra vídeos de gadgets/invenções (descrições com lista de produtos por timestamp MM:SS - Nome URL)
 * 3. Traduz/mapeia cada gadget em inglês (ex.: "FLEXTAIL TINY PUMP 3X", "Boelon Faucet", "RANVOO AICE")
 *    para termos de busca calibrados em português na Shopee Brasil
 * 4. Localiza os produtos equivalentes na Shopee Affiliate Open API já com o link de afiliado oficial
 */
import { searchProductOffers, type ShopeeProductOffer } from "@/lib/shopee";
import { deduplicateProductsByTitle, isSpammyTranslatedTitle } from "@/lib/categoryRelevance";

export const TECHZONE_CHANNEL_URL = "https://www.youtube.com/@techzone3887";
export const TECHZONE_CHANNEL_ID = "UCazlSPqeYlqRYynASgCRYRg";
export const TECHZONE_RSS_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${TECHZONE_CHANNEL_ID}`;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export interface TechZoneMention {
  timestamp: string;
  productName: string;
  sourceUrl?: string;
  shopeeQuery: string;
}

export interface TechZoneShopeeProduct extends ShopeeProductOffer {
  mentionedAs: string;
  matchType: "keyword";
  techzoneVideoId: string;
  techzoneVideoTitle: string;
  techzoneVideoUrl: string;
  techzoneTimestamp: string;
  techzoneProductName: string;
  shopeeQueryUsed: string;
}

export interface TechZoneVideoSummary {
  videoId: string;
  title: string;
  url: string;
  thumbnail: string;
  publishedAt?: string;
  mentions: number;
  extractedItems: TechZoneMention[];
  products: TechZoneShopeeProduct[];
}

export interface TechZoneCatalogResult {
  channelUrl: string;
  channelId: string;
  analyzedAt: string;
  videos: TechZoneVideoSummary[];
  nodes: TechZoneShopeeProduct[];
}

const GADGET_TITLE_RE =
  /\b(gadget(s)?|inven[cç][aãõ]e?s?|produto(s)?|tecnologia|ferramenta(s)?|comprar|acampamento|quintal|casa|cozinha|calor|futuro|inteligente(s)?)\b/i;

const NON_GADGET_TITLE_RE =
  /\b(idiotas?\s+em\s+caminh|erros?\s+industriais|maquin[aá]rio\s+pesado|postos?\s+de\s+gasolina|avi[oõ]es\s+armazenarem|motoristas?\s+de\s+caminh)\b/i;

interface QueryRule {
  pattern: RegExp;
  query: string;
}

/**
 * Mapeamento de nomes/slugs internacionais de gadgets do canal TechZone
 * para termos em português que retornam ofertas reais e de alta conversão na Shopee BR.
 */
const TECHZONE_TRANSLATION_RULES: ReadonlyArray<QueryRule> = [
  { pattern: /\b(tiny\s*pump|air\s*pump|mini\s*pump|inflator|flextail)\b/i, query: "mini bomba de ar portatil" },
  { pattern: /\b(cooling\s*vest|chiltier|ice\s*vest)\b/i, query: "colete refrigerado ventilador" },
  { pattern: /\b(ranvoo|aice|neck\s*(fan|air|cooler)|cooling\s*neck)\b/i, query: "ventilador pescoco portatil" },
  { pattern: /\b(mister\s*brella|misting\s*umbrella|cooling\s*umbrella)\b/i, query: "guarda chuva ventilador spray" },
  { pattern: /\b(outdoor\s*umbrella|patio\s*umbrella|purple\s*leaf)\b/i, query: "ombrelone guarda sol jardim" },
  { pattern: /\b(chilipad|cooling\s*pad|cooling\s*mat|sleep\.me)\b/i, query: "tapete gelado refrescante" },
  { pattern: /\b(hoodie\s*towel|cooling\s*towel)\b/i, query: "toalha gelada refrescante" },
  { pattern: /\b(ice\s*bath|cold\s*plunge)\b/i, query: "banheira dobravel portatil" },
  { pattern: /\b(solar.*cap|cooling.*cap|pixcap|fan\s*hat)\b/i, query: "bone ventilador solar" },
  { pattern: /\b(slingshot|estilingue)\b/i, query: "estilingue profissional" },
  { pattern: /\b(helmet|advant.*carbon)\b/i, query: "capacete moto articulado" },
  { pattern: /\b(faucet|boelon|bathroom\s*faucet|kitchen\s*faucet)\b/i, query: "torneira articulada giratoria" },
  { pattern: /\b(lucidpanel|light\s*panel|led\s*panel|wall\s*panel)\b/i, query: "painel led rgb parede" },
  { pattern: /\b(laundry\s*hoop|swish\s*wash|laundry\s*basket)\b/i, query: "cesto de roupa dobravel" },
  { pattern: /\b(lockbb|smart\s*lock|fingerprint\s*lock|padlock)\b/i, query: "fechadura digital biometrica" },
  { pattern: /\b(patio\s*heater|gardenflare|outdoor\s*heater|propane.*heater)\b/i, query: "aquecedor portatil" },
  { pattern: /\b(pool\s*vacuum|dolphin\s*nautilus|pool\s*cleaner)\b/i, query: "aspirador de piscina" },
  { pattern: /\b(swim\s*jet|igarden)\b/i, query: "bomba piscina filtro" },
  { pattern: /\b(ventorake|leaf\s*vacuum|leaf\s*blower|rake)\b/i, query: "soprador aspirador de folhas" },
  { pattern: /\b(grillspark|grill\s*brush|bbq\s*brush)\b/i, query: "escova limpeza churrasqueira" },
  { pattern: /\b(wifi\s*router|deco\s*\d|mesh\s*router|tp-link)\b/i, query: "roteador wifi mesh" },
  { pattern: /\b(air\s*tent|cubeairtent|camping\s*tent|the\s*cube)\b/i, query: "barraca camping automatica" },
  { pattern: /\b(grilti|titanium\s*grill|portable\s*grill|camping\s*grill)\b/i, query: "churrasqueira portatil camping" },
  { pattern: /\b(water\s*heater|bougerv|portable\s*shower|camping\s*shower)\b/i, query: "chuveiro portatil camping" },
  { pattern: /\b(emergency\s*light|saltwater.*lamp|camping\s*lamp|lantern)\b/i, query: "lanterna led camping solar" },
  { pattern: /\b(raft|inflatable\s*boat|kayak|polar\s*bird)\b/i, query: "bote inflavel caiaque" },
  { pattern: /\b(t-capsule|titaner|edc|multi\s*tool|pocket\s*tool|titanium)\b/i, query: "canivete multifuncional tatico" },
  { pattern: /\b(projector|mini\s*projector)\b/i, query: "mini projetor portatil" },
  { pattern: /\b(vacuum|cordless\s*vacuum|car\s*vacuum)\b/i, query: "aspirador portatil sem fio" },
  { pattern: /\b(power\s*station|solar\s*generator|power\s*bank)\b/i, query: "power bank solar portatil" },
  { pattern: /\b(flashlight|torch|headlamp)\b/i, query: "lanterna led tatica potente" },
  { pattern: /\b(laser|measure|level|wrench|screwdriver|drill)\b/i, query: "parafusadeira eletrica portatil" },
  { pattern: /\b(kitchen|chopper|slicer|knife|blender|coffee)\b/i, query: "mini processador eletrico cozinha" },
  { pattern: /\b(speaker|bluetooth|earbud|headphone)\b/i, query: "caixa de som bluetooth portatil" },
  { pattern: /\b(camera|dashcam|drone|gimbal)\b/i, query: "mini camera wifi portatil" },
  { pattern: /\b(chair|desk|stand|levitexa|ergonomic)\b/i, query: "suporte ergonomico notebook" },
  { pattern: /\b(car|auto|tire|compressor)\b/i, query: "calibrador pneu portatil digital" },
];

export const CURATED_TECHZONE_QUERIES: ReadonlyArray<{ label: string; query: string }> = [
  { label: "Mini Bomba de Ar Portátil", query: "mini bomba de ar portatil" },
  { label: "Ventilador de Pescoço Portátil", query: "ventilador pescoco portatil" },
  { label: "Fechadura Digital Biométrica", query: "fechadura digital biometrica" },
  { label: "Torneira Articulada Giratória", query: "torneira articulada giratoria" },
  { label: "Lanterna LED Tática Solar", query: "lanterna led camping solar" },
  { label: "Mini Projetor Portátil", query: "mini projetor portatil" },
  { label: "Aspirador Portátil Sem Fio", query: "aspirador portatil sem fio" },
  { label: "Luminária LED Sensor de Movimento", query: "luminaria led sensor movimento" },
  { label: "Churrasqueira Portátil Camping", query: "churrasqueira portatil camping" },
  { label: "Calibrador de Pneu Digital Portátil", query: "calibrador pneu portatil digital" },
];

function decodeXmlEntities(text: string): string {
  return (text || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Extrai produtos listados por timestamp na descrição de um vídeo do TechZone.
 * Exemplo real do @techzone3887:
 *   01:11 - FLEXTAIL TINY PUMP 3X https://www.kickstarter.com/projects/flextail/tiny-pump-3x
 */
export function parseTechZoneTimestampProducts(description: string, videoTitle = ""): TechZoneMention[] {
  const lines = decodeXmlEntities(description || "").split(/\r?\n/);
  const items: TechZoneMention[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Aceita "00:00 - Nome https://..." ou "01:23:45 — Nome"
    const match = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—|:]\s*(.+)$/);
    if (!match) continue;

    const timestamp = match[1];
    let rest = match[2].trim();
    const urlMatch = rest.match(/https?:\/\/\S+/i);
    const sourceUrl = urlMatch ? urlMatch[0].replace(/[),.;]+$/, "") : undefined;
    if (urlMatch) {
      rest = rest.replace(urlMatch[0], "").trim();
    }
    const productName = rest.replace(/^[-–—|:\s]+|[-–—|:\s]+$/g, "").trim();
    if (!productName || productName.length < 2) continue;
    if (/^(intro|outro|inscreva|subscribe|contato|email|copyright)/i.test(productName)) continue;

    const key = productName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({
      timestamp,
      productName,
      sourceUrl,
      shopeeQuery: mapTechZoneItemToShopeeQuery(productName, sourceUrl, videoTitle),
    });
  }

  return items;
}

/**
 * Traduz um item extraído do canal TechZone (nome + slug da URL + título do vídeo)
 * em uma busca limpa em português para localizar o produto equivalente na Shopee BR.
 */
export function mapTechZoneItemToShopeeQuery(
  productName: string,
  sourceUrl?: string,
  videoTitle?: string
): string {
  const urlSlug = (sourceUrl || "")
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/[?#].*$/, "")
    .replace(/[-_/]+/g, " ");
  const combined = `${productName} ${urlSlug}`.trim();

  for (const rule of TECHZONE_TRANSLATION_RULES) {
    if (rule.pattern.test(combined)) {
      return rule.query;
    }
  }

  // Fallback contextual pelo tema do vídeo do TechZone
  const normTitle = (videoTitle || "").toLowerCase();
  if (/calor|ver[aã]o/.test(normTitle)) return "mini ventilador portatil";
  if (/acampamento|camping/.test(normTitle)) return "acessorios camping portatil";
  if (/quintal|jardim/.test(normTitle)) return "luminaria solar jardim";
  if (/cozinha/.test(normTitle)) return "utensilios cozinha inteligentes";
  if (/carro|automotivo/.test(normTitle)) return "acessorios carro uteis";

  // Último recurso: limpa caracteres especiais do próprio nome
  const cleanName = productName
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleanName.split(" ").slice(0, 3).join(" ") || "gadget inteligente";
}

async function fetchWithTimeout(url: string, ms = 12000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8" },
      signal: ctrl.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(t);
  }
}

export async function fetchTechZoneVideos(maxVideos = 6): Promise<TechZoneVideoSummary[]> {
  const res = await fetchWithTimeout(TECHZONE_RSS_URL, 12000);
  if (!res.ok) {
    throw new Error(`Feed RSS do canal TechZone respondeu HTTP ${res.status}`);
  }
  const xml = await res.text();
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

  const gadgetVideos: TechZoneVideoSummary[] = [];
  for (const m of entries) {
    const block = m[1];
    const videoId = (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1]?.trim();
    const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").trim();
    const publishedAt = (block.match(/<published>([^<]+)<\/published>/) || [])[1]?.trim();
    const description = (block.match(/<media:description>([\s\S]*?)<\/media:description>/) || [])[1] || "";

    if (!videoId || !title) continue;
    if (NON_GADGET_TITLE_RE.test(title)) continue;

    const extractedItems = parseTechZoneTimestampProducts(description, title);
    const isGadgetVideo = extractedItems.length >= 2 || GADGET_TITLE_RE.test(title);
    if (!isGadgetVideo) continue;

    gadgetVideos.push({
      videoId,
      title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      publishedAt,
      mentions: extractedItems.length,
      extractedItems,
      products: [],
    });
  }

  // Prioriza vídeos que já têm lista estruturada de produtos na descrição
  gadgetVideos.sort((a, b) => b.extractedItems.length - a.extractedItems.length);
  return gadgetVideos.slice(0, maxVideos);
}

let cachedResult: { data: TechZoneCatalogResult; expiresAt: number } | null = null;
const CACHE_TTL_MS = 30 * 60 * 1000;

export async function getTechZoneShopeeProducts(options?: {
  maxVideos?: number;
  maxProductsPerVideo?: number;
  force?: boolean;
}): Promise<TechZoneCatalogResult> {
  const maxVideos = Math.max(1, Math.min(8, options?.maxVideos ?? 5));
  const maxProductsPerVideo = Math.max(1, Math.min(8, options?.maxProductsPerVideo ?? 4));
  const force = Boolean(options?.force);

  if (!force && cachedResult && Date.now() < cachedResult.expiresAt) {
    return cachedResult.data;
  }

  let videos: TechZoneVideoSummary[] = [];
  try {
    videos = await fetchTechZoneVideos(maxVideos);
  } catch (err) {
    console.warn("[TechZone] Falha ao ler RSS do @techzone3887:", (err as any)?.message);
  }

  const globalSeenIds = new Set<string>();
  const allNodes: TechZoneShopeeProduct[] = [];

  for (const video of videos) {
    const itemsToLookup = video.extractedItems.slice(0, maxProductsPerVideo + 2);
    const videoProducts: TechZoneShopeeProduct[] = [];
    const triedQueries = new Set<string>();

    for (const mention of itemsToLookup) {
      if (videoProducts.length >= maxProductsPerVideo) break;
      const qKey = mention.shopeeQuery.toLowerCase();
      if (triedQueries.has(qKey)) continue;
      triedQueries.add(qKey);

      try {
        const res = await searchProductOffers({
          keyword: mention.shopeeQuery,
          sortType: 2,
          page: 1,
          limit: 6,
        });
        const cleanCandidates = deduplicateProductsByTitle(
          (res.nodes || []).filter((n) => !isSpammyTranslatedTitle(n.productName) && parseFloat(n.price) > 0)
        );
        const match = cleanCandidates.find((c) => !globalSeenIds.has(String(c.itemId)));
        if (match) {
          globalSeenIds.add(String(match.itemId));
          const enriched: TechZoneShopeeProduct = {
            ...match,
            mentionedAs: `${mention.timestamp} · ${mention.productName}`,
            matchType: "keyword",
            techzoneVideoId: video.videoId,
            techzoneVideoTitle: video.title,
            techzoneVideoUrl: video.url,
            techzoneTimestamp: mention.timestamp,
            techzoneProductName: mention.productName,
            shopeeQueryUsed: mention.shopeeQuery,
          };
          videoProducts.push(enriched);
          allNodes.push(enriched);
        }
      } catch (err) {
        console.warn(`[TechZone] Shopee falhou para "${mention.shopeeQuery}":`, (err as any)?.message);
      }
    }

    video.products = videoProducts;
  }

  // Se o RSS retornou poucos produtos localizados, complementa com curadoria TechZone viral na Shopee
  if (allNodes.length < 10) {
    for (const curated of CURATED_TECHZONE_QUERIES) {
      if (allNodes.length >= 16) break;
      try {
        const res = await searchProductOffers({
          keyword: curated.query,
          sortType: 2,
          page: 1,
          limit: 5,
        });
        const cleanCandidates = deduplicateProductsByTitle(
          (res.nodes || []).filter((n) => !isSpammyTranslatedTitle(n.productName) && parseFloat(n.price) > 0)
        );
        const match = cleanCandidates.find((c) => !globalSeenIds.has(String(c.itemId)));
        if (match) {
          globalSeenIds.add(String(match.itemId));
          allNodes.push({
            ...match,
            mentionedAs: `Gadget estilo TechZone · ${curated.label}`,
            matchType: "keyword",
            techzoneVideoId: "curated",
            techzoneVideoTitle: "Curadoria Gadgets Estilo TechZone",
            techzoneVideoUrl: TECHZONE_CHANNEL_URL,
            techzoneTimestamp: "Curadoria",
            techzoneProductName: curated.label,
            shopeeQueryUsed: curated.query,
          });
        }
      } catch {
        // segue para o próximo termo curado
      }
    }
  }

  const dedupedNodes = deduplicateProductsByTitle(allNodes);
  const data: TechZoneCatalogResult = {
    channelUrl: TECHZONE_CHANNEL_URL,
    channelId: TECHZONE_CHANNEL_ID,
    analyzedAt: new Date().toISOString(),
    videos: videos.filter((v) => v.products.length > 0 || v.extractedItems.length > 0),
    nodes: dedupedNodes,
  };

  cachedResult = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  return data;
}
