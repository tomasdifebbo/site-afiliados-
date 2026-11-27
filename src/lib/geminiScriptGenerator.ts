/**
 * Gerador de Roteiro e Legenda Humanizados com Inteligência Artificial Google Gemini
 * Especializado em vídeos virais de achadinhos para Kwai, TikTok, Instagram Reels e YouTube Shorts (9:16)
 */

export interface GeneratedScriptResult {
  script: string;
  caption: string;
  shortName: string;
  pinnedComment: string;
  viralTitles: string[];
  hashtags: string[];
  provider: "gemini" | "fallback";
}

export interface ScriptProductInput {
  name: string;
  price?: number | null;
  categoryName?: string | null;
  description?: string | null;
  apiKey?: string;
  maskedUrl?: string | null;
}

// ── Fallback Heurístico Local de Alta Conversão ──────────────────────────────
function fallbackScript(product: ScriptProductInput): GeneratedScriptResult {
  const name = product.name.trim();
  const cat = product.categoryName || "achadinhos";
  const priceFormatted = product.price
    ? `R$ ${product.price.toFixed(2).replace(".", ",")}`
    : "o preço promocional da semana";

  const shortName = name
    .replace(/^(kit \d+x?|par de|jogo de|mini|super)\s+/i, "")
    .split(/[-,|]/)[0]
    .trim()
    .slice(0, 45);

  const hooks = [
    `Olha na prática o que o ${shortName} faz em poucos segundos:`,
    `Veja como o ${shortName} resolve isso na hora e sem esforço:`,
    `Repara na praticidade do ${shortName} funcionando no dia a dia:`,
    `Se você busca rapidez e praticidade em ${cat}, olha o ${shortName} em ação:`,
  ];
  const hook = hooks[Math.floor(Math.random() * hooks.length)];

  const script = `${hook} Ele já vem pronto pro uso, entrega resultado imediato e facilita demais a rotina. Na Shopee são milhares de avaliações 5 estrelas de quem já testou. Quer conferir o preço atualizado e garantir com cupom? Comenta "QUERO" ou acessa o link oficial no primeiro comentário fixado e na bio!`;

  const targetLink = product.maskedUrl || "https://achadinhosdodia.com.br";

  const caption = `🔥 ${shortName.toUpperCase()} NA PRÁTICA!
✨ Solução rápida e super prática para ${cat}
⭐ Milhares de avaliações 5 estrelas na Shopee!
💸 Confira o preço atualizado e cupons no link oficial:
👉 ${targetLink}

💬 Comente "QUERO" para receber o link direto!
⚠️ Indicação oficial de afiliado. Preços e estoque podem variar a qualquer momento.

#achadinhos #shopee #achadinhosshopee #comprinhas #dicasparacasa #utilidades #review #viral #foryou`;

  const pinnedComment = `🔥 LINK OFICIAL COM PREÇO ATUALIZADO E CUPOM:
👉 ${targetLink}

📦 Confira as fotos reais dos compradores e o valor promocional de hoje na Shopee!
💬 Comente "QUERO" para receber novos achadinhos em primeira mão!`;

  const viralTitles = [
    `${shortName} da Shopee na Prática — Veja Como Funciona! #shopee #dicas`,
    `🔥 ${shortName}: Solução Prática Que Facilita o Dia a Dia! #achadinhos`,
    `⚡ Testando o ${shortName} da Shopee — Vale a Pena? #review #shopee`,
  ];

  const hashtags = [
    "#achadinhos",
    "#shopee",
    "#achadinhosshopee",
    "#comprinhas",
    "#dicasparacasa",
    "#utilidades",
    "#viral",
    "#foryou",
  ];

  return {
    script,
    caption,
    shortName,
    pinnedComment,
    viralTitles,
    hashtags,
    provider: "fallback",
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
  const priceFormatted = product.price
    ? `R$ ${product.price.toFixed(2).replace(".", ",")}`
    : "um preço super acessível";

  const prompt = `Você é um especialista em retenção de YouTube Shorts, TikTok, Kwai e Instagram Reels (formato vertical 9:16).
Sua missão é criar o roteiro, títulos focados em busca e utilidade prática, comentário fixado e legenda para o seguinte produto:

- Nome Oficial: "${name}"
- Categoria: ${cat}
${product.maskedUrl ? `- Link Oficial Mascarado do Produto: ${product.maskedUrl}` : ""}
${product.description ? `- Detalhes do item: ${product.description.slice(0, 300)}` : ""}

REGRAS DE OURO PARA ALTA RETENÇÃO NO FEED DOS SHORTS:
1. ROTEIRO ("script") — IMPACTO NO SEGUNDO ZERO E SEM PREÇO FALADO (MÁXIMO 15 A 20 SEGUNDOS):
   - Duração falada: Entre 40 e 55 palavras no máximo.
   - PROIBIDO falar valor em reais (R$) no roteiro falado! O preço não deve aparecer nem ser dito no vídeo, apenas direcione de forma discreta para conferir o valor atualizado no link.
   - 0-2 segundos (IMPACTO VISUAL E AÇÃO IMEDIATA): NUNCA comece anunciando preço nem com perguntas clichês ("Cansado de...?", "Você sabia...?"). Comece descrevendo o RESULTADO IMEDIATO e a AÇÃO PRÁTICA do produto funcionando! (Exemplos: "Olha a facilidade que esse mini espremedor tira o suco na hora sem esforço!", "Repara como essa seladora fecha qualquer embalagem em três segundos!", "Veja o que essa escova elétrica faz com a sujeira difícil em segundos!").
   - 3-13 segundos (SOLUÇÃO PRÁTICA E BENEFÍCIOS): Mostre de forma leve e descontraída o que o produto faz na prática e por que facilita a rotina, citando que tem ótima avaliação na Shopee.
   - 14-18 segundos (CHAMADA DISCRETA PARA O LINK): Convide de forma natural para conferir o preço atualizado e os detalhes no link do primeiro comentário fixado ou na bio.
   - O texto será lido por uma voz neural com música suave de fundo. NÃO use emojis, nem marcações como [música] ou [vídeo], e EVITE anglicismos difíceis de pronunciar (prefira palavras em português natural, ex.: use "acabamento" ou "visual" em vez de "design", "entrada" em vez de "hall", "quarto" em vez de "closet").

2. COMENTÁRIO FIXADO ("pinnedComment"):
   - Deve conter o link mascarado oficial (${product.maskedUrl || "link na bio"}), convidando para conferir o preço atualizado e cupons disponíveis na Shopee.

3. 3 TÍTULOS FOCADOS NO QUE O PRODUTO FAZ ("viralTitles"):
   - Em vez de clickbait genérico ou preço, mencione diretamente o NOME DO PRODUTO + A SOLUÇÃO PRÁTICA que ele entrega (ex.: "Mini Espremedor Elétrico Portátil da Shopee — Suco na Hora Sem Esforço! #cozinha #shopee"), facilitando que as pessoas encontrem o vídeo pela pesquisa do YouTube e entendam o tema logo no feed.

4. LEGENDA DE ALTO ALCANCE ("caption"):
   - Legenda completa com benefícios práticos, link oficial mascarado e aviso legal de afiliado (os preços podem variar).

Retorne estritamente um JSON no seguinte formato:
{
  "script": "texto da narração sem mencionar preço...",
  "caption": "texto da legenda...",
  "shortName": "nome curto do produto (máx 4 palavras)",
  "pinnedComment": "comentário fixado pronto para copiar...",
  "viralTitles": ["Título focado na função 1", "Título focado na função 2", "Título focado na função 3"],
  "hashtags": ["#achadinhos", "#shopee", "#dicas", "#comprinhas", "#viral"]
}`;

  try {
    // Modelos Gemini suportados em ordem de preferência
    const models = ["gemini-2.5-flash", "gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
    let lastError: any = null;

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
              temperature: 0.8,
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

        if (parsed.script && parsed.caption) {
          const targetLink = product.maskedUrl || "https://achadinhosdodia.com.br";
          const defaultPinned = `🔥 LINK OFICIAL COM DESCONTO DO VÍDEO:\n👉 ${targetLink}\n\n📦 Cupons de Frete Grátis e Desconto ativos hoje na Shopee!\n💬 Comente "QUERO" para receber novas promoções em primeira mão!`;

          const defaultTitles = [
            `${parsed.shortName || name.slice(0, 35)} da Shopee na Prática — Veja Como Funciona!`,
            `🔥 ${parsed.shortName || name.slice(0, 35)}: Solução Prática Para ${cat}!`,
            `⚡ Testando ${parsed.shortName || name.slice(0, 35)} da Shopee — Vale a Pena?`,
          ];

          return {
            script: parsed.script.trim(),
            caption: parsed.caption.trim(),
            shortName: (parsed.shortName || name.slice(0, 35)).trim(),
            pinnedComment: (parsed.pinnedComment || defaultPinned).trim(),
            viralTitles: Array.isArray(parsed.viralTitles) && parsed.viralTitles.length > 0
              ? parsed.viralTitles
              : defaultTitles,
            hashtags: Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0
              ? parsed.hashtags
              : ["#achadinhos", "#shopee", "#achadinhosshopee", "#viral", "#foryou"],
            provider: "gemini",
          };
        }
      } catch (err: any) {
        lastError = err;
        console.warn(`[Gemini] Falha com modelo ${model}:`, err.message);
      }
    }

    console.warn("[Gemini] Todos os modelos falharam. Usando fallback.", lastError?.message);
    return fallbackScript(product);
  } catch (globalErr: any) {
    console.error("[Gemini Global Err]", globalErr);
    return fallbackScript(product);
  }
}
