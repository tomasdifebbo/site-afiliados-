export type SearchProductGroup = "main" | "accessory";

export interface SearchClassification {
  group: SearchProductGroup;
  relevanceScore: number;
  isCrossPlatformMismatch: boolean;
}

const ACCESSORY_RE =
  /\b(pel[ií]cula|capa|capinha|case|bag|bolsa|mochila|thumb\s*grip|grip|adesivo|skin|suporte|dock|base|carregador|cabo|fonte|adaptador|volante|borracha|protetor|tecla|bot[aã]o|al[cç]a|strap|stylus|caneta|limpeza|kit\s+acess[oó]rios|acess[oó]rio|joy[-\s]?con\s+grip|controle|controlador|controller|gamepad|joystick|carca[cç]a|tampa|vidro\s+temperado|organizador|stand|porta\s+jogos|porta\s+cartucho|cart[oõ]es\s+de\s+jogo|fitness\s+ring|ring\s+fit|m[aã]o\s+rob[oô]|placa|quadro|decorativ[oa])\b/i;

const MAIN_DEVICE_RE =
  /\b(console|aparelho|oled|lite|v2|switch\s+2|playstation\s*5|ps5|ps4|xbox\s+series|steam\s+deck|rog\s+ally|smartphone|celular|notebook|tablet|smartwatch|televis[aã]o|smart\s*tv|monitor|air\s*fryer|geladeira|aspirador)\b/i;

const ACCESSORY_INTENT_QUERY_RE =
  /\b(pel[ií]cula|capa|capinha|case|bolsa|grip|adesivo|skin|suporte|carregador|cabo|fonte|adaptador|volante|controle|acess[oó]rio|organizador)\b/i;

const KEEP_UPPER_WORDS = new Set([
  "OLED",
  "LCD",
  "PS5",
  "PS4",
  "PS3",
  "PSP",
  "USB",
  "LED",
  "RGB",
  "HD",
  "FULL",
  "4K",
  "8K",
  "GB",
  "TB",
  "MB",
  "NFC",
  "WI-FI",
  "WIFI",
  "V2",
  "V1",
  "3DS",
  "2DS",
  "N64",
  "XL",
  "TV",
  "PC",
  "IOS",
  "ML",
  "PRO",
  "MAX",
]);

function normalize(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Limpa caixa alta excessiva e ruídos promocionais de títulos vindos de marketplaces,
 * preservando siglas técnicas relevantes.
 */
export function formatCleanProductTitle(rawTitle: string): string {
  let title = (rawTitle || "")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, " ")
    .replace(/\[[^\]]*(envio|pronta entrega|promo|oferta|original|frete)[^\]]*\]/gi, " ")
    .replace(/[!*|_]{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!title) return "";

  const letters = title.replace(/[^a-zA-ZÀ-ÿ]/g, "");
  const upperLetters = letters.replace(/[^A-ZÀ-Ý]/g, "");
  const isMostlyUpper = letters.length >= 8 && upperLetters.length / letters.length > 0.6;

  if (isMostlyUpper) {
    title = title
      .split(" ")
      .map((word) => {
        const clean = word.replace(/[^a-zA-Z0-9-]/g, "").toUpperCase();
        if (KEEP_UPPER_WORDS.has(clean) || /^\d+(GB|TB|MB|HZ|W|V)$/i.test(clean)) {
          return word.toUpperCase();
        }
        if (word.length <= 2 && /^(de|da|do|das|dos|e|em|com|para|na|no|a|o)$/i.test(word)) {
          return word.toLowerCase();
        }
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(" ");
  }

  return title;
}

/**
 * Classifica e pontua resultados de busca para priorizar aparelhos/produtos principais,
 * dar peso ao termo no início do título, penalizar multi-plataforma/baixa avaliação e
 * reduzir acessórios de baixo ticket.
 */
export function classifySearchProduct(
  name: string,
  query: string = "",
  price: number = 0,
  sales: number = 0,
  ratingStar: number = 0
): SearchClassification {
  const normName = normalize(name);
  const normQuery = normalize(query);
  const queryWords = normQuery.split(/\s+/).filter((w) => w.length >= 2);
  const userWantsAccessory = ACCESSORY_INTENT_QUERY_RE.test(normQuery);

  let isCrossPlatformMismatch = false;
  let isMultiPlatformSpam = false;

  if (/\b(nintendo|switch)\b/.test(normQuery)) {
    const hasNintendo = /\b(nintendo|switch|joy[-\s]?con)\b/.test(normName);
    const hasOtherConsole = /\b(steam\s*deck|rog\s*ally|playstation|ps5|ps4|xbox)\b/.test(normName);
    if (!hasNintendo && hasOtherConsole) {
      isCrossPlatformMismatch = true;
    } else if (hasNintendo && hasOtherConsole) {
      isMultiPlatformSpam = true;
    }
  } else if (/\b(ps5|ps4|playstation)\b/.test(normQuery)) {
    const hasPs = /\b(ps5|ps4|playstation|dualsense|dualshock)\b/.test(normName);
    const hasOtherConsole = /\b(nintendo|switch|xbox|steam\s*deck)\b/.test(normName);
    if (!hasPs && hasOtherConsole) {
      isCrossPlatformMismatch = true;
    } else if (hasPs && hasOtherConsole) {
      isMultiPlatformSpam = true;
    }
  } else if (/\bxbox\b/.test(normQuery)) {
    const hasXbox = /\bxbox\b/.test(normName);
    const hasOtherConsole = /\b(nintendo|switch|ps5|ps4|playstation|steam\s*deck)\b/.test(normName);
    if (!hasXbox && hasOtherConsole) {
      isCrossPlatformMismatch = true;
    } else if (hasXbox && hasOtherConsole) {
      isMultiPlatformSpam = true;
    }
  }

  const looksLikeAccessory = ACCESSORY_RE.test(normName);
  const looksLikeMainDevice = MAIN_DEVICE_RE.test(normName);

  const group: SearchProductGroup = looksLikeAccessory ? "accessory" : "main";

  let score = 0;

  // Match exato das palavras da query + peso extra se aparecer no início do título (primeiros 40 chars)
  const headText = normName.slice(0, 42);
  let matchedWords = 0;
  let headMatches = 0;
  for (const w of queryWords) {
    if (normName.includes(w)) matchedWords++;
    if (headText.includes(w)) headMatches++;
  }
  score += matchedWords * 15;
  score += headMatches * 14;

  if (normQuery && normName.startsWith(normQuery)) {
    score += 35;
  } else if (normQuery && normName.includes(normQuery)) {
    score += 20;
  }

  // Se o usuário buscou o aparelho/console e não um acessório:
  if (!userWantsAccessory) {
    if (group === "main" && looksLikeMainDevice) {
      score += 65;
    } else if (group === "main") {
      score += 20;
    } else {
      score -= 55;
    }

    if (/\b(console|videogame|celular|smartphone|notebook|tablet|tv)\b/.test(normQuery)) {
      if (price > 0 && price < 120) score -= 40;
      else if (price >= 500) score += 30;
    }
  } else if (looksLikeAccessory) {
    score += 30;
  }

  if (isMultiPlatformSpam && !userWantsAccessory) {
    score -= 55;
  }
  if (isCrossPlatformMismatch) {
    score -= 120;
  }

  // Sinal de qualidade pela avaliação
  if (ratingStar > 0) {
    if (ratingStar < 3.5) score -= 65;
    else if (ratingStar < 4.2) score -= 35;
    else if (ratingStar >= 4.7) score += 10;
  }

  // Desempate suave por vendas
  if (sales > 0) {
    score += Math.min(12, Math.log10(sales + 1) * 3);
  }

  return { group, relevanceScore: score, isCrossPlatformMismatch };
}

/**
 * Gera uma assinatura simplificada para detectar anúncios repetidos/muito parecidos.
 */
function buildTitleSignature(name: string): string {
  const stopWords = new Set([
    "de",
    "da",
    "do",
    "das",
    "dos",
    "e",
    "em",
    "com",
    "para",
    "na",
    "no",
    "novo",
    "nova",
    "original",
    "lacrado",
    "branco",
    "preto",
    "vermelho",
    "azul",
    "cinza",
    "roxo",
    "neon",
    "edicao",
    "nacional",
  ]);
  const tokens = normalize(name)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  return tokens.slice(0, 5).join(" ");
}

/**
 * Reduz duplicatas visuais próximas mantendo no máximo 1-2 variações próximas no topo
 * e empurrando cópias quase idênticas para o final.
 */
export function deduplicateSearchResults<T extends { name: string }>(items: T[]): T[] {
  const seenCount = new Map<string, number>();
  const primary: T[] = [];
  const secondary: T[] = [];

  for (const item of items) {
    const sig = buildTitleSignature(item.name);
    if (!sig) {
      primary.push(item);
      continue;
    }
    const count = seenCount.get(sig) || 0;
    seenCount.set(sig, count + 1);
    if (count === 0) {
      primary.push(item);
    } else {
      secondary.push(item);
    }
  }

  return [...primary, ...secondary];
}
