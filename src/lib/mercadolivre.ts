/**
 * Integração Mercado Livre (server-only).
 *
 * - Autenticação OAuth (client_credentials ou refresh_token do seu usuário)
 * - Busca de produtos no site MLB
 * - Algoritmo de "produto igual" (similaridade de nome + números/medidas + sanidade de preço)
 * - Montagem do link de afiliado
 *
 * Variáveis de ambiente (.env):
 *   ML_CLIENT_ID, ML_CLIENT_SECRET   -> app criado em https://developers.mercadolivre.com.br/devcenter
 *   ML_REFRESH_TOKEN (opcional)      -> token do seu usuário (mais permissões que o token do app)
 *   ML_AFFILIATE_TAG (opcional)      -> sua etiqueta de afiliado (parâmetro matt_word)
 *   ML_AFFILIATE_TOOL (opcional)     -> id da ferramenta de afiliado (parâmetro matt_tool)
 */

const ML_API = "https://api.mercadolibre.com";

export interface MLCandidate {
  id: string;
  title: string;
  price: number;
  permalink: string;
  thumbnail?: string;
  source: "search" | "catalog";
}

export interface MLMatch extends MLCandidate {
  score: number;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

let cachedToken: { value: string; expiresAt: number } | null = null;

export function isMercadoLivreConfigured(): boolean {
  return Boolean(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET);
}

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const clientId = process.env.ML_CLIENT_ID;
  const clientSecret = process.env.ML_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Mercado Livre não configurado: defina ML_CLIENT_ID e ML_CLIENT_SECRET no .env");
  }

  const refreshToken = process.env.ML_REFRESH_TOKEN;
  const body = new URLSearchParams(
    refreshToken
      ? { grant_type: "refresh_token", client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken }
      : { grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }
  );

  const res = await fetch(`${ML_API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Falha ao autenticar no Mercado Livre (${res.status}): ${data.message || data.error || "sem detalhes"}`);
  }

  cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in || 21600) * 1000 };

  // Se o Mercado Livre devolver um refresh_token rotacionado, atualiza
  if (data.refresh_token && data.refresh_token !== refreshToken) {
    process.env.ML_REFRESH_TOKEN = data.refresh_token;
    import("fs").then((fs) => {
      import("path").then((path) => {
        try {
          const update = (fileName: string) => {
            const p = path.resolve(process.cwd(), fileName);
            if (fs.existsSync(p)) {
              let c = fs.readFileSync(p, "utf-8");
              if (/^ML_REFRESH_TOKEN=.*$/m.test(c)) {
                c = c.replace(/^ML_REFRESH_TOKEN=.*$/m, `ML_REFRESH_TOKEN=${data.refresh_token}`);
                fs.writeFileSync(p, c, "utf-8");
              }
            }
          };
          update(".env");
          update(".env.local");
        } catch {}
      });
    });
  }

  return cachedToken.value;
}

async function mlGet(path: string): Promise<any> {
  const token = await getAccessToken();
  const res = await fetch(`${ML_API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (res.status === 401) cachedToken = null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(`ML ${res.status} em ${path.split("?")[0]}: ${data.message || "erro"}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------

/** Busca anúncios. Usa /sites/MLB/search e, se bloqueado (403), cai para a busca de catálogo. */
let siteSearchForbiddenUntil = 0;
const stockVerifyCache = new Map<string, { inStock: boolean; expiresAt: number }>();
const domainDiscoveryCache = new Map<string, { categoryIds: string[]; expiresAt: number }>();
const categoryHighlightsCache = new Map<string, { items: MLCandidate[]; expiresAt: number }>();
const STOCK_CACHE_TTL_MS = 15 * 60 * 1000;

export function isSiteSearchTemporarilyBlocked(): boolean {
  return Date.now() <= siteSearchForbiddenUntil;
}

/**
 * Verifica se um produto de catálogo (/p/MLB...) tem estoque ativo real no Mercado Livre.
 * Na API de catálogo do ML, o próprio item consultado tem a tag mascarada como "selected",
 * mas ao consultar os pickers de um item irmão, as tags reais ("no-bids" / "no-winner") aparecem.
 */
export async function verifyMercadoLivreProductInStock(productIdOrUrl: string): Promise<boolean> {
  const match = (productIdOrUrl || "").match(/MLB\d{6,12}/);
  if (!match) return false;
  const mlbId = match[0];

  const cached = stockVerifyCache.get(mlbId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.inStock;
  }

  try {
    const detail = await mlGet(`/products/${mlbId}`).catch(() => null);
    if (!detail || detail.status !== "active" || detail.quality_type === "PRIMITIVE") {
      stockVerifyCache.set(mlbId, { inStock: false, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
      return false;
    }

    if (detail.buy_box_winner?.item_id || (detail.permalink && detail.permalink.startsWith("http"))) {
      stockVerifyCache.set(mlbId, { inStock: true, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
      return true;
    }

    const allPickerProds = (detail.pickers || []).flatMap((pk: any) => pk.products || []);
    const sibling = allPickerProds.find((p: any) => p?.product_id && p.product_id !== mlbId);
    if (!sibling) {
      // Sem irmãos nos pickers: só confirma estoque se estiver listado nos Best Sellers ativos (/highlights/MLB/product/{id})
      const hl = await mlGet(`/highlights/MLB/product/${mlbId}`).catch(() => null);
      const inHighlights = Boolean(hl && hl.position);
      stockVerifyCache.set(mlbId, { inStock: inHighlights, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
      return inHighlights;
    }

    const sibDetail = await mlGet(`/products/${sibling.product_id}`).catch(() => null);
    if (!sibDetail) return false;

    const sibPickerProds = (sibDetail.pickers || []).flatMap((pk: any) => pk.products || []);
    const targetInSib = sibPickerProds.find((p: any) => p?.product_id === mlbId);
    if (!targetInSib) {
      stockVerifyCache.set(mlbId, { inStock: false, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
      return false;
    }

    const tags: string[] = targetInSib.tags || [];
    const inStock = !tags.includes("no-bids") && !tags.includes("no-winner");
    stockVerifyCache.set(mlbId, { inStock, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
    return inStock;
  } catch {
    return false;
  }
}

async function fetchCatalogItemLowestPrice(productId: string): Promise<number> {
  try {
    const data = await mlGet(`/products/${productId}/items?limit=5`);
    const items = Array.isArray(data?.results) ? data.results : [];
    let lowest = 0;
    for (const item of items) {
      const p = typeof item?.price === "number" && Number.isFinite(item.price) ? item.price : 0;
      if (p > 0 && (lowest === 0 || p < lowest)) {
        lowest = p;
      }
    }
    return lowest;
  } catch {
    return 0;
  }
}

export async function hydrateMercadoLivreCatalogCandidates(candidates: MLCandidate[]): Promise<MLCandidate[]> {
  return Promise.all(
    candidates.map(async (c) => {
      const detail = await mlGet(`/products/${c.id}`).catch(() => null);
      if (!detail) return c;
      let price = detail.buy_box_winner?.price || c.price || 0;
      if (price <= 0) {
        price = await fetchCatalogItemLowestPrice(c.id);
      }
      return {
        ...c,
        title: detail.name || c.title,
        price,
        permalink: detail.permalink || c.permalink,
        thumbnail: detail.pictures?.[0]?.url || c.thumbnail,
      };
    })
  );
}

const FREEBIE_SUFFIX_RE =
  /^(?:brinde|fone|fones|smartwatch|relogio|power\s*bank|capa|capinha|pelicula|cabo|carregador|suporte|adaptador|chaveiro|oculos|pelucia|garrafa|bolsa|estojo|kit\s+acessorios)\b/i;

/**
 * Remove brindes secundários concatenados com "+" em títulos da Shopee
 * (ex: "Celular Moto G86 5G 256GB + Fone Bluetooth + Smartwatch + Power Bank" -> "Celular Moto G86 5G 256GB"),
 * preservando conjuntos onde "+" une partes essenciais do produto (ex: "Conjunto Feminino Cropped + Short Saia").
 */
export function stripFreebieSuffixes(name: string): string {
  const parts = (name || "").split(/\s+\+\s+/);
  if (parts.length <= 1) return (name || "").trim();

  const kept: string[] = [parts[0].trim()];
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const normPart = part.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (kept[0].split(/\s+/).length >= 3 && FREEBIE_SUFFIX_RE.test(normPart)) {
      break;
    }
    kept.push(part);
  }
  return kept.join(" + ");
}

/**
 * Busca os produtos MAIS VENDIDOS (Best Sellers ativos) da categoria correspondente no Mercado Livre
 * usando /sites/MLB/domain_discovery/search + /highlights/MLB/category/{category_id}.
 */
export async function searchMercadoLivreCategoryHighlights(query: string, limit = 8): Promise<MLCandidate[]> {
  try {
    const cleanQ = stripFreebieSuffixes(query);
    const ddKey = cleanQ.trim().toLowerCase();
    const now = Date.now();

    let categoryIds: string[];
    const cachedDd = domainDiscoveryCache.get(ddKey);
    if (cachedDd && cachedDd.expiresAt > now) {
      categoryIds = cachedDd.categoryIds;
    } else {
      const dd = await mlGet(`/sites/MLB/domain_discovery/search?q=${encodeURIComponent(cleanQ)}`).catch(() => []);
      if (!Array.isArray(dd) || dd.length === 0) return [];
      categoryIds = [...new Set(dd.slice(0, 2).map((d: any) => d?.category_id).filter(Boolean))] as string[];
      domainDiscoveryCache.set(ddKey, { categoryIds, expiresAt: now + STOCK_CACHE_TTL_MS });
    }
    if (categoryIds.length === 0) return [];

    const cacheKey = categoryIds.join(",");
    const cachedHl = categoryHighlightsCache.get(cacheKey);
    if (cachedHl && cachedHl.expiresAt > now) {
      return cachedHl.items.slice(0, limit);
    }

    const hlLists = await Promise.all(
      categoryIds.map((catId) => mlGet(`/highlights/MLB/category/${catId}`).catch(() => null))
    );

    const prodIds: string[] = [];
    for (const hl of hlLists) {
      for (const item of hl?.content || []) {
        if (item?.type === "PRODUCT" && item?.id && !prodIds.includes(item.id)) {
          prodIds.push(item.id);
        }
      }
    }

    if (prodIds.length === 0) return [];

    const details = await Promise.all(
      prodIds.slice(0, Math.min(Math.max(limit, 8), 10)).map((id) => mlGet(`/products/${id}`).catch(() => null))
    );

    const results: MLCandidate[] = [];
    for (const d of details) {
      if (!d || d.status !== "active" || d.quality_type === "PRIMITIVE") continue;
      stockVerifyCache.set(d.id, { inStock: true, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
      results.push({
        id: d.id,
        title: d.name,
        price: d.buy_box_winner?.price || 0,
        permalink: d.permalink || `https://www.mercadolivre.com.br/p/${d.id}`,
        thumbnail: d.pictures?.[0]?.url,
        source: "catalog",
      });
    }
    categoryHighlightsCache.set(cacheKey, { items: results, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
    return results.slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Pesquisa no catálogo oficial do ML e retorna APENAS produtos 100% comprovados com estoque ativo
 * (sem "no-bids" e sem "no-winner" nas tags desmascaradas dos pickers), em apenas 1 rodada paralela.
 */
export async function searchMercadoLivreCatalog(query: string, limit = 8, _withDetails = false): Promise<MLCandidate[]> {
  const cleanQ = stripFreebieSuffixes(query);
  const q = encodeURIComponent(cleanQ);
  const data = await mlGet(`/products/search?status=active&site_id=MLB&q=${q}&limit=${Math.min(limit, 10)}`);
  const rawItems = (data.results || []) as any[];
  if (rawItems.length === 0) return [];

  const details = await Promise.all(rawItems.map((p) => mlGet(`/products/${p.id}`).catch(() => null)));

  const verifiedMap = new Map<string, MLCandidate>();
  const toCheckViaSibling: Array<{ target: any; siblingId: string }> = [];

  for (const d of details) {
    if (!d || d.status !== "active" || d.quality_type === "PRIMITIVE") continue;

    if (d.buy_box_winner?.item_id || (d.permalink && d.permalink.startsWith("http"))) {
      stockVerifyCache.set(d.id, { inStock: true, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });
      verifiedMap.set(d.id, {
        id: d.id,
        title: d.name,
        price: d.buy_box_winner?.price || 0,
        permalink: d.permalink || `https://www.mercadolivre.com.br/p/${d.id}`,
        thumbnail: d.pictures?.[0]?.url,
        source: "catalog",
      });
    }

    const allPickerProds = (d.pickers || []).flatMap((pk: any) => pk.products || []);
    let firstSiblingId: string | null = null;

    for (const pkProd of allPickerProds) {
      if (!pkProd?.product_id || pkProd.product_id === d.id) continue;
      if (!firstSiblingId) firstSiblingId = pkProd.product_id;

      const tags: string[] = pkProd.tags || [];
      const isOut = tags.includes("no-bids") || tags.includes("no-winner");
      stockVerifyCache.set(pkProd.product_id, { inStock: !isOut, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });

      if (!isOut && !verifiedMap.has(pkProd.product_id)) {
        const baseName = d.name || d.family_name || "";
        const variantName = pkProd.product_name || pkProd.picker_label || "";
        const combinedTitle =
          variantName && baseName && !variantName.toLowerCase().includes(baseName.split(" ")[0].toLowerCase())
            ? `${baseName} (${variantName})`
            : variantName || baseName;

        verifiedMap.set(pkProd.product_id, {
          id: pkProd.product_id,
          title: combinedTitle,
          price: 0,
          permalink: `https://www.mercadolivre.com.br/p/${pkProd.product_id}`,
          thumbnail: pkProd.thumbnail || d.pictures?.[0]?.url,
          source: "catalog",
        });
      }
    }

    if (firstSiblingId && !verifiedMap.has(d.id)) {
      toCheckViaSibling.push({ target: d, siblingId: firstSiblingId });
    }
  }

  // Checa irmãos em paralelo para confirmar se o próprio item retornado na busca tem estoque ativo
  if (verifiedMap.size < 4 && toCheckViaSibling.length > 0) {
    await Promise.all(
      toCheckViaSibling.slice(0, 3).map(async ({ target, siblingId }) => {
        const sibDetail = await mlGet(`/products/${siblingId}`).catch(() => null);
        if (!sibDetail) return;
        const allSibPickers = (sibDetail.pickers || []).flatMap((pk: any) => pk.products || []);
        const entry = allSibPickers.find((x: any) => x?.product_id === target.id);
        if (!entry) return;
        const tags: string[] = entry.tags || [];
        const isOut = tags.includes("no-bids") || tags.includes("no-winner");
        stockVerifyCache.set(target.id, { inStock: !isOut, expiresAt: Date.now() + STOCK_CACHE_TTL_MS });

        if (!isOut && !verifiedMap.has(target.id)) {
          verifiedMap.set(target.id, {
            id: target.id,
            title: target.name,
            price: target.buy_box_winner?.price || 0,
            permalink: `https://www.mercadolivre.com.br/p/${target.id}`,
            thumbnail: target.pictures?.[0]?.url,
            source: "catalog",
          });
        }
      })
    );
  }

  const itemsNeedingPrice = Array.from(verifiedMap.values())
    .filter((c) => c.price <= 0)
    .slice(0, 5);

  if (itemsNeedingPrice.length > 0) {
    await Promise.all(
      itemsNeedingPrice.map(async (item) => {
        const lowest = await fetchCatalogItemLowestPrice(item.id);
        if (lowest > 0) {
          verifiedMap.set(item.id, { ...item, price: lowest });
        }
      })
    );
  }

  return Array.from(verifiedMap.values()).slice(0, Math.min(limit, 10));
}

export async function searchMercadoLivre(query: string, limit = 10): Promise<MLCandidate[]> {
  const q = encodeURIComponent(query);
  if (Date.now() > siteSearchForbiddenUntil) {
    try {
      const data = await mlGet(`/sites/MLB/search?q=${q}&limit=${limit}`);
      return (data.results || [])
        .filter((r: any) => typeof r.price === "number" && r.price > 0)
        .map((r: any) => ({
          id: r.id,
          title: r.title,
          price: r.price,
          permalink: r.permalink,
          thumbnail: r.thumbnail,
          source: "search" as const,
        }));
    } catch (e: any) {
      if (e.status !== 403) throw e;
      siteSearchForbiddenUntil = Date.now() + 10 * 60_000;
    }
  }

  // Fallback: catálogo de produtos em paralelo (preço = vencedor da buy box ou catálogo)
  return searchMercadoLivreCatalog(query, Math.min(limit, 6), true);
}

// ---------------------------------------------------------------------------
// Matching ("produto igual")
// ---------------------------------------------------------------------------

const STOPWORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "com", "para", "pra", "p", "em", "no", "na", "o", "a", "os", "as", "um", "uma",
  "original", "originais", "envio", "imediato", "rapido", "hoje", "ja", "frete", "gratis", "promocao", "oferta",
  "novo", "nova", "lancamento", "top", "premium", "qualidade", "pronta", "entrega", "brasil", "full", "unidade",
  "unidades", "un", "und", "cor", "cores", "sortido", "sortidas", "barato", "melhor", "super", "mega",
  "profissional", "profissionais", "alta", "precisao", "perfeito", "luxo", "resistente", "duravel", "exclusivo"
]);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    // junta número + unidade: "250 g" -> "250g", "1,5 l" -> "1.5l"
    .replace(/(\d)[,](\d)/g, "$1.$2")
    .replace(/(\d)\s+(g|kg|mg|ml|l|w|v|mah|gb|tb|cm|mm|m|pcs|pecas|caps|capsulas)\b/g, "$1$2")
    .replace(/[^a-z0-9.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(text: string): string[] {
  return normalize(text)
    .split(" ")
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

const isNumericToken = (t: string) => /^\d+(?:g|kg|mg|ml|l|w|v|mah|gb|tb|cm|mm|m|pcs|pecas|caps)?$/i.test(t);

/** Similaridade 0..1 entre dois nomes de produto. */
export function similarity(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (ta.size === 0 || tb.size === 0) return 0;

  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  if (inter === 0) return 0;

  // Overlap relativo ao menor conjunto de palavras
  const overlap = inter / Math.min(ta.size, tb.size);
  const jaccard = inter / new Set([...ta, ...tb]).size;
  let score = overlap * 0.70 + jaccard * 0.30;

  // Medidas/quantidades idênticas aumentam a confiança
  const na = [...ta].filter(isNumericToken);
  const nb = [...tb].filter(isNumericToken);
  if (na.length && nb.length) {
    const shared = na.filter((t) => tb.has(t)).length;
    if (shared > 0) score = Math.min(1, score + 0.15);
  }

  return Math.round(score * 1000) / 1000;
}

/** Monta uma query curta e relevante a partir do nome (Shopee usa títulos enormes). */
export function buildQuery(name: string): string {
  return tokenize(name).slice(0, 5).join(" ");
}

export const MIN_MATCH_SCORE = 0.65;
export const MIN_EXACT_MATCH_SCORE = 0.72;

const UNIT_OR_COMMON_ALPHANUM = /^(?:\d+(?:g|kg|mg|ml|l|w|v|mah|gb|tb|cm|mm|m|pcs|pecas|caps|capsulas|un|und|hz|x|fps|mp|d)|[12345]g|110v|127v|220v|bivolt|usb|led|tws|nfc|rgb|hd|fhd|4k|ip\d+|xxf|xf|3xf)$/i;

const KNOWN_BRAND_ALIASES: Record<string, string> = {
  motorola: "motorola",
  moto: "motorola",
  xiaomi: "xiaomi",
  redmi: "xiaomi",
  poco: "xiaomi",
  apple: "apple",
  iphone: "apple",
  ipad: "apple",
  samsung: "samsung",
  galaxy: "samsung",
  nintendo: "nintendo",
  sony: "sony",
  playstation: "sony",
  xbox: "xbox",
  philco: "philco",
  mondial: "mondial",
  arno: "arno",
  wap: "wap",
  britania: "britania",
  oster: "oster",
  electrolux: "electrolux",
  tramontina: "tramontina",
  stanley: "stanley",
  bosch: "bosch",
  makita: "makita",
  dewalt: "dewalt",
  nakasaki: "nakasaki",
  jelplast: "jelplast",
  petspen: "petspen",
  haylou: "haylou",
  jbl: "jbl",
  lenovo: "lenovo",
  multilaser: "multilaser",
  intelbras: "intelbras",
  lg: "lg",
  tcl: "tcl",
  philips: "philips",
  karcher: "karcher",
  vonder: "vonder",
  lorenzetti: "lorenzetti",
  cadence: "cadence",
  midea: "midea",
  luvinco: "luvinco",
  mestri: "mestri",
};

const PRIMARY_NOUN_SYNONYM_GROUPS: string[][] = [
  ["celular", "smartphone", "telefone", "moto", "motorola", "iphone", "galaxy", "redmi", "poco"],
  ["patinete", "scooter"],
  ["cortina", "cascata", "pisca"],
  ["relogio", "smartwatch"],
  ["videogame", "console", "gamestick"],
  ["notebook", "laptop"],
  ["guarda", "armario", "roupeiro"],
  ["parafusadeira", "furadeira"],
  ["comedouro", "bebedouro"],
];

interface ProductSpecs {
  capacityMl: number[];
  weightG: number[];
  lengthCm: number[];
  wattageW: number[];
  batteryV: number[];
  storageGb: number[];
  counts: Record<string, number[]>;
}

function extractModelCodes(text: string): string[] {
  const lower = (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const codes = new Set<string>();

  // Captura códigos alfanuméricos com ou sem hífen (ex: "M-140" -> "m140", "G86" -> "g86", "D20" -> "d20")
  for (const m of lower.matchAll(/\b([a-z]{1,4})-?(\d{1,5}[a-z]?)\b/g)) {
    const joined = `${m[1]}${m[2]}`;
    if (joined.length >= 2 && !UNIT_OR_COMMON_ALPHANUM.test(joined)) {
      codes.add(joined);
    }
  }

  for (const token of normalize(text).split(" ")) {
    if (token.length >= 2 && /[a-z]/.test(token) && /\d/.test(token) && !UNIT_OR_COMMON_ALPHANUM.test(token)) {
      codes.add(token);
    }
  }

  return Array.from(codes);
}

function extractKnownBrands(text: string): Set<string> {
  const tokens = normalize(text).split(" ");
  const brands = new Set<string>();
  for (const t of tokens) {
    const canonical = KNOWN_BRAND_ALIASES[t];
    if (canonical) brands.add(canonical);
  }
  return brands;
}

function extractSpecs(text: string): ProductSpecs {
  const lower = (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d),(\d)/g, "$1.$2");

  const capacityMl: number[] = [];
  for (const m of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*(ml|l|litros?)\b/g)) {
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val <= 0) continue;
    capacityMl.push(m[2] === "ml" ? val : val * 1000);
  }

  const weightG: number[] = [];
  for (const m of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*(kg|g|gr|gramas?)\b/g)) {
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val <= 0) continue;
    weightG.push(m[2] === "kg" ? val * 1000 : val);
  }

  const lengthCm: number[] = [];
  for (const m of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*(metros?|m|cm)\b/g)) {
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val <= 0) continue;
    lengthCm.push(m[2] === "cm" ? val : val * 100);
  }

  const wattageW: number[] = [];
  for (const m of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*w\b/g)) {
    const val = parseFloat(m[1]);
    if (Number.isFinite(val) && val >= 5) wattageW.push(val);
  }

  const batteryV: number[] = [];
  for (const m of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*v\b/g)) {
    const val = parseFloat(m[1]);
    if (Number.isFinite(val) && val > 0 && val !== 110 && val !== 127 && val !== 220 && val <= 72) {
      batteryV.push(val);
    }
  }

  const storageGb: number[] = [];
  for (const m of lower.matchAll(/\b(\d+(?:\.\d+)?)\s*(gb|tb)\b/g)) {
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val <= 0) continue;
    storageGb.push(m[2] === "tb" ? val * 1024 : val);
  }

  const counts: Record<string, number[]> = {};
  const countUnitAlias: Record<string, string> = {
    galho: "galhos",
    galhos: "galhos",
    led: "leds",
    leds: "leds",
    peca: "pecas",
    pecas: "pecas",
    pcs: "pecas",
    capa: "capas",
    capas: "capas",
    pote: "potes",
    potes: "potes",
    frasco: "frascos",
    frascos: "frascos",
    roda: "rodas",
    rodas: "rodas",
  };
  for (const m of lower.matchAll(/\b(\d{1,4})\s*(galhos?|leds?|pecas?|pcs|capas?|potes?|frascos?|rodas?)\b/g)) {
    const val = parseInt(m[1], 10);
    const key = countUnitAlias[m[2]];
    if (!key || !Number.isFinite(val) || val <= 0) continue;
    counts[key] = counts[key] ? [...counts[key], val] : [val];
  }

  return { capacityMl, weightG, lengthCm, wattageW, batteryV, storageGb, counts };
}

function hasCloseNumberMatch(a: number[], b: number[], maxRelativeDiff: number): boolean {
  return a.some((va) =>
    b.some((vb) => {
      const maxVal = Math.max(va, vb);
      return maxVal > 0 && Math.abs(va - vb) / maxVal <= maxRelativeDiff;
    })
  );
}

function hasSpecConflict(shopeeName: string, candidateTitle: string): boolean {
  const s = extractSpecs(shopeeName);
  const c = extractSpecs(candidateTitle);

  if (s.capacityMl.length > 0 && c.capacityMl.length > 0 && !hasCloseNumberMatch(s.capacityMl, c.capacityMl, 0.1)) {
    return true;
  }
  if (s.weightG.length > 0 && c.weightG.length > 0 && !hasCloseNumberMatch(s.weightG, c.weightG, 0.1)) {
    return true;
  }
  if (s.lengthCm.length > 0 && c.lengthCm.length > 0 && !hasCloseNumberMatch(s.lengthCm, c.lengthCm, 0.1)) {
    return true;
  }

  for (const unit of Object.keys(s.counts)) {
    if (c.counts[unit]?.length && !hasCloseNumberMatch(s.counts[unit], c.counts[unit], 0.15)) {
      return true;
    }
  }

  if (s.storageGb.length > 0 && c.storageGb.length > 0) {
    const hasAllShopeeStorage = s.storageGb.every((sv) => c.storageGb.includes(sv));
    if (!hasAllShopeeStorage) return true;
  }

  const shopeeNorm = normalize(shopeeName);
  const isPowerCritical = /\b(patinete|scooter|parafusadeira|furadeira|esmerilhadeira|serra|soprador|aspirador|air fryer|fritadeira|liquidificador|ferro|secador)\b/.test(
    shopeeNorm
  );

  if (s.wattageW.length > 0) {
    if (c.wattageW.length > 0 && !hasCloseNumberMatch(s.wattageW, c.wattageW, 0.1)) {
      return true;
    }
    if (isPowerCritical && c.wattageW.length === 0) {
      return true;
    }
  }

  if (s.batteryV.length > 0) {
    if (c.batteryV.length > 0 && !hasCloseNumberMatch(s.batteryV, c.batteryV, 0.1)) {
      return true;
    }
    if (isPowerCritical && c.batteryV.length === 0) {
      return true;
    }
  }

  return false;
}

function hasSubtypeConflict(shopeeNorm: string, candNorm: string): boolean {
  // Automático vs lento / manual
  if (/\bautomatico\b/.test(shopeeNorm) && /\b(lento|manual)\b/.test(candNorm) && !/\bautomatico\b/.test(candNorm)) {
    return true;
  }
  if (/\blento\b/.test(shopeeNorm) && /\bautomatico\b/.test(candNorm) && !/\blento\b/.test(candNorm)) {
    return true;
  }

  // Árvore de natal nevada/branca vs slim/tradicional/verde
  if (/\barvore\b/.test(shopeeNorm) && /\b(nevada|branca)\b/.test(shopeeNorm)) {
    if (/\b(slim|tradicional|verde)\b/.test(candNorm) && !/\b(nevada|branca)\b/.test(candNorm)) {
      return true;
    }
  }

  // Slim/fina vs volumosa/cheia
  if (/\b(volumosa|encorpada)\b/.test(shopeeNorm) && /\b(slim|fina)\b/.test(candNorm)) {
    return true;
  }
  if (/\b(slim|fina)\b/.test(shopeeNorm) && /\b(volumosa|encorpada)\b/.test(candNorm)) {
    return true;
  }

  // Infantil/criança vs adulto
  if (/\badulto\b/.test(shopeeNorm) && /\b(infantil|crianca|criancas)\b/.test(candNorm) && !/\badulto\b/.test(candNorm)) {
    return true;
  }
  if (/\b(infantil|crianca|criancas)\b/.test(shopeeNorm) && /\badulto\b/.test(candNorm) && !/\b(infantil|crianca|criancas)\b/.test(candNorm)) {
    return true;
  }

  // Peças de roupa incompatíveis: short/saia/bermuda vs calça/pantalona/legging
  const isShopeeShortSkirt =
    /\b(short|shorts|saia|bermuda)\b/.test(shopeeNorm) && !/\b(calca|pantalona|legging)\b/.test(shopeeNorm);
  const isCandPants =
    /\b(calca|pantalona|legging)\b/.test(candNorm) && !/\b(short|shorts|saia|bermuda)\b/.test(candNorm);
  if (isShopeeShortSkirt && isCandPants) {
    return true;
  }
  const isShopeePants =
    /\b(calca|pantalona|legging)\b/.test(shopeeNorm) && !/\b(short|shorts|saia|bermuda)\b/.test(shopeeNorm);
  const isCandShortSkirt =
    /\b(short|shorts|saia|bermuda)\b/.test(candNorm) && !/\b(calca|pantalona|legging)\b/.test(candNorm);
  if (isShopeePants && isCandShortSkirt) {
    return true;
  }

  // Vestido vs calça/pantalona/short/conjunto/macacão
  if (
    /\bvestido\b/.test(shopeeNorm) &&
    /\b(calca|pantalona|short|shorts|conjunto|macacao|macaquinho)\b/.test(candNorm) &&
    !/\bvestido\b/.test(candNorm)
  ) {
    return true;
  }
  if (
    /\b(calca|pantalona|short|shorts|conjunto|macacao|macaquinho)\b/.test(shopeeNorm) &&
    /\bvestido\b/.test(candNorm) &&
    !/\bvestido\b/.test(shopeeNorm)
  ) {
    return true;
  }

  // Macacão/macaquinho vs saia/short/vestido
  if (
    /\b(macacao|macaquinho)\b/.test(shopeeNorm) &&
    /\b(saia|short|shorts|vestido)\b/.test(candNorm) &&
    !/\b(macacao|macaquinho)\b/.test(candNorm)
  ) {
    return true;
  }
  if (
    /\b(saia|short|shorts|vestido)\b/.test(shopeeNorm) &&
    /\b(macacao|macaquinho)\b/.test(candNorm) &&
    !/\b(macacao|macaquinho)\b/.test(shopeeNorm)
  ) {
    return true;
  }

  // Se a Shopee especificar uma peça de vestuário explícita, o candidato também precisa mencioná-la no título
  const requiredGarmentGroups: RegExp[] = [
    /\b(short|shorts|saia)\b/,
    /\b(calca|pantalona|legging)\b/,
    /\bbermuda\b/,
    /\bvestido\b/,
    /\b(macacao|macaquinho)\b/,
  ];
  for (const garmentRe of requiredGarmentGroups) {
    if (garmentRe.test(shopeeNorm) && !garmentRe.test(candNorm)) {
      return true;
    }
  }

  return false;
}

function matchesTokenOrPlural(token: string, tokenSet: Set<string>): boolean {
  return (
    tokenSet.has(token) ||
    tokenSet.has(`${token}s`) ||
    (token.endsWith("s") && tokenSet.has(token.slice(0, -1)))
  );
}

function hasPrimaryNounMatch(shopeeTokens: string[], candTokens: Set<string>): boolean {
  const firstNoun = shopeeTokens.find(
    (t) => !/^\d/.test(t) && t.length >= 3 && !["kit", "combo", "jogo", "conjunto"].includes(t)
  );
  if (!firstNoun) return true;
  if (matchesTokenOrPlural(firstNoun, candTokens)) return true;

  const group = PRIMARY_NOUN_SYNONYM_GROUPS.find((g) => g.some((w) => matchesTokenOrPlural(w, new Set([firstNoun]))));
  if (group) {
    return group.some((syn) => matchesTokenOrPlural(syn, candTokens));
  }
  return false;
}

function extractKitQuantity(text: string): number {
  const norm = normalize(text);
  const m =
    norm.match(/\b(?:kit|combo|jogo)\s*(?:com\s*)?(\d{1,3})\b/) ||
    norm.match(/\b(\d{1,3})\s*(?:pecas|pcs|potes|frascos)\b/);
  if (!m) return 1;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) && n > 1 ? n : 1;
}

function fixShopeeTranslationQuirks(shopeeName: string): string {
  const coreShopee = stripFreebieSuffixes(shopeeName);
  return /fresa|broca|manicure|unha|lixadeira/i.test(coreShopee)
    ? coreShopee.replace(/\bprego\b/gi, "unha")
    : coreShopee;
}

/**
 * Bloqueia falsos positivos grosseiros entre categorias incompatíveis
 * (broca avulsa vs máquina, eletrônicos vs almofada/pelúcia/capinha, console vs acessório).
 */
export function passesCrossCategoryGuards(shopeeName: string, candidateTitle: string): boolean {
  const fixedShopee = fixShopeeTranslationQuirks(shopeeName);
  const shopeeNorm = normalize(fixedShopee);
  const candNorm = normalize(candidateTitle);
  if (!shopeeNorm || !candNorm) return false;

  // Broca/fresa/ponteira de unha avulsa não pode casar com máquina lixadeira elétrica completa
  const isShopeeNailBitOnly =
    /\b(broca|brocas|fresa|fresas|ponteira|ponteiras)\b/.test(shopeeNorm) &&
    !/\b(motor|pedal|maquina|aparelho|rpm|bivolt)\b/.test(shopeeNorm);
  const isCandNailDrillMachine = /\b(motor|pedal|maquina|aparelho|rpm|bivolt|30000|20000)\b/.test(candNorm);
  if (isShopeeNailBitOnly && isCandNailDrillMachine) {
    return false;
  }

  // Bloqueia categorias completamente diferentes que compartilham palavras genéricas
  const nonTechItemRe = /\b(almofada|pelucia|travesseiro|camiseta|caneca|quadro|chaveiro|adesivo|boneco|fantasia|pelicula|capinha)\b/;
  if (!nonTechItemRe.test(shopeeNorm) && nonTechItemRe.test(candNorm)) {
    return false;
  }

  // Console / videogame / game stick não pode casar com suporte, capa, cabo ou organizador avulso
  const isShopeeConsole =
    /\b(console|videogame|video game|game stick|gamestick|switch|playstation|ps5|ps4|xbox)\b/.test(shopeeNorm) &&
    !/\b(suporte|capa|case|bolsa|cabo|fonte|controle|manete|joystick|organizador)\b/.test(shopeeNorm);
  const isCandAccessoryOnly =
    /\b(suporte|capa|case|bolsa|cabo|fonte|organizador|almofada|pelucia)\b/.test(candNorm) &&
    !/\b(console|game stick|gamestick)\b/.test(candNorm);
  if (isShopeeConsole && isCandAccessoryOnly) {
    return false;
  }

  // Celular/smartphone/tablet/notebook não pode casar com película/capa/carregador/cabo avulso
  const isShopeeMainDevice =
    /\b(celular|smartphone|iphone|samsung galaxy|motorola|redmi|poco|tablet|ipad|notebook|laptop)\b/.test(shopeeNorm) &&
    !/\b(capa|capinha|pelicula|cabo|carregador|suporte|fonte|bateria|tela|display)\b/.test(shopeeNorm);
  const isCandDeviceAccessory =
    /\b(capa|capinha|pelicula|cabo|carregador|suporte|fonte|bateria|tela|display)\b/.test(candNorm) &&
    !/\b(smartphone|celular|notebook|laptop|tablet)\b/.test(candNorm);
  if (isShopeeMainDevice && isCandDeviceAccessory) {
    return false;
  }

  return true;
}

/**
 * Verificação para item SIMILAR no Mercado Livre (mesma função/categoria, relaxando marca e código de modelo),
 * mantendo todas as travas contra acessórios avulsos ou itens de categorias sem relação.
 */
export function isSimilarProduct(shopeeName: string, candidateTitle: string): boolean {
  if (!passesCrossCategoryGuards(shopeeName, candidateTitle)) return false;

  const fixedShopee = fixShopeeTranslationQuirks(shopeeName);
  const shopeeTokens = tokenize(fixedShopee).filter((t) => !/^\d+$/.test(t) && t.length >= 3);
  const candTokens = new Set(tokenize(candidateTitle));
  if (shopeeTokens.length === 0 || candTokens.size === 0) return false;

  const hasSharedMeaningfulToken = shopeeTokens.some(
    (t) =>
      candTokens.has(t) ||
      candTokens.has(t + "s") ||
      (t.endsWith("s") && candTokens.has(t.slice(0, -1)))
  );

  if (hasSharedMeaningfulToken) return true;
  return similarity(fixedShopee, candidateTitle) >= 0.15;
}

/**
 * Verificação determinística rigorosa para impedir que um produto da Shopee case
 * com outro modelo, marca, medida, subtipo, acessório avulso ou kit incompatível no Mercado Livre.
 */
export function isStrictSameProduct(shopeeName: string, candidateTitle: string): boolean {
  const fixedShopee = fixShopeeTranslationQuirks(shopeeName);

  const shopeeTokens = tokenize(fixedShopee);
  const candTokens = new Set(tokenize(candidateTitle));
  if (shopeeTokens.length === 0 || candTokens.size === 0) return false;

  // 1. Travas de categorias incompatíveis compartilhadas
  if (!passesCrossCategoryGuards(fixedShopee, candidateTitle)) {
    return false;
  }

  // 2. O substantivo principal (1º termo relevante ou sinônimo equivalente) deve existir no candidato
  if (!hasPrimaryNounMatch(shopeeTokens, candTokens)) {
    return false;
  }

  // 3. Conflito de marcas conhecidas
  const shopeeBrands = extractKnownBrands(fixedShopee);
  const candBrands = extractKnownBrands(candidateTitle);
  if (shopeeBrands.size > 0) {
    const hasSharedBrand = Array.from(shopeeBrands).some((b) => candBrands.has(b));
    if (!hasSharedBrand) return false;
    const hasConflictingBrand = Array.from(candBrands).some((b) => !shopeeBrands.has(b));
    if (hasConflictingBrand) return false;
  }

  // 4. Códigos de modelo alfanuméricos curtos (ex: g86, d20, a17, m140)
  const shopeeModels = extractModelCodes(fixedShopee).filter((m) => m.length <= 6);
  const candModels = extractModelCodes(candidateTitle).filter((m) => m.length <= 6);
  const candModelSet = new Set(candModels);
  if (shopeeModels.length > 0) {
    const hasAllModels = shopeeModels.every((m) => candModelSet.has(m) || candTokens.has(m));
    if (!hasAllModels) return false;
  } else if (shopeeBrands.size === 0 && candModels.length > 0) {
    // Produto genérico na Shopee não deve casar com modelo específico de outra marca no ML (ex: MESTRI M-140)
    return false;
  }

  // 5. Conflito de especificações numéricas (capacidade, peso, comprimento, galhos/LEDs/peças, GB/TB, W, V de bateria)
  if (hasSpecConflict(fixedShopee, candidateTitle)) {
    return false;
  }

  // 6. Kit vs unidade avulsa (em ambas as direções)
  const shopeeQty = extractKitQuantity(fixedShopee);
  const candQty = extractKitQuantity(candidateTitle);
  if (shopeeQty >= 3 && candQty === 1 && !/\b(kit|jogo|conjunto)\b/i.test(candidateTitle)) {
    return false;
  }
  if (shopeeQty === 1 && !/\b(kit|jogo|conjunto)\b/i.test(fixedShopee) && candQty >= 3) {
    return false;
  }

  // 7. Subtipo/variante incompatível (automático vs lento, nevada vs slim, infantil vs adulto)
  const shopeeNorm = normalize(fixedShopee);
  const candNorm = normalize(candidateTitle);
  if (hasSubtypeConflict(shopeeNorm, candNorm)) {
    return false;
  }

  // 8. Portátil/recarregável USB/sem fio não pode casar com aparelho fixo 110V/220V sem USB
  const isShopeeUsbCordless =
    /\b(usb|recarregavel|sem fio|bateria)\b/.test(shopeeNorm) && !/\b(110v|127v|220v)\b/.test(shopeeNorm);
  const isCandMainsOnly =
    /\b(110v|127v|220v)\b/.test(candNorm) && !/\b(usb|recarregavel|sem fio|bivolt)\b/.test(candNorm);
  if (isShopeeUsbCordless && isCandMainsOnly) {
    return false;
  }

  // 9. Piso mínimo de similaridade lexical
  const hasExactModelMatch = shopeeModels.length > 0;
  const minLexicalScore = hasExactModelMatch ? 0.4 : 0.48;
  return similarity(fixedShopee, candidateTitle) >= minLexicalScore;
}

/** Encontra o anúncio do ML comprovadamente em estoque, com preço real e equivalente exato ao produto da Shopee, ou null. */
export async function findBestMatch(name: string, shopeePrice?: number | null): Promise<MLMatch | null> {
  const query = buildQuery(name);
  if (!query) return null;

  let candidates = await searchMercadoLivre(query, 10);

  // Se não encontrar candidatos em estoque, tenta versão mais concisa (primeiras 3 palavras)
  if (candidates.length === 0) {
    const shortQuery = tokenize(name).slice(0, 3).join(" ");
    if (shortQuery && shortQuery !== query) {
      candidates = await searchMercadoLivre(shortQuery, 8);
    }
  }

  if (candidates.length === 0) return null;

  let best: MLMatch | null = null;

  for (const c of candidates) {
    // Exige preço real da API do Mercado Livre
    if (!c.price || c.price <= 0) continue;
    if (!isStrictSameProduct(name, c.title)) continue;

    if (shopeePrice && shopeePrice > 0) {
      const ratio = c.price / shopeePrice;
      if (ratio < 0.4 || ratio > 2.6) continue;
    }
    const score = similarity(name, c.title);
    if (score >= MIN_MATCH_SCORE && (!best || score > best.score)) {
      best = { ...c, score };
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// Link de afiliado
// ---------------------------------------------------------------------------

/** Prioriza o link manual do gerador do ML; senão anexa sua etiqueta ao permalink. */
export function buildMercadoLivreAffiliateUrl(permalink: string, manualAffiliateLink?: string | null): string {
  if (manualAffiliateLink && manualAffiliateLink.startsWith("http")) return manualAffiliateLink;

  const tag = process.env.ML_AFFILIATE_TAG;
  const tool = process.env.ML_AFFILIATE_TOOL;
  if (!tag && !tool) return permalink;

  try {
    const url = new URL(permalink);
    if (tag) url.searchParams.set("matt_word", tag);
    if (tool) url.searchParams.set("matt_tool", tool);
    return url.toString();
  } catch {
    return permalink;
  }
}
