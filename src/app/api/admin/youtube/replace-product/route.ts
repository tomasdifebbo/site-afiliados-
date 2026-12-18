import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { searchProductOffers } from "@/lib/shopee";
import {
  generateSingleItemNarration,
  buildFormattedScript,
} from "@/lib/geminiTechZoneScript";
import {
  generateDescription,
  generateTags,
  GENRE_CONFIGS,
} from "@/app/api/admin/youtube/generate-script/route";
import { generatePinnedComment } from "@/lib/youtubeVideoConfig";
import {
  deduplicateProductsByTitle,
  filterProductsForCategory,
  filterProductsForSearchQuery,
  getExpandedSearchQueriesForTerm,
  inferCategoryFromQuery,
  normalizeCategoryText,
} from "@/lib/categoryRelevance";

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const {
      productToRemove,
      currentProductIds = [],
      currentProductSlugs = [],
      positionIndex = 0,
      targetGenre,
      searchQuery,
      activeGenre,
      activeCategoryId,
      siteUrl = "https://achadinhos-do-dia-seven.vercel.app",
      theme = "Achadinhos Incríveis da Shopee",
      allProducts = [],
      techZoneData,
      apiKey,
    } = body;

    if (!productToRemove) {
      return NextResponse.json(
        { error: "Produto a ser removido não especificado." },
        { status: 400 }
      );
    }

    // Coleta todos os IDs, itemIds, slugs e assinaturas de títulos para garantir substituto 100% inédito
    const excludedIds: string[] = Array.from(
      new Set(
        [
          ...currentProductIds,
          ...allProducts.flatMap((p: any) => [p?.id, p?.itemId]),
          productToRemove.id,
          productToRemove.itemId,
        ]
          .filter(Boolean)
          .map(String)
      )
    );

    const excludedSlugs: string[] = Array.from(
      new Set(
        [
          ...currentProductSlugs,
          ...allProducts.flatMap((p: any) => [p?.slug, p?.id, p?.itemId]),
          productToRemove.slug,
          productToRemove.id,
          productToRemove.itemId,
        ]
          .filter(Boolean)
          .map(String)
      )
    );

    const excludedTitleSigs = new Set<string>(
      [
        ...allProducts.map((p: any) => normalizeCategoryText(p?.name || "").slice(0, 55)),
        normalizeCategoryText(productToRemove?.name || "").slice(0, 55),
      ].filter(Boolean)
    );

    let candidate: any = null;
    const trimmedSearch = typeof searchQuery === "string" ? searchQuery.trim() : "";
    const resolvedExplicitGenre =
      targetGenre && targetGenre !== "mesma" && GENRE_CONFIGS[targetGenre]
        ? String(targetGenre)
        : undefined;
    const resolvedActiveGenre =
      !resolvedExplicitGenre && !trimmedSearch && activeGenre && GENRE_CONFIGS[activeGenre]
        ? String(activeGenre)
        : undefined;

    let targetCategoryId = activeCategoryId || productToRemove.categoryId;
    let targetCategoryName = productToRemove.categoryName || "Achadinhos";
    let effectiveCategory: string | undefined = undefined;
    let searchQueriesToRun: string[] = [];

    // 1. Determina o contexto exato de busca (prioridade: dropdown nicho > busca atual > gênero atual > categoria do site > produto anterior)
    if (resolvedExplicitGenre) {
      effectiveCategory = resolvedExplicitGenre;
      targetCategoryName = GENRE_CONFIGS[resolvedExplicitGenre].label;
      searchQueriesToRun =
        resolvedExplicitGenre === "ferramentas"
          ? getExpandedSearchQueriesForTerm("furadeira parafusadeira", "ferramentas").slice(0, 4)
          : [GENRE_CONFIGS[resolvedExplicitGenre].keywords];
    } else if (trimmedSearch) {
      effectiveCategory = inferCategoryFromQuery(trimmedSearch);
      targetCategoryName =
        effectiveCategory && GENRE_CONFIGS[effectiveCategory]
          ? GENRE_CONFIGS[effectiveCategory].label
          : trimmedSearch;
      searchQueriesToRun = getExpandedSearchQueriesForTerm(trimmedSearch, effectiveCategory).slice(0, 4);
    } else if (resolvedActiveGenre) {
      effectiveCategory = resolvedActiveGenre;
      targetCategoryName = GENRE_CONFIGS[resolvedActiveGenre].label;
      searchQueriesToRun =
        resolvedActiveGenre === "ferramentas"
          ? getExpandedSearchQueriesForTerm("furadeira parafusadeira", "ferramentas").slice(0, 4)
          : [GENRE_CONFIGS[resolvedActiveGenre].keywords];
    } else if (activeCategoryId) {
      const activeCat = await prisma.category
        .findUnique({ where: { id: String(activeCategoryId) } })
        .catch(() => null);
      if (activeCat) {
        targetCategoryId = activeCat.id;
        targetCategoryName = activeCat.name;
        effectiveCategory = inferCategoryFromQuery(activeCat.name);
        searchQueriesToRun = getExpandedSearchQueriesForTerm(activeCat.name, effectiveCategory).slice(0, 4);
      }
    }

    if (searchQueriesToRun.length === 0) {
      const fallbackKeyword =
        productToRemove.categoryName?.replace(/&/g, " ") ||
        productToRemove.name
          ?.split(/\s+/)
          .filter((w: string) => w.length >= 4)
          .slice(0, 3)
          .join(" ") ||
        "achadinhos utilidades";
      effectiveCategory = inferCategoryFromQuery(fallbackKeyword);
      searchQueriesToRun = getExpandedSearchQueriesForTerm(fallbackKeyword, effectiveCategory).slice(0, 4);
    }

    // Raízes do título do produto sendo removido para evitar trocar por outro idêntico
    const removeWords = normalizeCategoryText(productToRemove.name || "")
      .split(/\s+/)
      .filter((w: string) => w.length >= 4 && !["para", "com", "sem", "novo", "mini", "ferramentas", "ferramenta"].includes(w));

    const isEligibleCandidate = (item: { id?: string | null; itemId?: string | number | null; slug?: string | null; name?: string | null }) => {
      const idStr = item.itemId ? String(item.itemId) : item.id ? String(item.id) : "";
      const slugStr = item.slug ? String(item.slug) : "";
      const titleSig = normalizeCategoryText(item.name || "").slice(0, 55);
      if (idStr && (excludedIds.includes(idStr) || excludedSlugs.includes(idStr))) return false;
      if (slugStr && excludedSlugs.includes(slugStr)) return false;
      if (titleSig && excludedTitleSigs.has(titleSig)) return false;
      return true;
    };

    // 2. PRIORIDADE 1: Busca AO VIVO na Shopee Open API com a mesma expansão e filtros do Buscar
    if (!activeCategoryId || resolvedExplicitGenre || trimmedSearch || resolvedActiveGenre) {
      try {
        const filteredBatches: any[][] = [];

        for (const kw of searchQueriesToRun) {
          try {
            const liveRes = await searchProductOffers({
              keyword: kw,
              sortType: 2, // mais vendidos
              limit: 35,
            });

            if (liveRes.nodes && liveRes.nodes.length > 0) {
              const mappedBatch = liveRes.nodes.map((node) => ({
                id: String(node.itemId),
                itemId: String(node.itemId),
                shopId: String(node.shopId || ""),
                slug: String(node.itemId),
                categoryId: targetCategoryId || "shopee-live",
                category: { name: targetCategoryName },
                name: node.productName,
                price: parseFloat(node.price) || 0,
                ratingStar: parseFloat(node.ratingStar) || 4.8,
                sales: node.sales || 0,
                discountRate: node.priceDiscountRate || null,
                imageUrl: node.imageUrl,
                affiliateLink: node.offerLink || node.productLink,
              }));

              const filteredBatch = trimmedSearch
                ? filterProductsForSearchQuery(trimmedSearch, mappedBatch)
                : effectiveCategory
                ? filterProductsForCategory(effectiveCategory, mappedBatch)
                : deduplicateProductsByTitle(mappedBatch);

              const eligibleBatch = filteredBatch.filter(isEligibleCandidate);
              if (eligibleBatch.length > 0) {
                filteredBatches.push(eligibleBatch);
              }
            }
          } catch (innerErr: any) {
            console.warn(`[replace-product] Live Shopee falhou para "${kw}":`, innerErr?.message);
          }
        }

        // Intercala (round-robin) entre as queries expandidas para garantir variedade real
        const interleaved: any[] = [];
        const maxLen = filteredBatches.reduce((acc, b) => Math.max(acc, b.length), 0);
        for (let idx = 0; idx < maxLen; idx++) {
          for (const batch of filteredBatches) {
            if (batch[idx]) interleaved.push(batch[idx]);
          }
        }

        const pool = deduplicateProductsByTitle(interleaved);
        if (pool.length > 0) {
          const diverseMatch = pool.find((item) => {
            const nodeWords = normalizeCategoryText(item.name || "").split(/\s+/);
            const sharedRoots = removeWords.filter((w: string) => nodeWords.includes(w));
            return !(sharedRoots.length >= 2 && pool.length > 3);
          });
          candidate = diverseMatch || pool[0];
        }
      } catch (liveErr: any) {
        console.warn("Aviso: Live Shopee Search em replace-product falhou, usando banco local:", liveErr.message);
      }
    }

    // 3. PRIORIDADE 2: Fallback no banco local respeitando o termo buscado / categoria ativa
    if (!candidate && trimmedSearch) {
      const searchTokens = normalizeCategoryText(trimmedSearch)
        .split(" ")
        .filter((w) => w.length >= 3 && !["kit", "kits", "para", "com", "sem", "dos", "das", "jogo"].includes(w));
      const extraToolTokens =
        effectiveCategory === "ferramentas"
          ? ["furadeira", "parafusadeira", "esmerilhadeira", "ferramenta", "chave", "maleta"]
          : [];
      const allDbTokens = Array.from(new Set([...searchTokens, ...extraToolTokens]));

      if (allDbTokens.length > 0) {
        const localMatches = await prisma.product.findMany({
          where: {
            id: { notIn: excludedIds },
            slug: { notIn: excludedSlugs },
            price: { gt: 0 },
            imageUrl: { not: "" },
            OR: allDbTokens.map((t) => ({ name: { contains: t } })),
          },
          include: { category: true },
          orderBy: [{ sales: "desc" }, { ratingStar: "desc" }],
          take: 40,
        });

        const filteredLocal = filterProductsForSearchQuery(trimmedSearch, localMatches).filter(isEligibleCandidate);
        if (filteredLocal.length > 0) {
          candidate = filteredLocal[0];
        }
      }
    }

    if (!candidate && !trimmedSearch && !resolvedExplicitGenre && !resolvedActiveGenre) {
      if (!targetCategoryId && (productToRemove.id || productToRemove.slug)) {
        const orig = await prisma.product.findFirst({
          where: {
            OR: [
              productToRemove.id ? { id: productToRemove.id } : undefined,
              productToRemove.slug ? { slug: productToRemove.slug } : undefined,
            ].filter(Boolean) as any,
          },
          include: { category: true },
        });
        if (orig?.categoryId) targetCategoryId = orig.categoryId;
      }

      if (targetCategoryId && targetCategoryId !== "shopee-live") {
        candidate = await prisma.product.findFirst({
          where: {
            categoryId: targetCategoryId,
            id: { notIn: excludedIds },
            slug: { notIn: excludedSlugs },
            price: { gt: 0 },
            imageUrl: { not: "" },
          },
          include: { category: true },
          orderBy: [{ sales: "desc" }, { ratingStar: "desc" }],
        });
      }
    }

    // 4. Se ainda não achou e há categoria/gênero ativo, busca no banco por categoria compatível filtrada
    if (!candidate && effectiveCategory && GENRE_CONFIGS[effectiveCategory]) {
      const catFilters = GENRE_CONFIGS[effectiveCategory].categoryKeywords.map((kw) => ({
        name: { contains: kw },
      }));
      const cats = await prisma.category.findMany({ where: { OR: catFilters }, select: { id: true } });
      if (cats.length > 0) {
        const localCatItems = await prisma.product.findMany({
          where: {
            categoryId: { in: cats.map((c) => c.id) },
            id: { notIn: excludedIds },
            slug: { notIn: excludedSlugs },
            price: { gt: 0 },
            imageUrl: { not: "" },
          },
          include: { category: true },
          orderBy: [{ sales: "desc" }, { ratingStar: "desc" }],
          take: 40,
        });
        const filteredLocal = filterProductsForCategory(effectiveCategory, localCatItems).filter(isEligibleCandidate);
        if (filteredLocal.length > 0) {
          candidate = filteredLocal[0];
        }
      }
    }

    // 5. Último recurso: apenas se não havia busca livre específica, busca na categoria do produto ou top vendas
    if (!candidate && !trimmedSearch) {
      candidate = await prisma.product.findFirst({
        where: {
          id: { notIn: excludedIds },
          slug: { notIn: excludedSlugs },
          price: { gt: 0 },
          imageUrl: { not: "" },
        },
        include: { category: true },
        orderBy: [{ sales: "desc" }, { ratingStar: "desc" }],
      });
    }

    if (!candidate) {
      return NextResponse.json(
        { error: "Nenhum outro produto substituto elegível encontrado." },
        { status: 404 }
      );
    }

    // Verifica se o substituto já tem vídeo real salvo no banco
    let hydratedVideoUrl: string | null = (candidate as any).videoUrl || null;
    if (!hydratedVideoUrl && candidate.itemId) {
      try {
        const dbMatch = await prisma.product.findUnique({
          where: { itemId: String(candidate.itemId) },
          select: { videoUrl: true, shopId: true },
        });
        if (dbMatch?.videoUrl) hydratedVideoUrl = dbMatch.videoUrl;
        if (!candidate.shopId && dbMatch?.shopId) (candidate as any).shopId = dbMatch.shopId;
      } catch {}
    }

    // Objeto formatado do novo produto
    const replacement = {
      id: candidate.id,
      itemId: candidate.itemId ? String(candidate.itemId) : undefined,
      shopId: (candidate as any).shopId ? String((candidate as any).shopId) : undefined,
      slug: candidate.slug,
      categoryId: candidate.categoryId,
      categoryName: candidate.category?.name || "Achadinhos",
      name: candidate.name,
      price: candidate.price,
      ratingStar: candidate.ratingStar,
      sales: candidate.sales,
      discountRate: candidate.discountRate,
      imageUrl: candidate.imageUrl,
      videoUrl: hydratedVideoUrl,
      sellerVideoUrl: hydratedVideoUrl,
      affiliateLink: (candidate as any).affiliateLink || undefined,
      link: (candidate as any).affiliateLink || `${siteUrl}/go/${candidate.slug}?origin=youtube_dark`,
    };

    // Gera a narração e gancho estilo TechZone para o novo produto
    const pos = positionIndex + 1;
    const newTechZoneItem = await generateSingleItemNarration({
      product: replacement,
      pos,
      categoryName: replacement.categoryName,
      apiKey,
    });

    // Atualiza a lista completa de produtos
    const updatedProducts = [...allProducts];
    if (positionIndex >= 0 && positionIndex < updatedProducts.length) {
      updatedProducts[positionIndex] = replacement;
    } else {
      updatedProducts.push(replacement);
    }

    // Atualiza a lista de itens TechZone
    const existingItems = techZoneData?.items || [];
    const updatedItems = [...existingItems];
    if (positionIndex >= 0 && positionIndex < updatedItems.length) {
      updatedItems[positionIndex] = newTechZoneItem;
    } else {
      updatedItems.push(newTechZoneItem);
    }

    // Reconstrói a descrição oficial do YouTube com o novo link
    const updatedDescription = generateDescription({
      title: theme || "10 Achadinhos Incríveis da Shopee",
      products: updatedProducts,
      siteUrl,
    });

    // Reconstrói o roteiro completo formatado
    const formattedScriptObj = buildFormattedScript({
      theme: theme || "Achadinhos Incríveis da Shopee",
      siteUrl,
      products: updatedProducts,
      intro:
        techZoneData?.introNarration ||
        "E aí pessoal, sejam muito bem-vindos! Garimpamos os melhores achadinhos.",
      championPos: (techZoneData?.championProductIndex ?? 0) + 1,
      items: updatedItems.map((it: any, idx: number) => ({
        pos: idx + 1,
        shortName: it.shortName,
        hook: it.hook,
        narration: it.narration,
        isChampion: it.isChampion,
        isBestValue: it.isBestValue,
      })),
      outro:
        techZoneData?.outroNarration ||
        "E aí, qual desses achadinhos você levaria pra casa hoje? Comenta aqui embaixo!",
    });

    const updatedTags = generateTags(updatedProducts, theme);
    const updatedPinnedComment = generatePinnedComment({
      theme: theme || "Achadinhos Incríveis da Shopee",
      siteUrl,
      products: updatedProducts,
    });

    return NextResponse.json({
      success: true,
      replacement,
      techZoneItem: newTechZoneItem,
      updatedProducts,
      updatedDescription,
      pinnedComment: updatedPinnedComment,
      fullScript: formattedScriptObj.formattedFullScript,
      techZoneData: {
        introNarration: techZoneData?.introNarration,
        outroNarration: techZoneData?.outroNarration,
        championProductIndex: techZoneData?.championProductIndex ?? 0,
        items: formattedScriptObj.items,
      },
      tags: updatedTags,
      categoryName: replacement.categoryName,
    });
  } catch (err: any) {
    console.error("Erro ao substituir produto:", err);
    return NextResponse.json(
      { error: err.message || "Erro ao substituir produto" },
      { status: 500 }
    );
  }
}
