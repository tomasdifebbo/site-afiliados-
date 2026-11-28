export type SearchProductGroup = "main" | "accessory";

export interface SearchClassification {
  group: SearchProductGroup;
  relevanceScore: number;
  isCrossPlatformMismatch: boolean;
}

const ACCESSORY_RE =
  /\b(pel[ií]cula|capa|capinha|case|bag|bolsa|mochila|thumb\s*grip|grip|adesivo|skin|suporte|dock|base|carregador|cabo|fonte|adaptador|volante|borracha|protetor|tecla|bot[aã]o|al[cç]a|strap|stylus|caneta|limpeza|kit\s+acess[oó]rios|acess[oó]rio|joy[-\s]?con\s+grip|controle\s+compat[ií]vel|carca[cç]a|tampa|vidro\s+temperado)\b/i;

const MAIN_DEVICE_RE =
  /\b(console|aparelho|oled|lite|v2|switch\s+2|playstation\s*5|ps5|ps4|xbox\s+series|steam\s+deck|rog\s+ally|smartphone|celular|notebook|tablet|smartwatch|televis[aã]o|smart\s*tv|monitor|air\s*fryer|geladeira|aspirador)\b/i;

const ACCESSORY_INTENT_QUERY_RE =
  /\b(pel[ií]cula|capa|capinha|case|bolsa|grip|adesivo|skin|suporte|carregador|cabo|fonte|adaptador|volante|controle|acess[oó]rio)\b/i;

function normalize(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Classifica e pontua resultados de busca para priorizar aparelhos/produtos principais
 * sobre acessórios de baixo ticket e evitar incompatibilidades entre plataformas.
 */
export function classifySearchProduct(
  name: string,
  query: string = "",
  price: number = 0,
  sales: number = 0
): SearchClassification {
  const normName = normalize(name);
  const normQuery = normalize(query);
  const queryWords = normQuery.split(/\s+/).filter((w) => w.length >= 2);
  const userWantsAccessory = ACCESSORY_INTENT_QUERY_RE.test(normQuery);

  let isCrossPlatformMismatch = false;
  if (/\b(nintendo|switch)\b/.test(normQuery)) {
    const hasNintendo = /\b(nintendo|switch|joy[-\s]?con)\b/.test(normName);
    const hasOtherConsole = /\b(steam\s*deck|rog\s*ally|playstation|ps5|ps4|xbox)\b/.test(normName);
    if (!hasNintendo && hasOtherConsole) {
      isCrossPlatformMismatch = true;
    }
  } else if (/\b(ps5|ps4|playstation)\b/.test(normQuery)) {
    const hasPs = /\b(ps5|ps4|playstation|dualsense|dualshock)\b/.test(normName);
    const hasOtherConsole = /\b(nintendo|switch|xbox|steam\s*deck)\b/.test(normName);
    if (!hasPs && hasOtherConsole) {
      isCrossPlatformMismatch = true;
    }
  } else if (/\bxbox\b/.test(normQuery)) {
    const hasXbox = /\bxbox\b/.test(normName);
    const hasOtherConsole = /\b(nintendo|switch|ps5|ps4|playstation|steam\s*deck)\b/.test(normName);
    if (!hasXbox && hasOtherConsole) {
      isCrossPlatformMismatch = true;
    }
  }

  const looksLikeAccessory = ACCESSORY_RE.test(normName);
  const looksLikeMainDevice = MAIN_DEVICE_RE.test(normName);

  // Se menciona acessório (ex: "película para console nintendo switch"), é acessório mesmo contendo "console"
  const group: SearchProductGroup = looksLikeAccessory ? "accessory" : "main";

  let score = 0;

  // Match exato das palavras da query no título
  let matchedWords = 0;
  for (const w of queryWords) {
    if (normName.includes(w)) matchedWords++;
  }
  score += matchedWords * 15;
  if (normQuery && normName.includes(normQuery)) {
    score += 25;
  }

  // Se o usuário buscou o aparelho/console e não um acessório:
  if (!userWantsAccessory) {
    if (group === "main" && looksLikeMainDevice) {
      score += 60;
    } else if (group === "main") {
      score += 25;
    } else {
      score -= 45;
    }

    // Penaliza ticket muito baixo quando a busca sugere aparelho principal (ex: R$ 15 em busca de "console")
    if (/\b(console|videogame|celular|smartphone|notebook|tablet|tv)\b/.test(normQuery)) {
      if (price > 0 && price < 120) score -= 35;
      else if (price >= 500) score += 30;
    }
  } else if (looksLikeAccessory) {
    score += 30;
  }

  if (isCrossPlatformMismatch) {
    score -= 120;
  }

  // Pequeno desempate por vendas (logarítmico para não deixar capinha de 50k vendas vencer console)
  if (sales > 0) {
    score += Math.min(12, Math.log10(sales + 1) * 3);
  }

  return { group, relevanceScore: score, isCrossPlatformMismatch };
}
