/**
 * Gerador de Roteiro e Legenda Humanizados com Inteligência Artificial Google Gemini
 * Especializado em vídeos virais de achadinhos para Kwai, TikTok, Instagram Reels e YouTube Shorts (9:16)
 *
 * Suporta 5 formatos (15s, 30s, 45s, 60s, longo), 3 estilos (Curiosidade, Demonstração, Oferta)
 * e retorno estruturado em 6 blocos editáveis baseados apenas em dados reais do produto.
 */

import { DEFAULT_SITE_URL, generateShortsVideoTags } from "@/lib/youtubeVideoConfig";
import { buildPromoAdCopy } from "@/lib/videoPostingKit";

export type ScriptFormatType =
  | "shorts_15"
  | "shorts_30"
  | "shorts_45"
  | "video_60"
  | "video_longo";

export type ScriptStyle = "curiosidade" | "demonstracao" | "oferta";

export interface ScriptBlocks {
  hook: string;
  problem: string;
  demonstration: string;
  benefits: string;
  cta: string;
  closing: string;
}

export interface GeneratedScriptResult {
  script: string;
  caption: string;
  shortName: string;
  hookLabel: string;
  promoAdTitle: string;
  promoAdText: string;
  pinnedComment: string;
  viralTitles: string[];
  hashtags: string[];
  tags: string[];
  provider: "gemini" | "fallback";
  blocks: ScriptBlocks;
  formatType: ScriptFormatType;
  style: ScriptStyle;
  targetDurationSeconds: number;
}

export interface ScriptProductInput {
  name: string;
  price?: number | null;
  categoryName?: string | null;
  description?: string | null;
  apiKey?: string;
  maskedUrl?: string | null;
  isFlashDeal?: boolean;
  formatType?: ScriptFormatType;
  style?: ScriptStyle;
  ratingStar?: number | null;
  reviewCount?: number | null;
  sales?: number | null;
  discountRate?: number | null;
}

const FORMAT_SPECS: Record<
  ScriptFormatType,
  { label: string; seconds: number; minWords: number; maxWords: number }
> = {
  shorts_15: { label: "Shorts de 15 segundos", seconds: 15, minWords: 28, maxWords: 40 },
  shorts_30: { label: "Shorts de 30 segundos", seconds: 30, minWords: 50, maxWords: 68 },
  shorts_45: { label: "Shorts de 45 segundos", seconds: 45, minWords: 85, maxWords: 110 },
  video_60: { label: "Vídeo de 60 segundos", seconds: 60, minWords: 115, maxWords: 145 },
  video_longo: { label: "Vídeo longo", seconds: 180, minWords: 260, maxWords: 340 },
};

const STYLE_SPECS: Record<ScriptStyle, { label: string; guidance: string; hookDefault: string }> = {
  curiosidade: {
    label: "Curiosidade",
    guidance: "Desperte interesse genuíno mostrando um detalhe surpreendente e útil do produto sem clickbait falso.",
    hookDefault: "VOCÊ CONHECIA ISSO?",
  },
  demonstracao: {
    label: "Demonstração",
    guidance: "Foque diretamente na cena prática do produto funcionando e resolvendo uma tarefa real do dia a dia.",
    hookDefault: "VEJA EM AÇÃO AGORA!",
  },
  oferta: {
    label: "Oferta e oportunidade",
    guidance: "Destaque o custo-benefício e a oportunidade atual sem inventar descontos nem mencionar preço em reais na narração.",
    hookDefault: "RESOLVE NA HORA!",
  },
};

export function resolveScriptFormat(raw?: string | null): ScriptFormatType {
  if (raw && raw in FORMAT_SPECS) return raw as ScriptFormatType;
  return "shorts_30";
}

export function resolveScriptStyle(raw?: string | null): ScriptStyle {
  if (raw && raw in STYLE_SPECS) return raw as ScriptStyle;
  return "demonstracao";
}

function buildVerifiedSocialProof(product: ScriptProductInput): string {
  const parts: string[] = [];
  if (typeof product.ratingStar === "number" && product.ratingStar > 0) {
    parts.push(`nota ${product.ratingStar.toFixed(1)} de 5`);
  }
  if (typeof product.reviewCount === "number" && product.reviewCount > 0) {
    parts.push(`${product.reviewCount} avaliações registradas`);
  }
  if (typeof product.sales === "number" && product.sales > 0) {
    parts.push(`${product.sales} unidades vendidas`);
  }
  if (typeof product.discountRate === "number" && product.discountRate > 0) {
    parts.push(`${Math.round(product.discountRate)}% de desconto registrado`);
  }
  return parts.length > 0 ? parts.join(", ") : "";
}

function composeScriptFromBlocks(blocks: ScriptBlocks): string {
  return [
    blocks.hook,
    blocks.problem,
    blocks.demonstration,
    blocks.benefits,
    blocks.cta,
    blocks.closing,
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
}

// ── Fallback Heurístico Local Estruturado em 6 Blocos ────────────────────────
function fallbackScript(product: ScriptProductInput): GeneratedScriptResult {
  const name = product.name.trim();
  const cat = product.categoryName || "achadinhos";
  const formatType = resolveScriptFormat(product.formatType);
  const style = resolveScriptStyle(product.style);
  const spec = FORMAT_SPECS[formatType];

  const shortName = name
    .replace(/^(kit \d+x?|par de|jogo de|mini|super)\s+/i, "")
    .split(/[-,|]/)[0]
    .trim()
    .slice(0, 45);

  const isFlashDeal = Boolean(product.isFlashDeal);
  const verifiedProof = buildVerifiedSocialProof(product);

  let hook: string;
  let problem: string;
  if (isFlashDeal) {
    hook = `${shortName} em ação e em oferta relâmpago só até hoje na Shopee!`;
    problem = `Quem precisa de praticidade em ${cat} aproveita rápido quando surge uma condição temporária assim.`;
  } else if (style === "curiosidade") {
    hook = `Esse detalhe do ${shortName} muda totalmente o jeito de resolver ${cat}!`;
    problem = `Muita gente ainda perde tempo improvisando sem saber que existe uma solução simples assim.`;
  } else if (style === "oferta") {
    hook = `${shortName} funcionando na prática e com custo-benefício que surpreende em ${cat}!`;
    problem = `Encontrar um item útil e com bom equilíbrio entre qualidade e custo exige filtrar o que funciona de verdade.`;
  } else {
    hook = `Olha o ${shortName} resolvendo na hora o que antes dava trabalho em ${cat}!`;
    problem = `Na rotina de ${cat}, tarefas repetitivas ficam bem mais simples com a ferramenta certa.`;
  }

  const demonstration = product.description
    ? `Ele entra direto em ação no dia a dia: ${product.description.trim().slice(0, 140)}.`
    : `O ${shortName} vem pronto para uso imediato e foi pensado para facilitar a rotina sem complicação.`;

  const benefits = verifiedProof
    ? `Nos dados reais do anúncio ele aparece com ${verifiedProof}.`
    : `Você pode conferir as fotos reais e avaliações mais recentes dos compradores diretamente na página do anúncio.`;

  const cta = isFlashDeal
    ? `Essa promoção relâmpago vai só até o final do dia, mas se você chegou tarde, não é problema: o mesmo link oficial abre o produto com o preço atualizado no primeiro comentário fixado.`
    : `Para conferir o preço atualizado, frete e cupons disponíveis hoje, abra o link oficial no primeiro comentário fixado ou no nosso site.`;

  const closing = `Quer ver mais achadinhos todo dia? Já se inscreve no canal e salva esse vídeo para não perder depois.`;

  const blocks: ScriptBlocks =
    formatType === "shorts_15"
      ? {
          hook,
          problem: "",
          demonstration: `Na prática, o ${shortName} resolve rápido sua rotina em ${cat}.`,
          benefits: verifiedProof ? `Dados reais do anúncio: ${verifiedProof}.` : "",
          cta: `Confere o valor atualizado no link do primeiro comentário fixado.`,
          closing: `Quer mais achadinhos todo dia? Já se inscreve no canal.`,
        }
      : { hook, problem, demonstration, benefits, cta, closing };

  const script = composeScriptFromBlocks(blocks);

  const targetLink = product.maskedUrl || DEFAULT_SITE_URL;
  const promoCopy = buildPromoAdCopy({
    titleOrProduct: shortName,
    benefitHint: isFlashDeal
      ? `Oferta Relâmpago até o fim do dia + preço atualizado no link.`
      : `Solução prática para ${cat} com detalhes verificados.`,
    siteUrl: DEFAULT_SITE_URL,
  });

  const proofCaptionLine = verifiedProof
    ? `⭐ Dados verificados do anúncio: ${verifiedProof}`
    : `🔎 Confira fotos reais e avaliações atualizadas diretamente na página oficial`;

  const caption = isFlashDeal
    ? `⚡ OFERTA RELÂMPAGO SHOPEE: ${shortName.toUpperCase()}!
⏰ Promoção relâmpago válida até o final do dia — confira agora!
🔄 Chegou depois? O link abaixo abre o produto com o preço atualizado:
👉 ${targetLink}

🔔 Quer ver mais achadinhos todo dia? Já se inscreve no canal!
💬 Abra o link no comentário fixado para conferir!
⚠️ Indicação oficial de afiliado. Preços e estoque atualizados em tempo real na Shopee.

#ofertasrelampago #achadinhos #shopee #achadinhosshopee #promocao #comprinhas #viral`
    : `🔥 ${shortName.toUpperCase()} NA PRÁTICA!
✨ Solução prática para ${cat}
${proofCaptionLine}
💸 Confira o preço atualizado e cupons no link oficial:
👉 ${targetLink}

🔔 Quer ver mais achadinhos todo dia? Já se inscreve no canal!
💬 Comente "QUERO" para receber o link direto!
⚠️ Indicação oficial de afiliado. Preços e estoque podem variar a qualquer momento.

#achadinhos #shopee #achadinhosshopee #comprinhas #dicasparacasa #utilidades #review #viral #foryou`;

  const pinnedComment = isFlashDeal
    ? `⚡ OFERTA RELÂMPAGO (ATÉ O FINAL DO DIA) + PREÇO ATUALIZADO:
👉 ${targetLink}

⏰ Se a promoção relâmpago já acabou quando você chegou, esse mesmo link já abre o produto com o preço atualizado na Shopee!
🔔 Quer ver mais achadinhos todo dia? Já se inscreve no canal!`
    : `🔥 LINK OFICIAL COM PREÇO ATUALIZADO E CUPOM:
👉 ${targetLink}

📦 Confira as fotos reais dos compradores e o valor de hoje na Shopee!
🔔 Quer ver mais achadinhos todo dia? Já se inscreve no canal!
💬 Comente "QUERO" para receber novos achadinhos em primeira mão!`;

  const viralTitles = isFlashDeal
    ? [
        `⚡ Oferta Relâmpago Hoje: ${shortName} na Shopee — Confira! #ofertasrelampago`,
        `🔥 ${shortName} em Oferta Relâmpago (Preço Atualizado no Link) #shopee`,
        `⏰ Últimas Horas de Promoção: ${shortName} da Shopee na Prática! #achadinhos`,
      ]
    : [
        `${shortName} da Shopee na Prática — Veja Como Funciona! #shopee #dicas`,
        `🔥 ${shortName}: Solução Prática Que Facilita o Dia a Dia! #achadinhos`,
        `⚡ Analisando o ${shortName} da Shopee — Vale a Pena? #review #shopee`,
      ];

  const hashtags = isFlashDeal
    ? [
        "#ofertasrelampago",
        "#achadinhos",
        "#shopee",
        "#achadinhosshopee",
        "#promocao",
        "#comprinhas",
        "#viral",
        "#foryou",
      ]
    : [
        "#achadinhos",
        "#shopee",
        "#achadinhosshopee",
        "#comprinhas",
        "#dicasparacasa",
        "#utilidades",
        "#viral",
        "#foryou",
      ];

  const tags = generateShortsVideoTags({
    productName: name,
    categoryName: cat,
    extraTags: hashtags,
  });

  return {
    script,
    caption,
    shortName,
    hookLabel: isFlashDeal ? "OFERTA RELÂMPAGO HOJE!" : STYLE_SPECS[style].hookDefault,
    promoAdTitle: promoCopy.promoAdTitle,
    promoAdText: promoCopy.promoAdText,
    pinnedComment,
    viralTitles,
    hashtags,
    tags,
    provider: "fallback",
    blocks,
    formatType,
    style,
    targetDurationSeconds: spec.seconds,
  };
}

// ── Gerador Principal via Google Gemini AI ────────────────────────────────────
export async function generateProductScriptWithGemini(
  product: ScriptProductInput
): Promise<GeneratedScriptResult> {
  const apiKey = product.apiKey || process.env.GEMINI_API_KEY || "";

  if (!apiKey) {
    console.log("[Gemini] Nenhuma chave configurada. Usando fallback local.");
    return fallbackScript(product);
  }

  const name = product.name.trim();
  const cat = product.categoryName || "achadinhos e utilidades";
  const isFlashDeal = Boolean(product.isFlashDeal);
  const formatType = resolveScriptFormat(product.formatType);
  const style = resolveScriptStyle(product.style);
  const formatSpec = FORMAT_SPECS[formatType];
  const styleSpec = STYLE_SPECS[style];
  const verifiedProof = buildVerifiedSocialProof(product);

  const flashDealRule = isFlashDeal
    ? `\nREGRA EXCLUSIVA DE OFERTA RELÂMPAGO (OBRIGATÓRIA PARA ESTE VÍDEO):
- Este produto veio da aba OFERTAS RELÂMPAGO.
- Deixe claro na narração ("script") que esta promoção relâmpago vai apenas até o final do dia ("compre agora para aproveitar"), MAS tranquilize quem assistir depois dizendo algo bem natural como: "mas se você chegou tarde, não é problema, temos o produto com o preço atualizado para vocês — é só abrir o link no comentário fixado!".
- Para "hookLabel", use algo como "OFERTA RELÂMPAGO HOJE!" ou "PROMOÇÃO ATÉ HOJE!".
- No "pinnedComment", explique que se a oferta relâmpago já tiver encerrado, o link continua levando para o produto com o preço atualizado na Shopee.\n`
    : "";

  const prompt = `Você é um especialista em retenção de YouTube Shorts, TikTok, Kwai e Instagram Reels (formato vertical 9:16).
Sua missão é criar um roteiro estruturado em 6 blocos, títulos focados em busca e utilidade prática, comentário fixado e legenda para o seguinte produto:

- Nome Oficial: "${name}"
- Categoria: ${cat}
- Formato solicitado: ${formatSpec.label} (~${formatSpec.seconds}s, entre ${formatSpec.minWords} e ${formatSpec.maxWords} palavras no total)
- Estilo narrativo: ${styleSpec.label} — ${styleSpec.guidance}
- Dados reais verificados do anúncio: ${verifiedProof || "Nenhum número de avaliações/vendas informado (NÃO invente números nem diga 'milhares de avaliações')"}
${isFlashDeal ? "- Origem Especial: OFERTA RELÂMPAGO DA SHOPEE (expira hoje)" : ""}
${product.maskedUrl ? `- Link Oficial Mascarado do Produto: ${product.maskedUrl}` : ""}
${product.description ? `- Detalhes do item: ${product.description.slice(0, 300)}` : ""}
${flashDealRule}
REGRAS DE OURO PARA ALTA RETENÇÃO E CONFIABILIDADE:
1. PROIBIDO inventar números, descontos, promessas milagrosas ou avaliações não confirmadas nos dados acima.
2. PROIBIDO falar valor em reais (R$) no roteiro falado! O preço fica apenas no link atualizado.
3. ESTRUTURA EM 6 BLOCOS ("blocks") QUE JUNTOS FORMAM A NARRAÇÃO ("script"):
   - "hook": Gancho IMEDIATO no primeiro segundo (0–2s, máximo 14 palavras) mostrando o produto em uso ou resolvendo o problema real na hora. PROIBIDO usar introduções lentas ou genéricas ("Fala pessoal", "Hoje eu vou mostrar", "Se você acompanha...", "Olha esse achadinho", "Cansado de...?", "Você sabia...?").
   - "problem": Apresentação breve e direta do problema real do cotidiano.
   - "demonstration": Demonstração prática de como o produto funciona.
   - "benefits": Benefícios reais e verificáveis baseados apenas nos dados informados.
   - "cta": Chamada para ação natural direcionando ao link no 1º comentário fixado / site / bio.
   - "closing": Encerramento curto com chamada rápida e natural para inscrição no canal (ex.: "Quer ver mais achadinhos todo dia? Já se inscreve no canal!").
4. O texto será lido por uma voz neural com música suave de fundo. NÃO use emojis, nem marcações como [música] ou [vídeo], e prefira português natural sem anglicismos difíceis.
5. GANCHO VISUAL DE TELA ("hookLabel") — ATÉ 24 CARACTERES SEM EMOJI em CAIXA ALTA focado na ação ou resultado imediato (ex.: "SECA SEM ODOR NA HORA", "RESOLVE EM SEGUNDOS", "TRANSFORMA NA HORA"), nunca rótulos genéricos.
6. "promoAdTitle" (até 45 chars, sem hashtags/emojis) e "promoAdText" (até 85 chars).
7. "pinnedComment" com o link oficial (${product.maskedUrl || "link na bio"}).
8. "viralTitles" (3 títulos claros com nome do produto + utilidade), "caption", "hashtags" e "tags" (10 a 14 termos sem "#").

Retorne estritamente um JSON no seguinte formato:
{
  "blocks": {
    "hook": "1. Gancho inicial...",
    "problem": "2. Problema...",
    "demonstration": "3. Demonstração...",
    "benefits": "4. Benefícios reais...",
    "cta": "5. Chamada para ação...",
    "closing": "6. Encerramento..."
  },
  "script": "texto corrido unindo os 6 blocos sem mencionar preço...",
  "caption": "texto da legenda...",
  "shortName": "nome curto do produto (máx 4 palavras)",
  "hookLabel": "GANCHO VISUAL CURTO",
  "promoAdTitle": "Título curto para promoção até 45 chars",
  "promoAdText": "Texto curto focado no benefício e clique",
  "pinnedComment": "comentário fixado pronto para copiar...",
  "viralTitles": ["Título 1", "Título 2", "Título 3"],
  "hashtags": ["#achadinhos", "#shopee", "#dicas", "#comprinhas", "#viral"],
  "tags": ["nome do produto", "nome do produto shopee", "achadinhos da shopee", "vale a pena"]
}`;

  try {
    const models = ["gemini-2.5-flash", "gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
    let lastError: unknown = null;

    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.75,
            },
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Gemini status ${res.status}: ${errText}`);
        }

        const data = await res.json();
        const rawContent = data.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!rawContent) {
          throw new Error("Gemini retornou conteúdo vazio");
        }

        const parsed = JSON.parse(rawContent);
        const fb = fallbackScript(product);

        const rawBlocks = parsed.blocks && typeof parsed.blocks === "object" ? parsed.blocks : {};
        const blocks: ScriptBlocks = {
          hook: typeof rawBlocks.hook === "string" && rawBlocks.hook.trim() ? rawBlocks.hook.trim() : fb.blocks.hook,
          problem: typeof rawBlocks.problem === "string" && rawBlocks.problem.trim() ? rawBlocks.problem.trim() : fb.blocks.problem,
          demonstration:
            typeof rawBlocks.demonstration === "string" && rawBlocks.demonstration.trim()
              ? rawBlocks.demonstration.trim()
              : fb.blocks.demonstration,
          benefits:
            typeof rawBlocks.benefits === "string" && rawBlocks.benefits.trim()
              ? rawBlocks.benefits.trim()
              : fb.blocks.benefits,
          cta: typeof rawBlocks.cta === "string" && rawBlocks.cta.trim() ? rawBlocks.cta.trim() : fb.blocks.cta,
          closing:
            typeof rawBlocks.closing === "string" && rawBlocks.closing.trim()
              ? rawBlocks.closing.trim()
              : fb.blocks.closing,
        };

        const resolvedScript =
          typeof parsed.script === "string" && parsed.script.trim()
            ? parsed.script.trim()
            : composeScriptFromBlocks(blocks);

        if (resolvedScript && parsed.caption) {
          const targetLink = product.maskedUrl || DEFAULT_SITE_URL;
          const defaultPinned = `🔥 LINK OFICIAL COM PREÇO ATUALIZADO:\n👉 ${targetLink}\n\n📦 Confira cupons e condições disponíveis hoje na Shopee!\n💬 Comente "QUERO" para receber novas seleções em primeira mão!`;

          const defaultTitles = [
            `${parsed.shortName || name.slice(0, 35)} da Shopee na Prática — Veja Como Funciona!`,
            `🔥 ${parsed.shortName || name.slice(0, 35)}: Solução Prática Para ${cat}!`,
            `⚡ Analisando ${parsed.shortName || name.slice(0, 35)} da Shopee — Vale a Pena?`,
          ];

          const resolvedHashtags =
            Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0
              ? parsed.hashtags
              : ["#achadinhos", "#shopee", "#achadinhosshopee", "#viral", "#foryou"];

          const resolvedTags = generateShortsVideoTags({
            productName: name,
            categoryName: cat,
            extraTags: [
              ...(Array.isArray(parsed.tags) ? parsed.tags : []),
              ...resolvedHashtags,
            ],
          });

          const promoFallback = buildPromoAdCopy({
            titleOrProduct: parsed.shortName || name.slice(0, 35),
            siteUrl: DEFAULT_SITE_URL,
          });
          const hookLabel =
            typeof parsed.hookLabel === "string" && parsed.hookLabel.trim()
              ? parsed.hookLabel.trim().toUpperCase().slice(0, 26)
              : styleSpec.hookDefault;

          return {
            script: resolvedScript,
            caption: parsed.caption.trim(),
            shortName: (parsed.shortName || name.slice(0, 35)).trim(),
            hookLabel,
            promoAdTitle:
              typeof parsed.promoAdTitle === "string" && parsed.promoAdTitle.trim()
                ? parsed.promoAdTitle.trim().slice(0, 50)
                : promoFallback.promoAdTitle,
            promoAdText:
              typeof parsed.promoAdText === "string" && parsed.promoAdText.trim()
                ? parsed.promoAdText.trim().slice(0, 110)
                : promoFallback.promoAdText,
            pinnedComment: (parsed.pinnedComment || defaultPinned).trim(),
            viralTitles:
              Array.isArray(parsed.viralTitles) && parsed.viralTitles.length > 0
                ? parsed.viralTitles
                : defaultTitles,
            hashtags: resolvedHashtags,
            tags: resolvedTags,
            provider: "gemini",
            blocks,
            formatType,
            style,
            targetDurationSeconds: formatSpec.seconds,
          };
        }
      } catch (err: unknown) {
        lastError = err;
        console.warn(`[Gemini] Falha com modelo ${model}:`, err instanceof Error ? err.message : String(err));
      }
    }

    console.warn(
      "[Gemini] Todos os modelos falharam. Usando fallback.",
      lastError instanceof Error ? lastError.message : String(lastError)
    );
    return fallbackScript(product);
  } catch (globalErr: unknown) {
    console.error("[Gemini Global Err]", globalErr);
    return fallbackScript(product);
  }
}
