export interface CategoryRule {
  include: RegExp;
  exclude?: RegExp;
}

const STOPWORDS_FOR_SPAM = new Set([
  "para",
  "com",
  "sem",
  "dos",
  "das",
  "que",
  "por",
  "uma",
  "uns",
  "umas",
  "kit",
  "led",
  "leds",
  "usb",
  "pro",
  "max",
]);

const CATEGORY_RULES: Record<string, CategoryRule> = {
  natal: {
    include:
      /\b(natal|natalin[oa]|pisca\s*pisca|pisca|arvore|pinheiro|guirlanda|enfeite|papai\s*noel|presepio|luz\s*de\s*fada|cortina\s*led|strobo|estrela|bola\s*natalina|laco\s*natalino|festao|rena|boneco\s*de\s*neve|meia\s*natalina|toalha\s*natal)\b/,
    exclude: /\b(calcinha|cueca|sutia|furadeira|parafusadeira|suplemento|whey|creatina)\b/,
  },
  cozinha: {
    include:
      /\b(cozinha|panela|frigideira|air\s*fryer|airfryer|ralador|balanca|pote|potes|hermetico|faca|facas|tabua|espatula|colher|garfo|talher|escorredor|fruteira|cafeteira|coador|filtro\s*cafe|porta\s*filtro|copo|caneca|porta\s*copos|garrafa|termica|liquidificador|mixer|processador|triturador|forma|assadeira|chaleira|tempero|porta\s*tempero|abridor\s*de\s*lata|descascador|espremedor|cozedor|marmita|lancheira|tigela|bowl|peneira|medidor|rolo\s*de\s*massa|pegador|concha|escumadeira|torradeira|sanduicheira|grill|fogao|forno|microondas|micro\s*ondas|lixeira\s*cozinha|dispenser\s*detergente|pano\s*de\s*prato|tapete\s*cozinha|utensilio|galheteiro|azeiteiro|descanso\s*panela|fatiador|picador|amassador|mandolin)\b/,
    exclude:
      /\b(chaveiro(s)?|meia(s)?|calcinha(s)?|cueca(s)?|sutia|corinthians|flamengo|palmeiras|sao\s*paulo\s*fc|vasco|gremio|time\s*do\s*coracao|vestido|calca|tenis|maquiagem|batom|perfume|body\s*bebe|macacao\s*bebe|brinquedo(s)?|furadeira|parafusadeira)\b/,
  },
  infantil: {
    include:
      /\b(brinquedo(s)?|boneca(s)?|boneco(s)?|carrinho(s)?|blocos|montar|lego|educativ[oa](s)?|pelucia|quebra\s*cabeca|massinha|massa\s*de\s*modelar|slime|pista|dinossauro|controle\s*remoto|patinete|bicicleta\s*infantil|jogo(s)?|tabuleiro|cozinha\s*infantil|kit\s*medico|ferramenta\s*infantil|desenho|colorir|lousa\s*magica|mochila\s*escolar|estojo\s*escolar|pop\s*it|fidget|bolha\s*de\s*sabao|piscina\s*de\s*bolinhas|barraca\s*infantil|toca\s*infantil|nerf|lancador|aviao|avioes|trem|robo|super\s*heroi|hot\s*wheels|barbie|piano\s*infantil|tapete\s*atividades|chocalho|mordedor|infantil)\b/,
    exclude:
      /\b(body|macacao|mosqueteiro|trocador|amamentacao|fralda(s)?|ninho\s*redutor|calcinha(s)?|cueca(s)?|meia(s)?|roupa(s)?\s*de\s*bebe|roupa(s)?\s*de\s*verao|enxoval|submetralhador|banheira\s*bebe|berco|manta\s*bebe|cueiro|chupeta|mamadeira|lenco\s*umedecido|pomada|sapateira(s)?|cesto\s*de\s*roupa|cesto\s*dobravel|cesto\s*organizador|arranhador|para\s*gato(s)?|para\s*caes|para\s*cachorro(s)?|para\s*pet(s)?|gatos|cachorro(s)?|pet\s*shop)\b/,
  },
  fitness: {
    include:
      /\b(academia|fitness|treino|musculacao|halter(es)?|anilha(s)?|elastico|extensor|corda\s*pular|corda\s*de\s*pular|colchonete|tapete\s*yoga|yoga|pilates|abdominal|abdominais|bicicleta\s*ergometrica|ergometrica|spinning|esteira|legging|bermuda\s*esportiva|short\s*fitness|short\s*academia|top\s*fitness|tenis|corrida|esportiv[oa]|garrafa\s*termica|garrafa\s*agua|coqueteleira|creatina|whey|suplemento|proteina|balanca\s*bioimpedancia|massageador|pistola\s*massageadora|luva\s*academia|strap|joelheira|tornozeleira|caneleira|kettlebell|barra\s*fixa|roda\s*abdominal|hand\s*grip|faixa\s*elastica|mini\s*band|saude)\b/,
    exclude:
      /\b(calcinha(s)?|tanga(s)?|lingerie|fio\s*dental|chaveiro(s)?|brinquedo(s)?|panela|frigideira|maquiagem|batom|fralda(s)?|body\s*bebe|macacao\s*bebe)\b/,
  },
  tecnologia: {
    include:
      /\b(celular|smartphone|iphone|samsung|xiaomi|motorola|redmi|poco|carregador|cabo|usb|tipo\s*c|lightning|power\s*bank|bateria\s*portatil|inducao|fone|bluetooth|headset|caixa\s*de\s*som|speaker|mouse|teclado|ssd|pendrive|cartao\s*de\s*memoria|micro\s*sd|suporte\s*celular|suporte\s*telefone|lupa\s*3d|amplificador|rastreador|airtag|smart\s*tag|gps|smartwatch|smart\s*watch|tablet|notebook|laptop|camera|webcam|drone|alexa|echo|tv\s*box|fire\s*stick|projetor|microfone|hub\s*usb|adaptador|roteador|repetidor\s*wifi|ring\s*light|tripe|capa|capinha|pelicula|eletronic[oa]|gadget|gamer|console|controle|gamepad|led\s*rgb|monitor|relogio\s*inteligente)\b/,
    exclude:
      /\b(roupa(s)?|vestido|calcinha(s)?|cueca(s)?|meia(s)?|panela|frigideira|maquiagem|batom|fralda(s)?|body\s*bebe|macacao\s*bebe)\b/,
  },
  fone_smart: {
    include:
      /\b(fone|bluetooth|headset|headphone|earbud(s)?|airpod(s)?|smartwatch|smart\s*watch|relogio\s*inteligente|pulseira\s*inteligente|mi\s*band|smart\s*band|tws|intra\s*auricular|auricular|ouvido|caixa\s*de\s*som|jbl|qcy|haylou|amazfit|t800|t900)\b/,
    exclude:
      /\b(roupa(s)?|vestido|calcinha(s)?|cueca(s)?|meia(s)?|panela|maquiagem|fralda(s)?|furadeira|brinquedo(s)?)\b/,
  },
  casa: {
    include:
      /\b(organizador|organizacao|cesto|prateleira|cabide|caixa\s*organizadora|luminaria|abajur|lampada|led|tapete|cortina|espelho|vaso|quadro|decoracao|decorativ[oa]|limpeza|mop|esfregao|vassoura|rodo|aspirador|varal|dispenser|dispensador|porta|suporte|gancho|guarda\s*roupa|sapateira|armario|estante|nicho|nichos|lixeira|banheiro|quarto|sala|casa|lavanderia|cama|lencol|travesseiro|almofada|capa\s*sofa|toalha|umidificador|difusor|aromatizador|ventilador|climatizador|ferro\s*de\s*passar|vaporizador|maquina\s*de\s*lavar|escova\s*eletrica|vedador|papel\s*de\s*parede|relogio\s*de\s*parede)\b/,
    exclude:
      /\b(calcinha(s)?|cueca(s)?|tanga(s)?|lingerie|chaveiro\s*personalizado|corinthians|flamengo|palmeiras|time\s*do\s*coracao|suplemento|whey|creatina|body\s*bebe|macacao\s*bebe)\b/,
  },
  iluminacao: {
    include:
      /\b(luminaria(s)?|abajur(es)?|fita\s*led|lampada(s)?|sensor\s*(de\s*)?movimento|sensor\s*(de\s*)?presenca|arandela|pendente|lustre|refletor|lanterna|luz\s*noturna|luz\s*(de\s*)?fada|cordao\s*(de\s*)?led|cortina\s*led|ring\s*light|spot\s*led|plafon|projetor\s*galaxia|projetor\s*estrelas|iluminacao|led)\b/,
    exclude:
      /\b(calcinha(s)?|cueca(s)?|vestido|tenis|maquiagem|batom|panela|frigideira|suplemento|whey|creatina|furadeira|parafusadeira|tapete|lencol|travesseiro|body\s*bebe|macacao\s*bebe)\b/,
  },
  pets: {
    include:
      /\b(pet(s)?|cachorro(s)?|cao|caes|gato(s)?|felino|arranhador|coleira|peitoral|guia\s*(para\s*)?(cachorro|cao|gato|pet)|bebedouro\s*(pet|gato|cachorro|fonte)|fonte\s*(para\s*)?gato|comedouro|racao|petisco|tapete\s*higienico|cama\s*(pet|cachorro|gato)|caminha\s*(pet|cachorro|gato)|caixa\s*(de\s*)?areia|areia\s*(para\s*)?gato|bolinha\s*(pet|gato|cachorro)|brinquedo\s*(pet|gato|cachorro)|escova\s*(pet|tira\s*pelos|gato|cachorro)|tosa|shampoo\s*pet)\b/,
    exclude:
      /\b(calcinha(s)?|cueca(s)?|vestido|maquiagem|batom|furadeira|parafusadeira|panela|frigideira|suplemento|whey|creatina|body\s*bebe|macacao\s*bebe)\b/,
  },
  beleza: {
    include:
      /\b(maquiagem|make|batom|gloss|base|corretivo|rimel|mascara\s*cilios|cilios|blush|iluminador|paleta|sombra|pincel|pinceis|esponja\s*maquiagem|skincare|serum|creme|hidratante|protetor\s*solar|sabonete\s*facial|agua\s*micelar|esfoliante|tonico|colageno|acido\s*hialuronico|vitamina\s*c|perfume|colonia|body\s*splash|shampoo|condicionador|mascara\s*capilar|oleo\s*capilar|chapinha|prancha|secador|escova\s*secadora|escova\s*alisadora|modelador|babyliss|unha|unhas|manicure|esmalte|gel\s*uv|cabine\s*led|broca\s*unha|fresa|depilador|aparador|barbeador|maquina\s*cortar\s*cabelo|espelho\s*maquiagem|necessaire|beleza|estetica|massagem\s*facial|gua\s*sha|limpeza\s*de\s*pele)\b/,
    exclude:
      /\b(furadeira|parafusadeira|panela|frigideira|chaveiro(s)?|calcinha(s)?|cueca(s)?|tanga|tenis|bermuda|body\s*bebe|macacao\s*bebe|brinquedo(s)?)\b/,
  },
  moda: {
    include:
      /\b(tenis|sapato|sandalia|chinelo|bota|rasteirinha|salto|calcado|bolsa|mochila|carteira|pochete|mala|vestido|blusa|camiseta|camisa|calca|jeans|shorts|short|bermuda|saia|jaqueta|casaco|moletom|blazer|conjunto\s*feminin|conjunto\s*masculin|macacao\s*feminin|cropped|body\s*feminin|oculos|relogio|cinto|bone|chapeu|colar|brinco|pulseira|anel|semijoia|bijuteria|moda|roupa|pijama|meia|lingerie|biquini|maio)\b/,
    exclude:
      /\b(panela|frigideira|air\s*fryer|furadeira|parafusadeira|ralador|balanca\s*cozinha|mosqueteiro|trocador\s*fralda)\b/,
  },
  ferramentas: {
    include:
      /\b(ferramenta(s)?|furadeira|parafusadeira|esmerilhadeira|lixadeira|serra|tico\s*tico|martelete|tupia|plaina|politriz|kit\s*(de\s*)?ferramenta(s)?|maleta\s*(de\s*)?ferramenta(s)?|jogo\s*(de\s*)?(ferramenta(s)?|chave(s)?)|chave\s*(catraca|de\s*fenda|inglesa|combinada|allen|boca|estrela|de\s*impacto)|soquete(s)?|catraca|alicate(s)?|martelo|trena|nivel|laser|broca(s)?|disco\s*de\s*corte|rebolo|haste\s*adaptador|maleta|multimetro|ferro\s*de\s*solda|solda|inversora|compressor|calibrador|macaco\s*hidraulico|bomba\s*ar|lavadora\s*alta\s*pressao|aspirador\s*automotivo|automotiv[oa]|veicular|suporte\s*veicular|carregador\s*veicular|camera\s*re|polimento|pistola\s*de\s*pintura|pistola\s*cola|grampeador|estilete|paquimetro|torquimetro|parafuso|bucha|soprador|rocadeira|motosserra)\b/,
    exclude:
      /\b(roupa(s)?|vestido|maquiagem|batom|skincare|manicure|pedicure|cuticula(s)?|unha(s)?|sobrancelha|cabelo(s)?|pente(s)?|penteado(s)?|tranca(s)?|bico\s*de\s*pato|cabeleireir[oa]|salao\s*de\s*beleza|barbeiro|calos|pele\s*morta|pe\s*rasp|lixa\s*de\s*pe|cravo(s)?|nariz|nasal|facial|espinha(s)?|costura|croche|trico|confeitaria|bolo|biscoito|biscuit|argila|micanga(s)?|calcinha(s)?|cueca(s)?|tanga|brinquedo(s)?|infantil|crianca(s)?|pet(s)?|gato(s)?|cachorro(s)?|cozinha|panela|frigideira|body\s*bebe|macacao\s*bebe)\b/,
  },
  techzone: {
    include:
      /\b(bomba\s*(de\s*)?ar|inflador|ventilador\s*(de\s*)?pescoco|fechadura\s*digital|biometrica|torneira\s*articulada|giratoria|lanterna\s*led|solar|tatica|projetor|aspirador\s*portatil|luminaria\s*(led|sensor)|painel\s*led|churrasqueira\s*portatil|camping|barraca|calibrador|power\s*bank|gadget|inteligente|portatil|recarregavel|automatic[oa]|multifuncional|canivete|soprador|escova\s*eletrica|roteador\s*mesh|aquecedor|banheira\s*dobravel|toalha\s*gelada|colete\s*refrigerado|chuveiro\s*portatil|estilingue|capacete|drone|camera|smart)\b/,
    exclude:
      /\b(calcinha(s)?|cueca(s)?|tanga|lingerie|vestido|batom|maquiagem|fralda(s)?|body\s*bebe|macacao\s*bebe)\b/,
  },
};

CATEGORY_RULES.organizacao = CATEGORY_RULES.casa;

export function normalizeCategoryText(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detecta títulos com tradução automática quebrada ou keyword-stuffing extremo
 * (ex.: "Bebê bebê bebê macacão...", "Roupas de bebê Roupas de bebê Roupas de bebê...").
 */
export function isSpammyTranslatedTitle(title: string): boolean {
  const norm = normalizeCategoryText(title);
  if (!norm) return true;

  const words = norm.split(" ").filter((w) => w.length >= 3);
  if (words.length === 0) return false;

  let consecutive = 1;
  const counts = new Map<string, number>();

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (i > 0 && words[i - 1] === w) {
      consecutive += 1;
      if (consecutive >= 3) return true;
    } else {
      consecutive = 1;
    }

    if (!STOPWORDS_FOR_SPAM.has(w)) {
      const nextCount = (counts.get(w) ?? 0) + 1;
      counts.set(w, nextCount);
      if (nextCount >= 4) return true;
    }
  }

  return false;
}

/**
 * Valida se o título de um produto pertence de fato à categoria solicitada,
 * rejeitando spam de tradução e falsos positivos conhecidos da busca Shopee.
 */
export function isProductRelevantToCategory(categoryId: string, productName: string): boolean {
  if (isSpammyTranslatedTitle(productName)) {
    return false;
  }

  const key = (categoryId || "").trim().toLowerCase();
  if (!key || key === "top_geral" || key === "todos") {
    return true;
  }

  const rule = CATEGORY_RULES[key];
  if (!rule) {
    return true;
  }

  const norm = normalizeCategoryText(productName);

  if (key === "fitness" && /\bsutia\b/.test(norm) && !/\b(top|esportiv[oa]|fitness)\b/.test(norm)) {
    return false;
  }

  if (rule.exclude && rule.exclude.test(norm)) {
    return false;
  }

  return rule.include.test(norm);
}

export interface ProductLike {
  productName?: string | null;
  name?: string | null;
  itemId?: string | number | null;
  id?: string | null;
}

function getTitleSignature(item: ProductLike): string {
  const raw = item.productName ?? item.name ?? "";
  return normalizeCategoryText(raw).slice(0, 55).trim();
}

/**
 * Remove duplicatas pelo itemId (quando informado) e pela assinatura normalizada do título,
 * preservando a ordem original sem mutar o array de entrada.
 */
export function deduplicateProductsByTitle<T extends ProductLike>(items: readonly T[]): T[] {
  const seenItemIds = new Set<string>();
  const seenSignatures = new Set<string>();
  const unique: T[] = [];

  for (const item of items) {
    const itemIdKey = item.itemId !== undefined && item.itemId !== null && String(item.itemId).trim() !== ""
      ? String(item.itemId).trim()
      : null;
    const titleSig = getTitleSignature(item);

    if (itemIdKey && seenItemIds.has(itemIdKey)) continue;
    if (titleSig && seenSignatures.has(titleSig)) continue;

    if (itemIdKey) seenItemIds.add(itemIdKey);
    if (titleSig) seenSignatures.add(titleSig);
    unique.push(item);
  }

  return unique;
}

/**
 * Aplica deduplicação e filtro de relevância/anti-spam para uma categoria do Gerador de Vídeo.
 */
export function filterProductsForCategory<T extends ProductLike>(
  categoryId: string | undefined,
  items: readonly T[]
): T[] {
  const deduped = deduplicateProductsByTitle(items);
  return deduped.filter((item) => {
    const title = item.productName ?? item.name ?? "";
    return isProductRelevantToCategory(categoryId || "", title);
  });
}

const QUERY_CATEGORY_DETECTORS: ReadonlyArray<{ category: string; pattern: RegExp }> = [
  {
    category: "techzone",
    pattern: /\b(techzone|tech\s*zone|invencoes|invencao|gadgets\s*inteligentes)\b/,
  },
  {
    category: "ferramentas",
    pattern:
      /\b(ferramenta(s)?|furadeira|parafusadeira|esmerilhadeira|serra|lixadeira|martelete|chave\s*(catraca|de\s*fenda|inglesa|combinada)|alicate|maleta\s*ferramenta|multimetro|solda|inversora|automotiv[oa])\b/,
  },
  {
    category: "cozinha",
    pattern:
      /\b(cozinha|panela|frigideira|air\s*fryer|airfryer|liquidificador|ralador|cafeteira|utensilio(s)?\s*cozinha|pote(s)?\s*hermetico)\b/,
  },
  {
    category: "infantil",
    pattern: /\b(brinquedo(s)?|boneca|carrinho\s*controle|lego|infantil|crianca(s)?|blocos\s*de\s*montar)\b/,
  },
  {
    category: "fitness",
    pattern: /\b(academia|fitness|treino|musculacao|halter|whey|creatina|colchonete|pilates|yoga|suplemento)\b/,
  },
  {
    category: "pets",
    pattern: /\b(pet(s)?|cachorro(s)?|gato(s)?|arranhador|coleira|comedouro|bebedouro\s*pet|racao)\b/,
  },
  {
    category: "natal",
    pattern: /\b(natal|natalin[oa]|pisca\s*pisca|arvore\s*de\s*natal|guirlanda|papai\s*noel)\b/,
  },
  {
    category: "iluminacao",
    pattern: /\b(iluminacao|luminaria(s)?|abajur(es)?|fita\s*led|lampada(s)?|arandela|pendente|luz\s*led)\b/,
  },
  {
    category: "tecnologia",
    pattern: /\b(gamer|acessorios\s*gamer|celular|smartphone|gadget(s)?|carregador|power\s*bank|tecnologia|eletronic[oa](s)?)\b/,
  },
  {
    category: "fone_smart",
    pattern: /\b(fone\s*bluetooth|smartwatch|smart\s*watch|headset|earbuds|airpods|relogio\s*inteligente)\b/,
  },
  {
    category: "beleza",
    pattern: /\b(maquiagem|skincare|perfume|beleza|cabelo|chapinha|secador|unha(s)?|manicure|batom)\b/,
  },
  {
    category: "moda",
    pattern: /\b(tenis|vestido|bolsa(s)?|mochila(s)?|calcado(s)?|moda|roupa(s)?|jaqueta|moletom)\b/,
  },
  {
    category: "casa",
    pattern: /\b(organizador(es)?|organizacao|decoracao|limpeza|casa|mop|aspirador)\b/,
  },
];

const QUERY_MATCH_STOPWORDS = new Set([
  "kit",
  "kits",
  "para",
  "com",
  "sem",
  "dos",
  "das",
  "que",
  "por",
  "uma",
  "uns",
  "umas",
  "jogo",
  "melhor",
  "melhores",
  "barato",
  "oferta",
  "shopee",
  "achadinhos",
]);

/**
 * Infere automaticamente a categoria do catálogo a partir de um termo livre digitado pelo usuário.
 */
export function inferCategoryFromQuery(query: string): string | undefined {
  const norm = normalizeCategoryText(query);
  if (!norm) return undefined;

  for (const detector of QUERY_CATEGORY_DETECTORS) {
    if (detector.pattern.test(norm)) {
      return detector.category;
    }
  }

  return undefined;
}

const BROAD_NICHE_EXPANSIONS: Record<string, { trigger: RegExp; queries: string[] }> = {
  ferramentas: {
    trigger: /\b(ferramenta(s)?|furadeira|parafusadeira|esmerilhadeira|maleta|chave|automotiv[oa])\b/,
    queries: ["furadeira parafusadeira", "esmerilhadeira", "maleta kit ferramentas", "jogo de chaves catraca"],
  },
  iluminacao: {
    trigger: /\b(iluminacao|luminaria(s)?|abajur|fita\s*led|luz\s*led)\b/,
    queries: ["luminaria led", "luminaria sensor", "abajur led", "fita led"],
  },
  cozinha: {
    trigger: /\b(cozinha|utensilio(s)?|utilidade(s)?)\b/,
    queries: ["utensilios cozinha", "pote hermetico", "mini processador", "garrafa termica"],
  },
  casa: {
    trigger: /\b(casa|limpeza|organizacao|organizador(es)?|decoracao)\b/,
    queries: ["organizador casa", "mop spray", "aspirador portatil", "cesto organizador"],
  },
  beleza: {
    trigger: /\b(beleza|skincare|maquiagem|cuidado(s)?)\b/,
    queries: ["escova secadora", "skincare", "maquiagem", "chapinha secador"],
  },
  tecnologia: {
    trigger: /\b(eletronic[oa](s)?|tecnologia|gadget(s)?)\b/,
    queries: ["fone bluetooth", "carregador turbo", "power bank", "smartwatch"],
  },
  fone_smart: {
    trigger: /\b(fone\s*bluetooth|smartwatch|audio|relogio\s*inteligente)\b/,
    queries: ["fone bluetooth", "smartwatch", "caixa de som bluetooth", "earbuds tws"],
  },
  fitness: {
    trigger: /\b(academia|fitness|treino|saude)\b/,
    queries: ["academia treino", "garrafa termica", "elastico treino", "colchonete yoga"],
  },
  moda: {
    trigger: /\b(moda|acessorio(s)?|calcado(s)?|mochila\s+bolsa|bolsa\s+mochila)\b/,
    queries: ["mochila notebook", "bolsa feminina", "tenis casual", "carteira masculina"],
  },
  pets: {
    trigger: /\b(pet(s)?|cachorro(s)?|gato(s)?)\b/,
    queries: ["acessorios pet", "bebedouro pet", "arranhador gato", "brinquedo cachorro"],
  },
  techzone: {
    trigger: /\b(techzone|tech\s*zone|invencoes|invencao|gadgets\s*inteligentes)\b/,
    queries: [
      "mini bomba de ar portatil",
      "ventilador pescoco portatil",
      "fechadura digital biometrica",
      "lanterna led camping solar",
    ],
  },
};

const SUPPLEMENT_EXPANSION_TRIGGER = /\b(suplemento(s)?|creatina\s+whey|whey\s+creatina|whey\s+suplemento)\b/;
const GAMER_EXPANSION_TRIGGER = /\b(gamer|acessorios\s+gamer|setup\s+gamer)\b/;

/**
 * Expande um termo de busca livre em consultas complementares de alta relevância:
 * - Mantém termos específicos de produto (ex.: "air fryer", "mop spray") sem diluir.
 * - Expande termos amplos de nicho ou compostos (3+ palavras) em 3-4 consultas limpas de 1-2 palavras.
 */
export function getExpandedSearchQueriesForTerm(
  query: string,
  inferredCategory?: string
): string[] {
  const trimmed = (query || "").trim();
  const norm = normalizeCategoryText(trimmed);
  const category = inferredCategory ?? inferCategoryFromQuery(trimmed);
  const meaningfulTokens = norm
    .split(" ")
    .filter((w) => w.length >= 3 && !QUERY_MATCH_STOPWORDS.has(w));

  let expanded: string[] = [];
  if (SUPPLEMENT_EXPANSION_TRIGGER.test(norm)) {
    expanded = ["creatina", "whey protein", "coqueteleira", "colageno"];
  } else if (GAMER_EXPANSION_TRIGGER.test(norm)) {
    expanded = ["headset gamer", "mouse gamer", "teclado mecanico", "controle bluetooth"];
  } else if (category && BROAD_NICHE_EXPANSIONS[category]) {
    const cfg = BROAD_NICHE_EXPANSIONS[category];
    if (category === "ferramentas" || cfg.trigger.test(norm) || meaningfulTokens.length >= 3) {
      expanded = cfg.queries;
    }
  }

  const candidates: string[] = [];
  const isCompoundMultiWord = meaningfulTokens.length >= 3 || /\bgadgets?\b/.test(norm);

  if (isCompoundMultiWord && expanded.length > 0) {
    // Queries compostas de 3+ palavras (ex.: "eletronicos fone carregador") tendem a restringir demais na Shopee:
    // prioriza as consultas limpas expandidas primeiro.
    candidates.push(...expanded);
    if (trimmed) candidates.push(trimmed);
  } else {
    if (trimmed) candidates.push(trimmed);
    if (expanded.length > 0) candidates.push(...expanded);
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const term of candidates) {
    const key = normalizeCategoryText(term);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(term);
  }

  return unique;
}

/**
 * Filtra produtos retornados por uma busca livre (searchQuery):
 * - Quando o termo mapeia para uma categoria conhecida (ex.: "kit de ferramentas" -> "ferramentas"),
 *   aplica as regras rígidas dessa categoria.
 * - Caso contrário, deduplica, bloqueia títulos spam e exige correspondência com ao menos um termo significativo.
 */
export function filterProductsForSearchQuery<T extends ProductLike>(
  query: string,
  items: readonly T[]
): T[] {
  const inferred = inferCategoryFromQuery(query);
  if (inferred) {
    return filterProductsForCategory(inferred, items);
  }

  const deduped = deduplicateProductsByTitle(items);
  const meaningfulTokens = normalizeCategoryText(query)
    .split(" ")
    .filter((w) => w.length >= 3 && !QUERY_MATCH_STOPWORDS.has(w));

  return deduped.filter((item) => {
    const title = item.productName ?? item.name ?? "";
    if (isSpammyTranslatedTitle(title)) return false;
    if (meaningfulTokens.length === 0) return true;
    const normTitle = normalizeCategoryText(title);
    return meaningfulTokens.some((token) => normTitle.includes(token));
  });
}
