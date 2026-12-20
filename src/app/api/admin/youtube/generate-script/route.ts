import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { searchProductOffers } from "@/lib/shopee";
import { identifyProductsFromYouTubeVideo } from "@/lib/youtubeBlogSync";
import { generateTechZoneScriptWithGemini } from "@/lib/geminiTechZoneScript";
import {
  buildCleanYouTubeTitle,
  clampVideoProductCount,
  DEFAULT_SITE_URL,
  generateHighCtrTitles,
  generatePinnedComment,
} from "@/lib/youtubeVideoConfig";
import { getMostClickedProducts, normalizeClickDays } from "@/lib/mostClickedProducts";
import { getTechZoneShopeeProducts } from "@/lib/techzoneProducts";
import {
  deduplicateProductsByTitle,
  filterProductsForCategory,
  filterProductsForSearchQuery,
  getExpandedSearchQueriesForTerm,
  inferCategoryFromQuery,
  normalizeCategoryText,
} from "@/lib/categoryRelevance";

export const GENRE_CONFIGS: Record<string, { label: string; theme: string; keywords: string; categoryKeywords: string[] }> = {
  natal: {
    label: "Natal & Decoração Festiva",
    theme: "Achadinhos de Natal e Decoração Festiva",
    keywords: "pisca pisca arvore natal",
    categoryKeywords: ["natal", "decoracao", "casa", "iluminacao"],
  },
  cozinha: {
    label: "Casa & Cozinha Prática",
    theme: "Cozinha Prática & Utensílios Inteligentes",
    keywords: "utilidades cozinha praticas",
    categoryKeywords: ["cozinha", "casa", "panela", "pote"],
  },
  tecnologia: {
    label: "Tecnologia & Gadgets Inteligentes",
    theme: "Tecnologia Inovadora & Gadgets Inteligentes",
    keywords: "gadgets tecnologia inovadores",
    categoryKeywords: ["eletronico", "tecnologia", "celular", "fone"],
  },
  organizacao: {
    label: "Organização & Casa",
    theme: "Organização e Praticidade para Casa",
    keywords: "organizacao casa praticidade",
    categoryKeywords: ["casa", "organiz", "limpeza"],
  },
  beleza: {
    label: "Beleza & Cuidados Pessoais",
    theme: "Beleza, Skincare e Cuidados Pessoais",
    keywords: "skincare beleza maquiagem",
    categoryKeywords: ["beleza", "maquiagem", "cuidado"],
  },
  moda: {
    label: "Moda & Calçados em Alta",
    theme: "Moda, Calçados e Acessórios",
    keywords: "calcados tenis moda acessorios",
    categoryKeywords: ["moda", "calcado", "tenis"],
  },
  infantil: {
    label: "Infantil & Brinquedos Criativos",
    theme: "Achadinhos Infantis e Brinquedos Criativos",
    keywords: "brinquedo educativo infantil",
    categoryKeywords: ["infantil", "brinquedo", "bebe"],
  },
  ferramentas: {
    label: "Ferramentas & Automotivo",
    theme: "Ferramentas Úteis e Acessórios Automotivos",
    keywords: "furadeira parafusadeira kit ferramentas",
    categoryKeywords: ["ferramenta", "auto", "carro"],
  },
  fitness: {
    label: "Fitness, Treino & Saúde",
    theme: "Fitness, Treino e Vida Saudável",
    keywords: "fitness treino academia saude",
    categoryKeywords: ["fitness", "saude", "esporte"],
  },
  techzone: {
    label: "Produtos TechZone — Invenções & Gadgets Virais",
    theme: "Invenções e Gadgets Incríveis Estilo TechZone",
    keywords: "mini bomba de ar portatil",
    categoryKeywords: ["gadget", "tecnologia", "eletronico", "casa"],
  },
};

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const {
      postId,
      categoryId,
      youtubeUrl,
      flashDeals,
      genre = "smart",
      searchQuery,
      source = "auto",
      days: rawDays,
      siteUrl = DEFAULT_SITE_URL,
      productCount: rawProductCount,
      apiKey,
    } = body;

    const targetCount = clampVideoProductCount(rawProductCount);
    let title = "";
    let products: any[] = [];
    let theme = "";

    // Determina o gênero unificado da seleção
    let selectedGenreKey = genre;
    if (!selectedGenreKey || selectedGenreKey === "smart" || selectedGenreKey === "auto") {
      // Alterna entre os nichos de maior conversão para que cada vídeo tenha 1 gênero único e consistente
      const topKeys = ["cozinha", "tecnologia", "organizacao", "beleza"];
      selectedGenreKey = topKeys[Math.floor(Date.now() / (1000 * 60 * 60 * 2)) % topKeys.length];
    }

    const genreConfig = GENRE_CONFIGS[selectedGenreKey] || GENRE_CONFIGS.cozinha;
    const activeTheme = searchQuery?.trim() || genreConfig.theme;
    const targetKeywords = searchQuery?.trim() || (flashDeals ? `${genreConfig.keywords} oferta relampago` : genreConfig.keywords);

    if (source === "most_clicked") {
      const clickDays = normalizeClickDays(rawDays);
      const periodLabel = clickDays > 0 ? `dos Últimos ${clickDays} Dias` : "de Todos os Tempos";
      const clickedData = await getMostClickedProducts({
        days: clickDays,
        limit: targetCount,
        padToLimit: true,
      });
      theme = `Achadinhos Mais Clicados ${periodLabel}`;
      title = buildCleanYouTubeTitle({
        count: clickedData.products.length,
        variant: "most_clicked",
        periodLabel,
      });
      products = clickedData.products;
    } else if (youtubeUrl) {
      const ytData = await identifyProductsFromYouTubeVideo(youtubeUrl);
      const ytCount = Math.min(targetCount, ytData.products.length || targetCount);
      title = /^\d+/.test(ytData.title) ? ytData.title : `${ytCount} Achadinhos da Shopee — ${ytData.title.slice(0, 50)}`;
      theme = ytData.title;
      products = ytData.products.slice(0, targetCount);
    } else if (postId) {
      const post = await prisma.post.findUnique({ where: { id: postId } });
      if (!post) return NextResponse.json({ error: "Post não encontrado" }, { status: 404 });
      title = post.title;
      const slugMatches = [...post.content.matchAll(/href="\/go\/([^"?]+)/g)];
      const slugs = [...new Set(slugMatches.map((m) => m[1]))];
      if (slugs.length > 0) {
        const postProducts = await prisma.product.findMany({
          where: { slug: { in: slugs } },
          include: { category: true },
          take: Math.max(30, targetCount * 2),
        });
        products = selectDiverseProducts(postProducts, targetCount);
      }
    } else if (categoryId) {
      const category = await prisma.category.findUnique({ where: { id: categoryId } });
      if (!category) return NextResponse.json({ error: "Categoria não encontrada" }, { status: 404 });
      theme = category.name;
      title = buildCleanYouTubeTitle({
        count: targetCount,
        theme: category.name,
        variant: "category",
      });
      const catProducts = await prisma.product.findMany({
        where: { categoryId, ratingStar: { gte: 4 }, price: { gt: 0 } },
        include: { category: true },
        orderBy: { sales: "desc" },
        take: Math.max(45, targetCount * 3),
      });
      products = selectDiverseProducts(catProducts, targetCount);
    } else {
      const trimmedSearch = searchQuery?.trim() || "";
      const inferredCategory = trimmedSearch ? inferCategoryFromQuery(trimmedSearch) : selectedGenreKey;
      const effectiveCategoryName = trimmedSearch
        ? inferredCategory && GENRE_CONFIGS[inferredCategory]
          ? GENRE_CONFIGS[inferredCategory].label
          : trimmedSearch
        : genreConfig.label;

      // 🚀 FONTE AUTOMÁTICA OU OFERTAS RELÂMPAGO INTEGRADA COM BUSCA AO VIVO NA SHOPEE
      // Garante produtos em tempo real do MESMO GÊNERO com links de afiliados oficiais
      if (flashDeals) {
        title = buildCleanYouTubeTitle({
          count: targetCount,
          theme: genreConfig.label,
          variant: "flash",
        });
        theme = `Ofertas Relâmpago — ${genreConfig.label}`;
      } else if (trimmedSearch) {
        title = buildCleanYouTubeTitle({
          count: targetCount,
          theme: trimmedSearch,
          variant: "search",
        });
        theme = trimmedSearch;
      } else {
        title = buildCleanYouTubeTitle({
          count: targetCount,
          theme: genreConfig.label,
          variant: "default",
        });
        theme = genreConfig.theme;
      }

      const mapLiveNode = (node: any) => {
        const priceNum = parseFloat(node.price) || 0;
        const originalPriceNum = node.priceMax ? parseFloat(node.priceMax) : null;
        const discount =
          node.priceDiscountRate ||
          (originalPriceNum && originalPriceNum > priceNum
            ? Math.round((1 - priceNum / originalPriceNum) * 100)
            : null);

        return {
          id: String(node.itemId),
          itemId: String(node.itemId),
          shopId: String(node.shopId),
          name: node.productName,
          price: priceNum,
          originalPrice: originalPriceNum,
          discountRate: discount,
          imageUrl: node.imageUrl,
          affiliateLink: node.offerLink || node.productLink,
          sales: node.sales || 0,
          ratingStar: parseFloat(node.ratingStar) || 4.8,
          categoryName: effectiveCategoryName,
          slug: node.productName
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 40),
        };
      };

      // 1. Tenta buscar ao vivo na Shopee via Live Search API (com expansão inteligente e filtro estrito)
      try {
        // Quando o gênero selecionado é "techzone" (sem busca manual), puxa direto os produtos reais localizados nos vídeos do @techzone3887!
        if (!trimmedSearch && selectedGenreKey === "techzone") {
          try {
            const tz = await getTechZoneShopeeProducts({
              maxVideos: 6,
              maxProductsPerVideo: 4,
            });
            if (tz.nodes.length > 0) {
              const mappedTz = tz.nodes.map(mapLiveNode);
              products = selectDiverseProducts(deduplicateProductsByTitle(mappedTz), targetCount);
            }
          } catch (tzErr: any) {
            console.warn("[generate-script] Falha ao buscar produtos do canal TechZone:", tzErr?.message);
          }
        }

        const searchQueriesToRun =
          products.length >= targetCount
            ? []
            : trimmedSearch
            ? getExpandedSearchQueriesForTerm(trimmedSearch, inferredCategory).slice(0, 4)
            : selectedGenreKey === "ferramentas"
            ? getExpandedSearchQueriesForTerm("furadeira parafusadeira", "ferramentas").slice(0, 4)
            : selectedGenreKey === "techzone"
            ? getExpandedSearchQueriesForTerm("produtos techzone", "techzone").slice(0, 4)
            : [targetKeywords];

        const perQueryLimit =
          searchQueriesToRun.length > 1
            ? Math.min(30, Math.max(15, targetCount * 2))
            : Math.min(50, Math.max(35, targetCount * 3));

        const filteredBatches: any[][] = [];
        const rawFallbackPool: any[] = [];

        for (const kw of searchQueriesToRun) {
          try {
            const page1 = await searchProductOffers({
              keyword: kw,
              sortType: 2, // mais vendidos
              page: 1,
              limit: perQueryLimit,
            });

            let batchNodes = [...(page1.nodes || [])];
            if (searchQueriesToRun.length === 1 && targetCount > 12 && page1.pageInfo?.hasNextPage) {
              const page2 = await searchProductOffers({
                keyword: kw,
                sortType: 2,
                page: 2,
                limit: 40,
              }).catch(() => ({ nodes: [] as typeof batchNodes }));
              batchNodes = [...batchNodes, ...(page2.nodes || [])];
            }

            if (flashDeals) {
              const withDiscount = batchNodes.filter((n) => (n.priceDiscountRate || 0) >= 15);
              if (withDiscount.length >= Math.min(6, targetCount)) {
                batchNodes = withDiscount;
              }
            }

            const mappedBatch = batchNodes.map(mapLiveNode);
            rawFallbackPool.push(...mappedBatch);

            const filteredBatch = trimmedSearch
              ? filterProductsForSearchQuery(trimmedSearch, mappedBatch)
              : filterProductsForCategory(selectedGenreKey, mappedBatch);

            if (filteredBatch.length > 0) {
              filteredBatches.push(filteredBatch);
            }
          } catch (innerErr: any) {
            console.warn(`[generate-script] Live Shopee falhou para "${kw}":`, innerErr?.message);
          }
        }

        // Intercala (round-robin) os lotes quando há múltiplas queries (ex.: kits + furadeiras + esmerilhadeiras + chaves)
        const interleaved: any[] = [];
        const maxLen = filteredBatches.reduce((acc, b) => Math.max(acc, b.length), 0);
        for (let idx = 0; idx < maxLen; idx++) {
          for (const batch of filteredBatches) {
            if (batch[idx]) interleaved.push(batch[idx]);
          }
        }

        const dedupedFiltered = deduplicateProductsByTitle([...products, ...interleaved]);
        if (dedupedFiltered.length >= Math.min(3, targetCount)) {
          products = selectDiverseProducts(dedupedFiltered, targetCount);
        } else if (!trimmedSearch && rawFallbackPool.length >= Math.min(5, targetCount)) {
          products = selectDiverseProducts(deduplicateProductsByTitle([...products, ...rawFallbackPool]), targetCount);
        }
      } catch (shopeeErr: any) {
        console.warn("Aviso: Live Shopee Search indisponível, usando banco local:", shopeeErr.message);
      }

      // 2. Se a Live Search da Shopee retornou menos que targetCount, completa/busca no banco local
      if (products.length < targetCount) {
        if (trimmedSearch) {
          const searchTokens = normalizeCategoryText(trimmedSearch)
            .split(" ")
            .filter((w) => w.length >= 3 && !["kit", "kits", "para", "com", "sem", "dos", "das", "jogo"].includes(w));
          const extraToolTokens =
            inferredCategory === "ferramentas"
              ? ["furadeira", "parafusadeira", "esmerilhadeira", "ferramenta", "chave", "maleta"]
              : [];
          const allDbTokens = Array.from(new Set([...searchTokens, ...extraToolTokens]));

          if (allDbTokens.length > 0) {
            const localCandidates = await prisma.product.findMany({
              where: {
                price: { gt: 0 },
                OR: allDbTokens.map((t) => ({ name: { contains: t } })),
              },
              include: { category: true },
              orderBy: [{ sales: "desc" }, { ratingStar: "desc" }],
              take: Math.max(60, targetCount * 4),
            });

            const filteredLocal = filterProductsForSearchQuery(trimmedSearch, localCandidates);
            const mergedCandidates = deduplicateProductsByTitle([...products, ...filteredLocal]);
            products = selectDiverseProducts(mergedCandidates, targetCount);
          }
        } else {
          const categoryFilters = genreConfig.categoryKeywords.map((kw) => ({
            name: { contains: kw },
          }));

          const matchingCats = await prisma.category.findMany({
            where: { OR: categoryFilters },
            select: { id: true },
          });

          const catIds = matchingCats.map((c) => c.id);
          const whereClause: any = { price: { gt: 0 } };
          if (catIds.length > 0) {
            whereClause.categoryId = { in: catIds };
          }
          if (flashDeals) {
            whereClause.discountRate = { gte: 15 };
          } else {
            whereClause.ratingStar = { gte: 4 };
          }

          const localCandidates = await prisma.product.findMany({
            where: whereClause,
            include: { category: true },
            orderBy: flashDeals ? [{ discountRate: "desc" }, { sales: "desc" }] : [{ sales: "desc" }],
            take: Math.max(60, targetCount * 4),
          });

          const filteredLocal = filterProductsForCategory(selectedGenreKey, localCandidates);
          const mergedCandidates = deduplicateProductsByTitle([
            ...products,
            ...(filteredLocal.length > 0 ? filteredLocal : localCandidates),
          ]);
          products = selectDiverseProducts(mergedCandidates, targetCount);
        }
      }
    }

    if (products.length === 0) {
      return NextResponse.json({ error: "Nenhum produto encontrado." }, { status: 404 });
    }

    // ── Inteligência Gemini AI Estilo TechZone ──
    const techZoneScript = await generateTechZoneScriptWithGemini({
      products,
      theme: theme || title,
      siteUrl,
      apiKey,
    });

    // Hidrata vídeos já salvos no banco (Product.videoUrl) para evitar extração duplicada
    const itemIds = products.map((p) => (p.itemId ? String(p.itemId) : null)).filter(Boolean) as string[];
    const savedVideoMap = new Map<string, string>();
    if (itemIds.length > 0) {
      const dbWithVideos = await prisma.product
        .findMany({
          where: { itemId: { in: itemIds }, videoUrl: { not: null } },
          select: { itemId: true, videoUrl: true },
        })
        .catch(() => []);
      for (const row of dbWithVideos) {
        if (row.itemId && row.videoUrl) savedVideoMap.set(row.itemId, row.videoUrl);
      }
    }

    const hydratedProducts = products.map((p) => {
      const savedVid = p.videoUrl || p.sellerVideoUrl || (p.itemId ? savedVideoMap.get(String(p.itemId)) : null) || null;
      return {
        id: p.id,
        itemId: p.itemId ? String(p.itemId) : undefined,
        shopId: p.shopId ? String(p.shopId) : undefined,
        slug: p.slug,
        categoryId: p.categoryId || (p as any).category?.id || null,
        categoryName: p.categoryName || (p as any).category?.name || "Achadinhos",
        name: p.name,
        price: p.price,
        ratingStar: p.ratingStar,
        sales: p.sales,
        discountRate: p.discountRate,
        discount: p.discountRate ?? p.discount ?? null,
        imageUrl: p.imageUrl,
        videoUrl: savedVid,
        sellerVideoUrl: savedVid,
        clicks: typeof p.clicks === "number" ? p.clicks : undefined,
        link: p.affiliateLink || `${siteUrl}/go/${p.slug}?origin=youtube_dark`,
        affiliateLink: p.affiliateLink || `${siteUrl}/go/${p.slug}?origin=youtube_dark`,
      };
    });

    const fullScript = techZoneScript.formattedFullScript;
    const youtubeDescription = generateDescription({ title, products: hydratedProducts, siteUrl });
    const thumbnailSuggestion = generateThumbnailGuide(hydratedProducts);
    const tags = generateTags(hydratedProducts, theme);
    const viralTitles = generateHighCtrTitles({ theme: theme || title, products: hydratedProducts });
    const pinnedComment = generatePinnedComment({ theme: theme || title, siteUrl, products: hydratedProducts });

    return NextResponse.json({
      title,
      viralTitles,
      pinnedComment,
      productCount: hydratedProducts.length,
      fullScript,
      techZoneData: {
        introNarration: techZoneScript.introNarration,
        outroNarration: techZoneScript.outroNarration,
        championProductIndex: techZoneScript.championProductIndex,
        items: techZoneScript.items,
      },
      youtubeDescription,
      thumbnailSuggestion,
      tags,
      products: hydratedProducts,
    });
  } catch (err: any) {
    console.error("Erro ao gerar roteiro:", err);
    return NextResponse.json({ error: err.message || "Erro interno" }, { status: 500 });
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function selectDiverseProducts(candidates: any[], targetCount = 10): any[] {
  const selected: any[] = [];
  const seenKeywords = new Set<string>();
  const categoryCount = new Map<string, number>();

  function getRoots(name: string): string[] {
    const stopwords = new Set([
      "para", "com", "sem", "kit", "unid", "unidades", "pecas", "peça",
      "pote", "potes", "jogo", "mini", "novo", "nova", "alta", "super",
      "promocao", "oferta", "shopee", "envio", "pronta", "entrega", "frete",
      "gratis", "preto", "branco", "rosa", "azul", "original", "todos", "mais"
    ]);
    return name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !stopwords.has(w));
  }

  for (const prod of candidates) {
    if (selected.length >= targetCount) break;
    const catId = prod.categoryId || "general";
    const currentCatCount = categoryCount.get(catId) || 0;
    // Evita encher o vídeo com produtos da mesma categoria quando há alternativas
    if (currentCatCount >= 2 && candidates.length > 20) {
      continue;
    }

    const roots = getRoots(prod.name);
    // Evita produtos quase idênticos (ex: 2 relógios infantis, 2 luminárias solares, 2 ganchos)
    const isDuplicateConcept = roots.slice(0, 3).some((r) => seenKeywords.has(r));
    if (isDuplicateConcept && candidates.length > 20) {
      continue;
    }

    selected.push(prod);
    categoryCount.set(catId, currentCatCount + 1);
    roots.forEach((r) => seenKeywords.add(r));
  }

  // Se faltar para fechar 10, completa com os melhores restantes não adicionados
  if (selected.length < targetCount) {
    for (const prod of candidates) {
      if (selected.length >= targetCount) break;
      if (!selected.some((p) => p.id === prod.id)) {
        selected.push(prod);
      }
    }
  }

  return selected.slice(0, targetCount);
}

function fmt(price: number | null) {
  if (!price) return "preço interessante";
  return `R$ ${price.toFixed(2).replace(".", ",")}`;
}

function fmtSales(sales: number | null) {
  if (!sales) return "boas vendas";
  if (sales >= 1000) return `mais de ${Math.floor(sales / 1000) * 1000} vendas`;
  return `mais de ${sales} vendas`;
}

// Unique, contextual product intros — Human & Conversational (Prompt Mestre)
const SITUATIONAL_HOOKS = [
  (name: string) => `Pra começar, sabe aquela praticidade que todo mundo procura na rotina? É exatamente o que você encontra no ${shortName(name)}.`,
  (name: string) => `O segundo achadinho resolve um problema comum de quem gosta de manter a casa em ordem: o ${shortName(name)}.`,
  (name: string) => `Agora, se você preza por conforto sem precisar gastar muito, dá uma olhada no ${shortName(name)}.`,
  (name: string) => `Para quem quer economizar tempo nas tarefas do dia a dia, essa próxima descoberta é bem interessante: ${shortName(name)}.`,
  (name: string) => `Chegamos ao quinto item, e esse aqui chama atenção pela versatilidade: é o ${shortName(name)}.`,
  (name: string) => `Mudando um pouco o ambiente, esse acessório ajuda a aproveitar muito melhor o espaço: ${shortName(name)}.`,
  (name: string) => `Para quem não abre mão de funcionalidade e bom acabamento, o número 7 é o ${shortName(name)}.`,
  (name: string) => `Se a sua prioridade é custo-benefício com utilidade real, veja o que achamos: ${shortName(name)}.`,
  (name: string) => `Quase no final da seleção, esse penúltimo achadinho se destaca por um detalhe de design bem pensado: ${shortName(name)}.`,
  (name: string) => `E para fechar a nossa seleção de hoje com uma descoberta muito prática, temos o ${shortName(name)}.`,
  (name: string) => `Como opção extra que vale muito a pena conhecer: ${shortName(name)}.`,
  (name: string) => `Mais uma alternativa bem avaliada para complementar a lista: ${shortName(name)}.`,
];

// Contextual transitions between products — Prompt Mestre (Fluidez & Conexão)
function buildTransition(current: any, next: any | null, index: number): string {
  if (!next) return ""; // Last product, no transition needed

  const curPrice = current.price ?? 0;
  const nextPrice = next.price ?? 0;
  const cheaper = nextPrice < curPrice;
  const expensive = nextPrice > curPrice;

  const transitions = [
    `Conectando com essa ideia de praticidade, o próximo achadinho tem uma proposta diferente para o dia a dia.`,
    `Agora, saindo um pouco desse nicho e indo para outra parte da casa, veja essa nova descoberta.`,
    `E se a sua meta for ${cheaper ? "economizar ainda mais" : "um acabamento ainda mais elaborado"}, a próxima opção se encaixa perfeitamente.`,
    `Seguindo essa mesma linha de utilidade, o próximo item resolve uma situação bem comum na rotina.`,
    `Para quem gosta de alternativas inteligentes, o que vem a seguir traz um visual bem interessante.`,
    `Avançando na seleção, o próximo achadinho aposta em simplicidade e facilidade de uso.`,
    `E o próximo modelo traz um detalhe funcional que faz toda a diferença na hora de usar.`,
    `Mantendo o foco em soluções práticas, olha o que separamos na sequência.`,
  ];

  return transitions[index % transitions.length];
}

function shortName(name: string) {
  return name.split(" ").slice(0, 5).join(" ");
}

function getBenefit(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("tênis") || n.includes("tenis")) return "Uma opção para quem busca praticidade e um visual casual no dia a dia.";
  if (n.includes("sandália") || n.includes("sandalia")) return "Modelo que pode combinar tanto com looks mais simples quanto com produções de verão.";
  if (n.includes("chinelo") || n.includes("babuche")) return "Para os momentos mais tranquilos, onde o conforto faz toda a diferença.";
  if (n.includes("organiz")) return "Para quem quer deixar o espaço mais arrumado sem complicação.";
  if (n.includes("cozinha") || n.includes("frigidei") || n.includes("panela")) return "Pode ser uma adição prática na rotina da cozinha.";
  if (n.includes("led") || n.includes("lumin")) return "A instalação costuma ser simples e o efeito visual muda bastante o ambiente.";
  if (n.includes("cabelo") || n.includes("pele") || n.includes("maquiagem")) return "Para quem quer cuidar da beleza em casa sem gastar muito.";
  if (n.includes("academia") || n.includes("fitness")) return "Uma alternativa para quem quer se mexer sem depender de equipamentos grandes.";
  if (n.includes("pet") || n.includes("gato") || n.includes("cachorro")) return "Para quem tem pet em casa, pode ser uma boa adição à rotina do bichinho.";
  if (n.includes("viagem") || n.includes("mala")) return "Compacto e prático — pensado para facilitar na hora de organizar a mala.";
  if (n.includes("decora")) return "Um toque a mais na decoração do ambiente, sem precisar reformar nada.";
  if (n.includes("limpeza") || n.includes("limpa")) return "Pode tornar a limpeza um pouco mais rápida no dia a dia.";
  return "Vale a pena conferir as avaliações e ver se atende ao que você precisa.";
}

function getCheckAdvice(index: number): string {
  const tips = [
    "Antes de comprar, confira a tabela de tamanhos e as avaliações com foto dos compradores.",
    "Vale olhar os comentários mais recentes para ter uma ideia melhor do produto na prática.",
    "Uma dica: verifique as avaliações com fotos para ter uma referência mais real do produto.",
    "Confira as especificações e os comentários antes de finalizar a compra.",
    "Lembre-se de checar o material e o tamanho nas avaliações dos compradores.",
    "Vale a pena comparar com outros anúncios do mesmo produto antes de decidir.",
  ];
  return tips[index % tips.length];
}

// ─── Script builder ─────────────────────────────────────────────────────────

function generateHumanScript({ title, products, siteUrl, theme }: {
  title: string;
  products: any[];
  siteUrl: string;
  theme?: string;
}) {
  const cheapest = [...products].sort((a, b) => (a.price ?? 99) - (b.price ?? 99))[0];
  const minPrice = cheapest?.price ? fmt(cheapest.price) : "menos de R$ 30";
  const highlightIndex = Math.ceil(products.length / 2); // produto do meio como destaque

  const lines: string[] = [];

  // ── HEADER ──
  lines.push(`═══════════════════════════════════════════════`);
  lines.push(`🎬 ROTEIRO PROFISSIONAL — ${title.toUpperCase()}`);
  lines.push(``);
  lines.push(`Estilo: Storytelling Comercial & Humanizado | Alta Retenção | Conversa Natural`);
  lines.push(`═══════════════════════════════════════════════`);
  lines.push(``);

  // ── ABERTURA (0 a 7 segundos) ──
  lines.push(`─────────────────────────────────────────`);
  lines.push(`🎣 ABERTURA DINÂMICA (0 a 7s)`);
  lines.push(`─────────────────────────────────────────`);
  lines.push(``);
  lines.push(`[NARRAÇÃO — TOM NATURAL E CONVERSADO]`);
  lines.push(``);

  const themeLabel = theme || "a sua casa";
  lines.push(`Separei 10 achadinhos para ${themeLabel} que podem facilitar bastante o seu dia a dia na prática!`);
  lines.push(``);
  lines.push(`Dá uma olhada no número ${highlightIndex}, porque ele é muito versátil e resolve um problema que quase todo mundo tem.`);
  lines.push(``);
  lines.push(`Vamos conferir?`);
  lines.push(``);
  lines.push(`[EDIÇÃO DE ABERTURA]`);
  lines.push(`- Teaser dinâmico de 1.5s com 3 dos produtos em destaque.`);
  lines.push(`- Trilha instrumental envolvente entrando suavemente sob a narração.`);
  lines.push(`- Nome do canal integrado de forma limpa.`);
  lines.push(`- Transição fluida para o primeiro produto.`);
  lines.push(``);

  // ── PRODUTOS (18 a 24 segundos por item) ──
  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const num = i + 1;
    const next = products[i + 1] || null;
    const isHighlight = num === highlightIndex;
    const price = fmt(p.price);
    const sales = fmtSales(p.sales);
    const rating = p.ratingStar ? `${p.ratingStar.toFixed(1)} estrelas` : "avaliação positiva";
    const discount = p.discountRate ? `${p.discountRate}%` : null;
    const hook = SITUATIONAL_HOOKS[Math.min(i, SITUATIONAL_HOOKS.length - 1)](p.name);
    const benefit = getBenefit(p.name);
    const checkTip = getCheckAdvice(i);
    const timeStart = `${7 + i * 20}s`;
    const timeEnd = `${7 + (i + 1) * 20}s`;
    const emoji = getEmoji(p.name);

    lines.push(`─────────────────────────────────────────`);
    lines.push(`${emoji} PRODUTO ${num}${isHighlight ? " ⭐ DESTAQUE VERSÁTIL" : ""} — ${p.name.toUpperCase().slice(0, 50)} (${timeStart} — ${timeEnd})`);
    lines.push(`─────────────────────────────────────────`);
    lines.push(``);
    lines.push(`[COMPOSIÇÃO VISUAL — PRODUTO EM DESTAQUE]`);
    lines.push(`- Imagem nítida com aproximação suave (zoom contínuo e sutil).`);
    lines.push(`- Tag do benefício prático exibida na tela.`);
    if (isHighlight) lines.push(`- Destaque visual suave para indicar versatilidade.`);
    lines.push(``);
    lines.push(`[NARRAÇÃO — 18 a 24s]`);
    lines.push(``);
    lines.push(hook);
    lines.push(``);
    lines.push(`${benefit}`);
    lines.push(``);
    lines.push(`Na Shopee, ele conta com nota ${rating} e ${sales} registradas.`);
    lines.push(``);
    lines.push(`${checkTip}`);
    lines.push(``);
    lines.push(`Para conferir o preço atualizado, todas as fotos e detalhes, o link é o número ${num} na descrição.`);
    lines.push(``);
    lines.push(`[EDIÇÃO]`);
    lines.push(`- Texto discreto na tela: "Confira o preço atualizado no link".`);
    lines.push(`- Trilha musical suave e descontraída de fundo com redução automática durante a fala.`);
    lines.push(`- Movimento suave de câmera destacando os detalhes.`);
    lines.push(``);

    const transition = buildTransition(p, next, i);
    if (transition) {
      lines.push(`[TRANSIÇÃO SUAVE]`);
      lines.push(``);
      lines.push(transition);
      lines.push(``);
    }
  }

  // ── ENCERRAMENTO (~8 segundos) ──
  lines.push(`─────────────────────────────────────────`);
  lines.push(`🌐 ENCERRAMENTO NATURAL (~8s)`);
  lines.push(`─────────────────────────────────────────`);
  lines.push(``);
  lines.push(`[NARRAÇÃO — TOM AMIGÁVEL E ESPONTÂNEO]`);
  lines.push(``);
  lines.push(`E aí, qual desses achadinhos você levaria para casa? Me conta nos comentários!`);
  lines.push(``);
  lines.push(`Se curtiu a seleção, se inscreve no canal porque sempre tem novas descobertas úteis por aqui.`);
  lines.push(``);
  lines.push(`Todos os links oficiais estão organizados aqui embaixo na descrição. Até a próxima!`);
  lines.push(``);
  lines.push(`[EDIÇÃO FINAL]`);
  lines.push(`- Exibição sutil do site ${siteUrl.replace("https://", "")}`);
  lines.push(`- Transição suave com diminuição gradual do volume da trilha musical (fade-out).`);
  lines.push(``);
  lines.push(`[EDIÇÃO FINAL — TRANSIÇÃO SUAVE]`);
  lines.push(`- Manter a imagem do último produto por dois segundos.`);
  lines.push(`- Fazer zoom-out lento.`);
  lines.push(`- Dissolver para tela final com o endereço do site.`);
  lines.push(`- Mostrar botão de inscrição e vídeo recomendado.`);
  lines.push(`- Trilha com fade-out gradual — evitar corte seco.`);

  return lines.join("\n");
}

function getEmoji(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("tênis") || n.includes("tenis")) return "👟";
  if (n.includes("sandália") || n.includes("sandalia")) return "👡";
  if (n.includes("chinelo") || n.includes("babuche")) return "🩴";
  if (n.includes("organiz")) return "🗂️";
  if (n.includes("cozinha") || n.includes("frigidei") || n.includes("panela")) return "🍳";
  if (n.includes("led") || n.includes("lumin")) return "💡";
  if (n.includes("cabelo")) return "💇";
  if (n.includes("academia") || n.includes("fitness")) return "💪";
  if (n.includes("pet") || n.includes("gato") || n.includes("cachorro")) return "🐾";
  if (n.includes("viagem")) return "✈️";
  if (n.includes("decora")) return "🎨";
  if (n.includes("limpeza")) return "🧹";
  return "🛍️";
}

// ─── YouTube Description ─────────────────────────────────────────────────────

export function generateDescription({ title, products, siteUrl }: {
  title: string;
  products: any[];
  siteUrl: string;
}) {
  return [
    `${title}`,
    ``,
    `Uma seleção com ${products.length} produtos encontrados na Shopee, com boas avaliações e bastante vendidos. Os links levam direto para os anúncios — confira os detalhes, as fotos dos compradores e decida com calma.`,
    ``,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `🔗 Links dos produtos (em ordem):`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    ``,
    ...products.map((p, i) => `${i + 1}. ${p.name.slice(0, 58)} → ${p.affiliateLink || `${siteUrl}/go/${p.slug}`}`),
    ``,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `🌐 Acesse nosso site com Ofertas Relâmpago ao vivo e comparação Shopee × Mercado Livre:`,
    `👉 ${siteUrl}`,
    ``,
    `💬 Comente qual dos ${products.length} produtos foi o seu favorito, deixe o like e inscreva-se no canal!`,
    ``,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `ℹ️ Este canal é um agregador de links de afiliado. Recebemos comissão por compras realizadas pelos nossos links, sem custo adicional para você. Os preços podem variar a qualquer momento — consulte sempre o anúncio oficial antes de comprar.`,
    ``,
    `#achadinhos #shopee #achadinhosdashopee #comprasonline #dicasdecompra`,
  ].join("\n");
}

// ─── Thumbnail Guide ─────────────────────────────────────────────────────────

export function generateThumbnailGuide(products: any[]) {
  const heroPool = [...products].filter((p) => (p.price ?? 0) >= 12);
  const heroProduct =
    (heroPool.length > 0 ? heroPool : products)
      .slice()
      .sort((a, b) => (b.sales ?? 0) - (a.sales ?? 0))[0] || products[0];
  const heroName = heroProduct?.name
    ? heroProduct.name.split(" ").slice(0, 5).join(" ")
    : "Produto principal da lista";
  const cheapest = [...products].sort((a, b) => (a.price ?? 99) - (b.price ?? 99))[0];

  return [
    `🖼️ GUIA DE THUMBNAIL ALTO CONTRASTE — CANVA / YOUTUBE`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `FUNDO (ALTO CONTRASTE):`,
    `• Metade esquerda: Preto profundo (#09090B) para o texto saltar no celular`,
    `• Metade direita: Brilho radial quente (#FF5722 / #FACC15) atrás do produto`,
    ``,
    `TEXTO PRINCIPAL (lado esquerdo — máx. 3 palavras gigantes):`,
    `• "TOP ${products.length}" em amarelo vibrante (#FACC15) com contorno preto grosso`,
    `• Palavra-chave do tema (1–2 palavras) em branco puro (#FFFFFF)`,
    `• Fonte sugerida: Anton ou Bebas Neue (legível mesmo em miniatura pequena)`,
    ``,
    `PRODUTO PRINCIPAL EM DESTAQUE (lado direito — 1 foto gigante, sem colagem poluída):`,
    `• Destaque único: ${heroName}`,
    `• Use fundo claro/recorte limpo com borda amarela (#FACC15) para destacar o produto`,
    ``,
    `BADGE DE PREÇO (alto contraste):`,
    cheapest?.price
      ? `• Selo verde (#22C55E) ou amarelo (#FACC15) com texto preto: "A PARTIR DE ${fmt(cheapest.price)}"`
      : `• Selo amarelo (#FACC15) com texto preto: "OFERTAS SHOPEE"`,
    ``,
    `DICA DE CTR: Evite colagens com vários itens pequenos ou frases longas. 1 produto grande + 2–3 palavras gigantes convertem muito mais cliques.`,
  ].join("\n");
}

// ─── Tags ────────────────────────────────────────────────────────────────────

export function generateTags(products: any[], theme: string): string[] {
  const base = [
    "achadinhos", "shopee", "achadinhos da shopee", "produtos shopee",
    "compras online", "ofertas shopee", "melhores compras", "produtos baratos",
    "achados shopee", "dicas de compra", "afiliados shopee",
  ];
  if (theme) {
    base.push(theme.toLowerCase());
    base.push(`achadinhos ${theme.toLowerCase()}`);
    base.push(`shopee ${theme.toLowerCase()}`);
  }
  const productTags = products
    .slice(0, 5)
    .map((p) => p.name.split(" ").slice(0, 3).join(" ").toLowerCase());

  return [...new Set([...base, ...productTags])].slice(0, 20);
}
