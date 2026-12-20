/**
 * 🎬 GERADOR DE ROTEIROS INTELIGENTES ESTILO TECHZONE COM GOOGLE GEMINI AI
 * Analisa a lista completa de produtos da Shopee, identifica os mais vendidos/destaques
 * e cria uma narrativa eletrizante, dinâmica e altamente personalizada para cada item.
 */

import { DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";

export interface TechZoneScriptItem {
  number: number;
  productName: string;
  shortName: string;
  hook: string;
  narration: string;
  priceSpoken: string;
  salesHighlight: string;
  isChampion: boolean;
  isBestValue: boolean;
}

export interface TechZoneScriptResponse {
  introNarration: string;
  championProductIndex: number;
  items: TechZoneScriptItem[];
  outroNarration: string;
  formattedFullScript: string;
}

export async function generateTechZoneScriptWithGemini(params: {
  products: Array<{
    name: string;
    price: number | null;
    originalPrice?: number | null;
    sales?: number | null;
    ratingStar?: number | null;
    discountRate?: number | null;
    slug?: string;
  }>;
  theme?: string;
  siteUrl?: string;
  apiKey?: string;
}): Promise<TechZoneScriptResponse> {
  const apiKey = params.apiKey || process.env.GEMINI_API_KEY || "";
  const products = params.products;
  const theme = params.theme || "Achadinhos Incríveis da Shopee";
  const siteUrl = params.siteUrl || DEFAULT_SITE_URL;

  // Identificação inteligente do produto destaque para guiar o Gemini
  // Prioriza produtos com valor percebido real (evita escolher gancho plástico de R$ 0,99 como herói do vídeo)
  const candidateChampions = [...products].filter((p) => (p.price || 0) >= 12 && !/gancho|cola|adesivo/i.test(p.name));
  const championPool = candidateChampions.length > 0 ? candidateChampions : products;
  const topSalesItem = [...championPool].sort((a, b) => (b.sales || 0) - (a.sales || 0))[0] || products[0];

  const sortedByPrice = [...products]
    .filter((p) => (p.price || 0) > 0)
    .sort((a, b) => (a.price || 0) - (b.price || 0));
  const cheapestItem = sortedByPrice[0];

  const minPriceFormatted = cheapestItem?.price
    ? `R$ ${cheapestItem.price.toFixed(2).replace(".", ",")}`
    : "menos de R$ 15";

  const productsSummary = products.map((p, idx) => ({
    pos: idx + 1,
    name: p.name,
    price: p.price ? `R$ ${p.price.toFixed(2).replace(".", ",")}` : "Promocional",
    sales: p.sales ? `${p.sales} vendas` : "Alta procura",
    rating: p.ratingStar ? `${p.ratingStar.toFixed(1)} estrelas` : "Muito bem avaliado",
    discount: p.discountRate ? `${p.discountRate}% OFF` : null,
  }));

  const midRollPos = products.length >= 8 ? Math.ceil(products.length / 2) : -1;
  const ctaPositions = Array.from(
    new Set([1, ...(midRollPos > 0 ? [midRollPos] : []), products.length])
  ).sort((a, b) => a - b);

  const angleGuide = products.map((_, idx) => {
    const pos = idx + 1;
    const angles = [
      "impacto imediato e uso prático logo de cara",
      "problema chato do dia a dia que esse modelo resolve",
      "detalhe técnico, instalação ou alimentação (USB, bateria, imã, solar, etc.)",
      "contraste rápido com o modelo anterior e custo-benefício",
      "destaque central da lista + pergunta rápida de engajamento (mid-roll)",
      "ambiente ideal onde usar e efeito visual/prático",
      "praticidade no uso diário sem depender de adaptação",
      "versatilidade e acabamento/recursos extras (cores, controle, toque, etc.)",
      "custo-benefício ou economia de espaço/energia",
      "fechamento memorável explicando por que vale ficar até o fim",
    ];
    return `  - Item #${pos}: ${angles[idx % angles.length]}`;
  }).join("\n");

  const systemPrompt = `Você é o apresentador e roteirista oficial do canal ACHADINHOS DO DIA no YouTube Brasil.
SEU CANAL SE CHAMA EXCLUSIVAMENTE: "ACHADINHOS DO DIA".
NUNCA use "TechZone", "Tech Zone" ou qualquer outro nome de canal.

ESTILO DE FALA OBRIGATÓRIO (100% HUMANO E CONVERSACIONAL):
- Fale como um criador de conteúdo brasileiro carismático conversando com um amigo ("bora", "sério", "tá", "pra", "curtir").
- ZERO linguagem robótica, formal ou de jornal. Ritmo ágil, natural e envolvente para máxima retenção no YouTube.
- PRÉ-ANÁLISE REAL: explique claramente para que serve cada item na vida real e qual dor resolve, usando APENAS fatos visíveis no nome/dados reais enviados (NUNCA invente vendas, notas ou funções que não estão nos dados).
- GANCHO DE RETENÇÃO NOS PRIMEIROS 3 SEGUNDOS: abra destacando imediatamente O QUE A PESSOA VAI GANHAR ao assistir (economia real a partir de ${minPriceFormatted} e modelos variados de "${theme}"), gerando curiosidade pro final da lista (#${products.length}).
- QUEBRA DE PADRÃO MID-ROLL: ${midRollPos > 0 ? `No item número ${midRollPos} (metade da lista), inclua uma chamada rápida e natural para inscrição junto com a pergunta de engajamento (ex.: "Quer ver mais achadinhos todo dia? Já se inscreve no canal e comenta qual desses ${midRollPos} primeiros você mais curtiu!").` : "Mantenha o ritmo ágil e inclua uma chamada rápida e natural para inscrição no canal."}
- LIMPEZA ABSOLUTA DE ÁUDIO: O campo "narration" vai direto pra voz humana Gemini 3.8 TTS. NUNCA escreva rubricas, colchetes [], parênteses () ou "locutor:". Coloque APENAS a fala pura que sai da boca do apresentador!

REGRAS ESTRITAS ANTI-REPETIÇÃO (CRÍTICO):
1. PROIBIDO repetir a mesma abertura em dois itens! NUNCA comece dois itens seguidos com "No número X", "Agora no número X", "Olha só", "Dá uma olhada" ou "Esse aqui".
2. PROIBIDO repetir o fechamento "o link oficial tá no número X da descrição" em todos os itens! O vídeo já exibe um banner fixo no rodapé com o número de cada link. Por isso, mencione o link na descrição APENAS nos itens: ${ctaPositions.map((p) => `#${p}`).join(", ")}. Nos demais itens, encerre naturalmente falando do uso real ou criando gancho pro próximo item.
3. DIFERENCIAÇÃO NO MESMO NICHO: quando vários produtos forem da mesma categoria (ex.: várias luminárias LED), destaque o diferencial específico de CADA modelo pelo título real (ex.: sensor de presença, recarregável USB, magnética sem fio, solar externa, RGB/3 cores, controle remoto, mesa/leitura, armário/closet, projetor/pôr do sol, fita/cordão). EVITE repetir clichês como "transforma o ambiente", "super prático" ou "fácil de instalar" em mais de um item.
4. VARIE A EXTENSÃO E O RITMO das frases (misture frases curtas de impacto com explicações diretas).
5. Siga o ângulo sugerido para cada posição:
${angleGuide}

ANALISE OS ${products.length} PRODUTOS ABAIXO:
${JSON.stringify(productsSummary, null, 2)}

Destaque sugerido por apelo e vendas: "${topSalesItem?.name}".
Menor preço da lista: ${minPriceFormatted}.

INSTRUÇÕES ESTRITAS:
1. "intro": Gancho rápido e direto de 8 a 12 segundos destacando logo na primeira frase O QUE O ESPECTADOR VAI GANHAR assistindo (soluções práticas de "${theme}" a partir de ${minPriceFormatted}) e segurando até o último item (#${products.length}).
2. "items": Para CADA UM dos ${products.length} produtos (exatamente ${products.length} itens no array!), gere:
   - "pos": número da posição (1 a ${products.length}).
   - "shortName": nome comercial limpo e natural (3 a 5 palavras, sem spam de título).
   - "hook": frase curta e direta (1 linha, única para este produto) destacando o diferencial real deste modelo.
   - "narration": fala natural e variada de 28 a 44 palavras destacando o diferencial específico e o uso real deste modelo; mencione vendas/nota apenas quando forem dados reais e sem repetir a mesma frase de transição; mencione "descrição" SOMENTE nos itens ${ctaPositions.map((p) => `#${p}`).join(", ")}.
   - "isChampion": true apenas para o produto herói principal.
   - "isBestValue": true apenas para o achadinho mais baratinho.
3. "outro": Fechamento amigável pedindo explicitamente para DEIXAR O LIKE, COMENTAR qual dos ${products.length} produtos foi o favorito e SE INSCREVER NO CANAL ativando o sininho, lembrando que todos os ${products.length} links oficiais estão na descrição e no comentário fixado junto com o site Achadinhos do Dia.

Retorne EXCLUSIVAMENTE um JSON válido com a seguinte estrutura:
{
  "intro": "...",
  "championPos": ${products.indexOf(topSalesItem) + 1 || 1},
  "items": [
    {
      "pos": 1,
      "shortName": "...",
      "hook": "...",
      "narration": "...",
      "isChampion": false,
      "isBestValue": false
    }
  ],
  "outro": "..."
}`;

  if (apiKey) {
    const models = ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-1.5-flash"];
    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: systemPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.9,
            },
          }),
        });

        if (!res.ok) continue;

        const data = await res.json();
        const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawJson) continue;

        const parsed = JSON.parse(rawJson);
        if (parsed.items && Array.isArray(parsed.items) && parsed.items.length > 0) {
          return buildFormattedScript({
            theme,
            siteUrl,
            products,
            intro: parsed.intro,
            championPos: parsed.championPos || 1,
            items: parsed.items,
            outro: parsed.outro,
          });
        }
      } catch (err: any) {
        console.warn(`[TechZone Gemini] Falha no modelo ${model}:`, err.message);
      }
    }
  }

  // Fallback inteligente caso Gemini esteja sem cota
  return buildSmartFallbackScript({ theme, siteUrl, products, topSalesItem, minPriceFormatted });
}

export async function generateSingleItemNarration(params: {
  product: {
    name: string;
    price: number | null;
    sales?: number | null;
    ratingStar?: number | null;
    discountRate?: number | null;
  };
  pos: number;
  categoryName?: string;
  apiKey?: string;
}): Promise<TechZoneScriptItem> {
  const { product, pos, categoryName = "Achadinhos", apiKey } = params;
  const key = apiKey || process.env.GEMINI_API_KEY || "";
  const shortName = product.name.split(" ").slice(0, 4).join(" ");
  const priceSpoken = product.price ? `R$ ${product.price.toFixed(2).replace(".", ",")}` : "preço promocional";
  const salesHighlight = product.sales ? `Mais de ${product.sales} vendas na Shopee` : "Sucesso de vendas";
  const ratingStr = product.ratingStar ? product.ratingStar.toFixed(1) : "4.9";

  if (key) {
    const models = ["gemini-2.5-flash", "gemini-1.5-flash"];
    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
        const prompt = `Você é o narrador oficial do canal ACHADINHOS DO DIA no YouTube.
Crie a fala para o produto da posição ${pos} de um vídeo de achadinhos da Shopee:
- Categoria: ${categoryName}
- Produto: ${product.name}
- Preço: ${priceSpoken}
- Vendas: ${salesHighlight}
- Avaliação: ${ratingStr} estrelas

Regras:
1. Tom dinâmico, natural e sem clichês repetitivos ("super prático", "transforma o ambiente").
2. Evite começar com "Agora no número ${pos}" ou "Olha só"; abra de forma criativa ligada ao uso real.
3. Destaque o diferencial específico deste modelo pelo título e para que serve na vida real.
4. Mencione vendas/preço apenas com os números reais acima, sem exageros.
5. ${pos === 1 || pos === 5 || pos === 10 ? `Finalize lembrando rapidamente que o link está no número ${pos} da descrição.` : "Encerre naturalmente sem repetir 'link na descrição', pois o rodapé da tela já exibe a numeração."}
6. O campo "narration" deve conter APENAS o texto falado puro, SEM NENHUMA rubrica ou texto entre colchetes [].
7. Retorne EXCLUSIVAMENTE um JSON:
{
  "shortName": "${shortName}",
  "hook": "frase rápida destacando o diferencial real do item",
  "narration": "texto falado de 30 a 45 palavras"
}`;

        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.8 },
          }),
        });

        if (res.ok) {
          const data = await res.json();
          const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.narration) {
              return {
                number: pos,
                productName: product.name,
                shortName: parsed.shortName || shortName,
                hook: parsed.hook || `Dá uma olhada nessa novidade: o ${shortName}!`,
                narration: parsed.narration,
                priceSpoken,
                salesHighlight,
                isChampion: false,
                isBestValue: false,
              };
            }
          }
        }
      } catch {}
    }
  }

  // Fallback variado por posição e atributos reais (sem repetir sempre a mesma frase)
  const feature = detectProductFeatureAngle(product.name, pos - 1);
  const opener = FALLBACK_OPENERS[(pos - 1) % FALLBACK_OPENERS.length](shortName);
  const closer = pos === 1 || pos === 5 || pos === 10
    ? ` O link dele está no número ${pos} da descrição.`
    : ` ${FALLBACK_CLOSERS[(pos - 1) % FALLBACK_CLOSERS.length]}`;
  const hook = feature.hook;
  const salesNote = product.sales ? ` ${formatVariedSalesNote(product.sales, pos - 1)}` : "";
  const narration = `${opener} ${feature.detail}${salesNote}${closer}`.trim();

  return {
    number: pos,
    productName: product.name,
    shortName,
    hook,
    narration,
    priceSpoken,
    salesHighlight,
    isChampion: false,
    isBestValue: false,
  };
}

export function buildFormattedScript({
  theme,
  siteUrl,
  products,
  intro,
  championPos,
  items,
  outro,
}: {
  theme: string;
  siteUrl: string;
  products: any[];
  intro: string;
  championPos: number;
  items: any[];
  outro: string;
}): TechZoneScriptResponse {
  const lines: string[] = [];
  lines.push("═══════════════════════════════════════════════════════════════");
  lines.push(`🎬 ROTEIRO OFICIAL ACHADINHOS DO DIA — ${theme.toUpperCase()}`);
  lines.push("Roteiro Dinâmico de Alta Retenção | Canal Achadinhos do Dia");
  lines.push("═══════════════════════════════════════════════════════════════\n");

  lines.push("───────────────────────────────────────────────────────────────");
  lines.push("🔥 ABERTURA DINÂMICA (Gancho de Retenção)");
  lines.push("───────────────────────────────────────────────────────────────\n");
  lines.push("[NARRAÇÃO DO APRESENTADOR]");
  lines.push(intro + "\n");
  lines.push("[EDIÇÃO VISUAL]");
  lines.push("- Teaser rápido de 2s mostrando o produto campeão em funcionamento.");
  lines.push("- Trilha moderna e animada entrando no ritmo da fala.\n");

  const formattedItems: TechZoneScriptItem[] = [];

  for (let i = 0; i < products.length; i++) {
    const prod = products[i];
    const aiItem = items.find((it) => it.pos === i + 1) || items[i] || {};
    const pos = i + 1;
    const isChampion = aiItem.isChampion || pos === championPos;
    const isBestValue = Boolean(aiItem.isBestValue);
    const shortName = aiItem.shortName || prod.name.split(" ").slice(0, 4).join(" ");
    const hook = aiItem.hook || `Dá uma olhada nesse próximo achadinho: o ${shortName}!`;
    const narration = aiItem.narration || `${hook} Esse item se destaca pela utilidade e acabamento. O link oficial é o número ${pos} na descrição.`;
    const priceSpoken = prod.price ? `R$ ${prod.price.toFixed(2).replace(".", ",")}` : "preço promocional";
    const salesHighlight = prod.sales ? `Mais de ${prod.sales} vendas na Shopee` : "Sucesso em vendas";

    formattedItems.push({
      number: pos,
      productName: prod.name,
      shortName,
      hook,
      narration,
      priceSpoken,
      salesHighlight,
      isChampion,
      isBestValue,
    });

    lines.push("───────────────────────────────────────────────────────────────");
    lines.push(
      `📦 ITEM ${pos} ${isChampion ? "👑 [CAMPEÃO DE VENDAS SHOPEE]" : isBestValue ? "💰 [MAIOR CUSTO-BENEFÍCIO]" : "✨ [ACHADINHO]"} — ${shortName.toUpperCase()}`
    );
    lines.push("───────────────────────────────────────────────────────────────\n");
    lines.push(`[NARRAÇÃO DA CENA]`);
    lines.push(narration + "\n");
    lines.push(`[DETALHES SHOPEE]`);
    lines.push(`- Preço confirmado: ${priceSpoken}`);
    lines.push(`- Destaque: ${salesHighlight}`);
    lines.push(`- Link: Número ${pos} na descrição oficial.\n`);
  }

  lines.push("───────────────────────────────────────────────────────────────");
  lines.push("🚀 ENCERRAMENTO E CHAMADA PARA AÇÃO (CTA)");
  lines.push("───────────────────────────────────────────────────────────────\n");
  lines.push("[NARRAÇÃO DO APRESENTADOR]");
  lines.push(outro + "\n");
  lines.push("[TELA FINAL]");
  lines.push(`- Links numerados de 1 a ${products.length} no topo da descrição.`);
  lines.push(`- Acesso direto pelo site oficial: ${siteUrl.replace("https://", "")}\n`);

  return {
    introNarration: intro,
    championProductIndex: championPos - 1,
    items: formattedItems,
    outroNarration: outro,
    formattedFullScript: lines.join("\n"),
  };
}

function normalizeForMatch(text: string): string {
  return (text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function detectProductFeatureAngle(
  name: string,
  index = 0
): { hook: string; detail: string } {
  const n = normalizeForMatch(name);
  const pick = <T,>(arr: T[]): T => arr[Math.abs(index) % arr.length];

  if (/sensor|presenca|movimento/.test(n)) {
    return {
      hook: pick([
        "Acende sozinha com sensor de presença, sem procurar interruptor.",
        "Iluminação automática por movimento para corredor, escada e armário.",
      ]),
      detail: pick([
        "O grande diferencial é o sensor de presença, que acende só quando alguém passa e economiza bateria no resto do tempo.",
        "Funciona com detecção de movimento, ideal pra quem levanta à noite e não quer ficar tateando interruptor no escuro.",
      ]),
    };
  }
  if (/solar|jardim|muro|externa|arandela|poste/.test(n)) {
    return {
      hook: pick([
        "Carrega com energia solar e dispensa puxar fiação externa.",
        "Ideal para muro, quintal ou jardim com recarga solar.",
      ]),
      detail: pick([
        "Por usar placa solar, carrega durante o dia e clareia a área externa à noite sem pesar na conta de luz nem pedir reforma.",
        "É pensada pra área externa como muro e corredor aberto, dispensando quebra-quebra e fios expostos.",
      ]),
    };
  }
  if (/projetor|por do sol|sunset|astronauta|galaxia|estrela/.test(n)) {
    return {
      hook: pick([
        "Projeção decorativa que cria clima de cinema no quarto.",
        "Efeito visual marcante para fundo de vídeos, fotos e descanso.",
      ]),
      detail: pick([
        "Entrega uma projeção estilosa na parede ou no teto, mudando o clima do quarto na hora e servindo até de cenário pra fotos.",
        "O foco aqui é o efeito luminoso decorativo, perfeito pra criar um cantinho relaxante ou destacar o fundo do setup.",
      ]),
    };
  }
  if (/\brgb\b|colorid|neon|gamer/.test(n)) {
    return {
      hook: pick([
        "Cores RGB para personalizar o setup, a TV ou o quarto.",
        "Iluminação colorida que dá cara nova sem trocar a mobília.",
      ]),
      detail: pick([
        "Traz iluminação RGB com troca de cores pra combinar com jogos, filmes ou o humor do dia no quarto ou escritório.",
        "Quem curte personalizar o visual ganha tons coloridos chamativos pra destacar estante, mesa ou painel de TV.",
      ]),
    };
  }
  if (/controle|remoto|dimer|3 cores|tres cores/.test(n)) {
    return {
      hook: pick([
        "Ajuste de cor e intensidade direto pelo controle ou seletor.",
        "Muda entre luz quente, neutra e fria conforme o momento.",
      ]),
      detail: pick([
        "Permite regular brilho e temperatura de cor com facilidade, alternando entre tom aconchegante pra descansar e luz clara pra focar.",
        "O destaque tá no controle de iluminação à distância, evitando precisar levantar toda vez que quiser diminuir a luz.",
      ]),
    };
  }
  if (/mesa|escritorio|leitura|abajur|toque|touch|articul/.test(n)) {
    return {
      hook: pick([
        "Luz direcionada confortável para estudar, ler ou trabalhar.",
        "Design compacto de mesa com acionamento simples no toque.",
      ]),
      detail: pick([
        "Direciona o foco certinho pro caderno ou teclado sem ofuscar quem tá do lado, ótima pra mesa de estudo e cabeceira.",
        "Como fica apoiada na mesa ou criado-mudo, ajuda a ler e trabalhar à noite com muito mais conforto visual.",
      ]),
    };
  }
  if (/armario|closet|guarda roupa|bancada|barra|magnet|ima/.test(n)) {
    return {
      hook: pick([
        "Barra prática para iluminar interior de armários e bancadas.",
        "Fixação limpa sem furar o móvel, ideal para closet e cozinha.",
      ]),
      detail: pick([
        "Em formato fino de barra, encaixa sob prateleiras, no closet ou na pia da cozinha sem precisar furar a madeira.",
        "Ajuda a enxergar cada canto dentro de guarda-roupas e gavetas fundas com fixação discreta e direta.",
      ]),
    };
  }
  if (/fita|cordao|fio de fada|pisca|cortina/.test(n)) {
    return {
      hook: pick([
        "Formato flexível para contornar prateleiras, espelhos e cabeceiras.",
        "Toque aconchegante e discreto para decorar qualquer parede.",
      ]),
      detail: pick([
        "Por ser flexível, acompanha o contorno de espelhos, cabeceiras e prateleiras, deixando a decoração muito mais acolhedora.",
        "Cria aquele ponto de luz delicado ao redor de móveis e janelas sem ocupar espaço útil no cômodo.",
      ]),
    };
  }
  if (/\busb\b|recarreg|bateria|lanterna|emergencia|sem fio|portatil/.test(n)) {
    return {
      hook: pick([
        "Recarregável via USB para levar onde não existe tomada.",
        "Sem fio e portátil, sempre pronta inclusive em queda de energia.",
      ]),
      detail: pick([
        "Funciona sem fio com bateria recarregável via USB, então você pode mudar de lugar sempre que quiser ou usar em emergências.",
        "A vantagem da bateria recarregável via USB é a liberdade total de levar pra qualquer canto da casa ou até em viagens.",
      ]),
    };
  }
  if (/cozinha|panela|frigidei|air fryer|garrafa/.test(n)) {
    return {
      hook: "Agiliza o preparo e a rotina diária na cozinha.",
      detail: pick([
        "Ajuda a ganhar tempo no preparo das refeições com um uso simples e limpeza direta.",
        "Focado em facilitar tarefas frequentes na cozinha sem ocupar espaço à toa no armário.",
      ]),
    };
  }
  if (/ferramenta|parafusadeira|furadeira|chave|catraca/.test(n)) {
    return {
      hook: "Reforço útil para pequenos reparos e montagens em casa.",
      detail: pick([
        "Resolve montagens de móveis e ajustes rápidos sem depender de chamar ajuda técnica.",
        "Montado pra aguentar o uso doméstico e deixar o kit de manutenção mais completo.",
      ]),
    };
  }
  if (/organiz|limp|escorredor/.test(n)) {
    return {
      hook: "Ajuda a manter o ambiente em ordem e liberar espaço.",
      detail: pick([
        "Aproveita melhor cada centímetro e evita bagunça acumulada no meio da semana.",
        "Torna a organização mais rápida e deixa tudo fácil de encontrar quando precisa.",
      ]),
    };
  }
  if (/beleza|cabelo|barba|pele|maquiagem/.test(n)) {
    return {
      hook: "Cuidado pessoal rápido e econômico sem sair de casa.",
      detail: pick([
        "Feito pra manter a rotina de cuidados em dia em poucos minutos, direto de casa.",
        "Boa opção pra economizar tempo e idas ao salão no dia a dia.",
      ]),
    };
  }
  if (/led|lumin|lampada|spot/.test(n)) {
    return {
      hook: pick([
        "Iluminação LED econômica com visual moderno e versátil.",
        "Ponto de luz compacto que valoriza o espaço gastando pouco.",
        "Modelo em LED pensado para iluminar bem com baixo consumo.",
      ]),
      detail: pick([
        "Aposte nesse modelo em LED se quiser melhorar a visibilidade do canto escolhido mantendo o consumo de energia baixo.",
        "Traz um design limpo que combina com vários estilos de cômodo e entrega boa iluminação no uso contínuo.",
        "É uma peça discreta e eficiente pra reforçar a claridade onde a luz principal do teto não alcança direito.",
      ]),
    };
  }

  return {
    hook: pick([
      "Modelo funcional bem avaliado para a rotina diária.",
      "Item versátil com boa saída entre os compradores.",
      "Opção de destaque pela utilidade direta no dia a dia.",
    ]),
    detail: pick([
      "Entrega utilidade direta no dia a dia com bom equilíbrio entre acabamento e preço.",
      "Chama atenção pela proposta objetiva, pensada pra facilitar o uso sem complicação.",
      "Se destaca pelo conjunto honesto e pela facilidade de encaixar na rotina.",
    ]),
  };
}

const FALLBACK_OPENERS: Array<(shortName: string, pos?: number) => string> = [
  (s) => `Abrindo a lista com o ${s}.`,
  (s) => `Logo na sequência, vale reparar no ${s}.`,
  (s) => `Partindo pro terceiro modelo, temos o ${s}.`,
  (s) => `Já quem busca outra proposta vai curtir o ${s}.`,
  (s) => `Chegando na metade, dá atenção pro ${s}.`,
  (s) => `Mudando um pouco o estilo, entra o ${s}.`,
  (s) => `Sétima escolha da seleção: ${s}.`,
  (s) => `Subindo o ritmo na reta final, conheça o ${s}.`,
  (s) => `Penúltimo destaque de hoje: ${s}.`,
  (s) => `Fechando a nossa lista com o ${s}.`,
  (s) => `Como alternativa extra, separei também o ${s}.`,
  (s) => `Mais uma opção bem procurada: ${s}.`,
];

const FALLBACK_CLOSERS: string[] = [
  "Ótima pedida pra quem quer resultado rápido sem complicação.",
  "O número certinho desse modelo aparece ali no rodapé caso queira salvar.",
  "Um detalhe simples que já faz diferença na rotina.",
  "Vale comparar esse com os próximos antes de bater o martelo.",
  "Funciona muito bem tanto pra uso próprio quanto pra presentear.",
  "Fica fácil encaixar no espaço que você já tem em casa.",
  "Boa escolha pra dar um upgrade no ambiente sem exagerar no gasto.",
];

function formatVariedSalesNote(sales: number, index: number): string {
  const formatted = sales >= 1000 ? `${Math.floor(sales / 1000)} mil` : String(sales);
  const templates = [
    `Já passou de ${formatted} pedidos.`,
    `São mais de ${formatted} unidades vendidas.`,
    `Vem com forte procura, acima de ${formatted} vendas.`,
    `Um dos mais pedidos do tipo, com mais de ${formatted} saídas.`,
  ];
  return templates[Math.abs(index) % templates.length];
}

function buildSmartFallbackScript({
  theme,
  siteUrl,
  products,
  topSalesItem,
  minPriceFormatted,
}: {
  theme: string;
  siteUrl: string;
  products: any[];
  topSalesItem: any;
  minPriceFormatted: string;
}): TechZoneScriptResponse {
  const champPos = products.indexOf(topSalesItem) + 1 || 1;
  const champName = topSalesItem?.name ? topSalesItem.name.split(" ").slice(0, 4).join(" ") : "produto campeão";
  const champSales = topSalesItem?.sales ? `mais de ${topSalesItem.sales} vendas` : "ótima procura";
  const count = products.length;
  const midPos = count >= 8 ? Math.ceil(count / 2) : -1;

  const intro = `Quer conferir os ${count} achadinhos de ${theme} mais procurados da Shopee a partir de ${minPriceFormatted}? Separei modelos bem diferentes entre si, e segura aí porque o número ${champPos}, o ${champName}, já soma ${champSales}! Bora até o último!`;

  const outro = `E aí, me conta: qual desses ${count} achadinhos você levaria pra casa? Todos os ${count} links oficiais e numerados estão na descrição e no comentário fixado, junto com o nosso site Achadinhos do Dia! Se esse vídeo te ajudou, deixa o like, comenta o número do seu favorito e se inscreve ativando o sininho. Até o próximo!`;

  const usedDetails = new Set<string>();
  const items = products.map((p, i) => {
    const pos = i + 1;
    const short = p.name
      .split(/\s+/)
      .slice(0, 4)
      .join(" ")
      .replace(/\s+(de|da|do|das|dos|para|com|e|em)$/i, "")
      .trim();
    const isChamp = pos === champPos;
    let feature = detectProductFeatureAngle(p.name, i);
    for (let offset = 1; offset <= 3 && usedDetails.has(feature.detail); offset++) {
      feature = detectProductFeatureAngle(p.name, i + offset);
    }
    usedDetails.add(feature.detail);
    const opener = FALLBACK_OPENERS[i % FALLBACK_OPENERS.length](short, pos);
    const salesNote = p.sales && p.sales > 0 ? ` ${formatVariedSalesNote(p.sales, i)}` : "";
    const champTag = isChamp ? " Esse é o destaque com maior saída da lista." : "";
    const midRollLine = pos === midPos
      ? ` Aproveita que chegamos na metade: quer ver mais achadinhos todo dia? Já se inscreve no canal e comenta qual desses ${midPos} primeiros você mais curtiu.`
      : "";

    let closer = "";
    if (pos === 1) {
      closer = " Os links numerados ficam na descrição e o número aparece sempre no rodapé.";
    } else if (pos === midPos) {
      closer = ` O link dele está no número ${pos} da descrição.`;
    } else if (pos === count) {
      closer = ` Ele tá no número ${pos} da descrição junto com o restante da lista.`;
    } else {
      closer = ` ${FALLBACK_CLOSERS[i % FALLBACK_CLOSERS.length]}`;
    }

    return {
      pos,
      shortName: short,
      hook: isChamp && p.sales ? `Destaque com mais de ${p.sales} vendas — ${feature.hook}` : feature.hook,
      narration: `${opener} ${feature.detail}${champTag}${salesNote}${midRollLine}${closer}`.replace(/\s+/g, " ").trim(),
      isChampion: isChamp,
      isBestValue: false,
    };
  });

  return buildFormattedScript({ theme, siteUrl, products, intro, championPos: champPos, items, outro });
}
