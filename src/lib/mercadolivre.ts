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
const STOCK_CACHE_TTL_MS = 15 * 60 * 1000;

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

export async function hydrateMercadoLivreCatalogCandidates(candidates: MLCandidate[]): Promise<MLCandidate[]> {
  return Promise.all(
    candidates.map(async (c) => {
      const detail = await mlGet(`/products/${c.id}`).catch(() => null);
      if (!detail) return c;
      return {
        ...c,
        title: detail.name || c.title,
        price: detail.buy_box_winner?.price || c.price || 0,
        permalink: detail.permalink || c.permalink,
        thumbnail: detail.pictures?.[0]?.url || c.thumbnail,
      };
    })
  );
}

/**
 * Remove brindes secundários concatenados com "+" em títulos da Shopee
 * (ex: "Celular Moto G86 5G 256GB + Fone Bluetooth + Smartwatch + Power Bank" -> "Celular Moto G86 5G 256GB")
 * para nunca confundir o produto principal com kit de capinha/acessórios.
 */
export function stripFreebieSuffixes(name: string): string {
  const parts = (name || "").split(/\s+\+\s+/);
  if (parts.length <= 1) return (name || "").trim();
  // Mantém apenas a primeira parte se ela já tiver pelo menos 3 palavras substantivas do produto principal
  const firstPart = parts[0].trim();
  if (firstPart.split(/\s+/).length >= 3) {
    return firstPart;
  }
  return (name || "").trim();
}

/**
 * Busca os produtos MAIS VENDIDOS (Best Sellers ativos) da categoria correspondente no Mercado Livre
 * usando /sites/MLB/domain_discovery/search + /highlights/MLB/category/{category_id}.
 */
export async function searchMercadoLivreCategoryHighlights(query: string, limit = 8): Promise<MLCandidate[]> {
  try {
    const cleanQ = stripFreebieSuffixes(query);
    const dd = await mlGet(`/sites/MLB/domain_discovery/search?q=${encodeURIComponent(cleanQ)}`).catch(() => []);
    if (!Array.isArray(dd) || dd.length === 0) return [];

    const categoryIds = [...new Set(dd.slice(0, 2).map((d: any) => d?.category_id).filter(Boolean))] as string[];
    if (categoryIds.length === 0) return [];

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
      prodIds.slice(0, Math.min(limit, 10)).map((id) => mlGet(`/products/${id}`).catch(() => null))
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
    return results;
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

export const MIN_MATCH_SCORE = 0.55;

const UNIT_OR_COMMON_ALPHANUM = /^(?:\d+(?:g|kg|mg|ml|l|w|v|mah|gb|tb|cm|mm|m|pcs|pecas|caps|capsulas|un|und|hz|x|fps|mp)|[12345]g|110v|127v|220v|bivolt|usb|led|tws|nfc|rgb|hd|fhd|4k|ip\d+|xxf|xf|3xf)$/i;

function extractModelCodes(text: string): string[] {
  const norm = normalize(text);
  return norm
    .split(" ")
    .filter((t) => t.length >= 2 && /[a-z]/.test(t) && /\d/.test(t) && !UNIT_OR_COMMON_ALPHANUM.test(t));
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

/**
 * Verificação determinística rigorosa para impedir que um produto da Shopee case
 * com outro modelo, acessório avulso ou kit incompatível no Mercado Livre.
 */
export function isStrictSameProduct(shopeeName: string, candidateTitle: string): boolean {
  const coreShopee = stripFreebieSuffixes(shopeeName);
  const fixedShopee = /fresa|broca|manicure|unha|lixadeira/i.test(coreShopee)
    ? coreShopee.replace(/\bprego\b/gi, "unha")
    : coreShopee;

  const shopeeTokens = tokenize(fixedShopee);
  const candTokens = new Set(tokenize(candidateTitle));
  if (shopeeTokens.length === 0 || candTokens.size === 0) return false;

  // 1. Pelo menos 1 substantivo principal dentre os 5 primeiros tokens não-numéricos precisa existir no candidato (aceita singular/plural)
  const headNouns = shopeeTokens.filter((t) => !/^\d/.test(t) && t.length >= 3 && t !== "conjunto").slice(0, 5);
  const hasHeadMatch = headNouns.some(
    (h) =>
      candTokens.has(h) ||
      candTokens.has(h + "s") ||
      (h.endsWith("s") && candTokens.has(h.slice(0, -1)))
  );
  if (headNouns.length > 0 && !hasHeadMatch) {
    return false;
  }

  // 2. Se o produto principal da Shopee especifica um código de modelo curto (ex: g86, d20, a17), o candidato DEVE conter esse código
  const shopeeModels = extractModelCodes(fixedShopee).filter((m) => m.length <= 5);
  if (shopeeModels.length > 0) {
    const hasAllModels = shopeeModels.every((m) => candTokens.has(m));
    if (!hasAllModels) return false;
  }

  // 3. Se a Shopee vende um Kit de várias peças/potes (>= 3) e o candidato é 1 unidade avulsa
  const shopeeQty = extractKitQuantity(fixedShopee);
  const candQty = extractKitQuantity(candidateTitle);
  if (shopeeQty >= 3 && candQty === 1 && !/\b(kit|jogo|conjunto)\b/i.test(candidateTitle)) {
    return false;
  }

  // 4. Se o produto da Shopee é portátil/recarregável USB/sem fio, não pode casar com aparelho fixo 110V/220V sem USB
  const shopeeNorm = normalize(fixedShopee);
  const candNorm = normalize(candidateTitle);
  const isShopeeUsbCordless = /\b(usb|recarregavel|sem fio|bateria)\b/.test(shopeeNorm) && !/\b(110v|127v|220v)\b/.test(shopeeNorm);
  const isCandMainsOnly = /\b(110v|127v|220v)\b/.test(candNorm) && !/\b(usb|recarregavel|sem fio|bivolt)\b/.test(candNorm);
  if (isShopeeUsbCordless && isCandMainsOnly) {
    return false;
  }

  // 5. Se o produto da Shopee é apenas a broca/fresa/ponteira de unha (sem motor/pedal), não pode casar com a máquina lixadeira elétrica completa
  const isShopeeNailBitOnly =
    /\b(broca|brocas|fresa|fresas|ponteira|ponteiras)\b/.test(shopeeNorm) &&
    !/\b(motor|pedal|maquina|aparelho|rpm|bivolt)\b/.test(shopeeNorm);
  const isCandNailDrillMachine = /\b(motor|pedal|maquina|aparelho|rpm|bivolt|30000|20000)\b/.test(candNorm);
  if (isShopeeNailBitOnly && isCandNailDrillMachine) {
    return false;
  }

  // 6. Bloqueia categorias completamente diferentes que compartilham palavras genéricas (ex: "Almofada Pelúcia Controle Video Game")
  const nonTechItemRe = /\b(almofada|pelucia|travesseiro|camiseta|caneca|quadro|chaveiro|adesivo|boneco|fantasia|pelicula|capinha)\b/;
  if (!nonTechItemRe.test(shopeeNorm) && nonTechItemRe.test(candNorm)) {
    return false;
  }

  // 7. Se a Shopee vende console / videogame / game stick, não pode casar com suporte, capa, cabo ou controle avulso
  const isShopeeConsole =
    /\b(console|videogame|video game|game stick|gamestick|switch|playstation|ps5|ps4|xbox)\b/.test(shopeeNorm) &&
    !/\b(suporte|capa|case|bolsa|cabo|fonte|controle|manete|joystick|organizador)\b/.test(shopeeNorm);
  const isCandAccessoryOnly =
    /\b(suporte|capa|case|bolsa|cabo|fonte|organizador|almofada|pelucia)\b/.test(candNorm) &&
    !/\b(console|game stick|gamestick)\b/.test(candNorm);
  if (isShopeeConsole && isCandAccessoryOnly) {
    return false;
  }

  return true;
}

/** Encontra o anúncio do ML comprovadamente em estoque e equivalente ao produto da Shopee, ou null. */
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
    if (!isStrictSameProduct(name, c.title)) continue;

    if (c.price && c.price > 0 && shopeePrice && shopeePrice > 0) {
      const ratio = c.price / shopeePrice;
      if (ratio < 0.35 || ratio > 3.0) continue;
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
