"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Video,
  RefreshCw,
  Copy,
  CheckCheck,
  FileText,
  Tag,
  Image,
  Play,
  Download,
  Film,
  Smartphone,
  X,
  Trash2,
  Check,
  FolderOpen,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  Plus,
  MessageSquare,
} from "lucide-react";
import { DarkVideoPipeline } from "./DarkVideoPipeline";
import { LongVideoRenderCard, type CoverageProductItem } from "./components/LongVideoRenderCard";
import { LongVideoScriptEditor } from "./components/LongVideoScriptEditor";
import { VideoLibraryPanel } from "./components/VideoLibraryPanel";
import { CommunityPostGenerator } from "./components/CommunityPostGenerator";
import { InvideoSlidesCard } from "./components/InvideoSlidesCard";
import { safeResponseJson } from "@/lib/safeJson";
import {
  DEFAULT_SITE_URL,
  DEFAULT_VOICE_ID,
  VIDEO_COUNT_PRESETS,
  MIN_VIDEO_PRODUCTS,
  MAX_VIDEO_PRODUCTS,
  clampVideoProductCount,
  estimateVideoDurationLabel,
  injectChaptersIntoDescription,
  generateHighCtrTitles,
  generatePinnedComment,
  reorderItemsImmutable,
  type CutPacingMode,
  type ReorderDirection,
  type VideoChapter,
} from "@/lib/youtubeVideoConfig";
import { buildPromoAdCopy } from "@/lib/videoPostingKit";
import type { RenderJobState } from "@/lib/videoRenderJobs";

interface Post { id: string; title: string; slug: string; }
interface Category { id: string; name: string; slug: string; }

interface ScriptProduct {
  id?: string;
  itemId?: string;
  shopId?: string;
  slug?: string;
  categoryId?: string;
  categoryName?: string;
  name: string;
  price: number;
  originalPrice?: number | null;
  imageUrl: string;
  link: string;
  affiliateLink?: string;
  ratingStar: number;
  sales?: number;
  clicks?: number;
  discount?: number | null;
  discountRate?: number | null;
  sellerVideoUrl?: string | null;
  videoUrl?: string | null;
}

interface TechZoneScriptItem {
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

interface ScriptResult {
  title: string;
  viralTitles?: string[];
  pinnedComment?: string;
  productCount: number;
  fullScript: string;
  techZoneData?: {
    introNarration: string;
    outroNarration: string;
    championProductIndex: number;
    items: TechZoneScriptItem[];
  };
  youtubeDescription: string;
  thumbnailSuggestion: string;
  tags: string[];
  products: ScriptProduct[];
}

function buildDefaultSiteShowcaseText(count: number): string {
  return `Mas antes do número um, olha esse detalhe que vai facilitar muito a sua vida: todos os ${count} achadinhos deste vídeo, além das ofertas relâmpago ao vivo e comparação de preço entre Shopee e Mercado Livre, ficam reunidos no nosso site oficial Achadinhos do Dia. O link tá aqui na descrição e no primeiro comentário fixado.`;
}

function resolveProductShopeeUrl(p: ScriptProduct): string {
  if (p.shopId && p.itemId) {
    return `https://shopee.com.br/product/${p.shopId}/${p.itemId}`;
  }
  return p.affiliateLink || p.link || "";
}

function rebuildDescriptionForProducts(
  products: ScriptProduct[],
  title: string,
  siteUrl: string,
  existingChapters?: VideoChapter[]
): string {
  const productLinks = products
    .map((p, i) => {
      const priceText = p.price > 0 ? ` — R$ ${p.price.toFixed(2).replace(".", ",")}` : "";
      const link = p.link || p.affiliateLink || (p.slug ? `${siteUrl}/go/${p.slug}` : siteUrl);
      return `👉 #${i + 1} ${p.name.slice(0, 62)}${priceText}\n🔗 ${link}`;
    })
    .join("\n\n");

  const baseDesc = `🔥 ${title}

🌐 TODAS AS OFERTAS RELÂMPAGO AO VIVO NO NOSSO SITE OFICIAL:
👉 ${siteUrl}

🛒 LINKS OFICIAIS VERIFICADOS NA SHOPEE (TODOS OS ${products.length} PRODUTOS):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${productLinks}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

💡 DICA: Os preços e estoques da Shopee podem mudar a qualquer momento. Clique nos links oficiais acima para conferir o valor atualizado e cupons de frete grátis!

🔔 Gostou da seleção? Deixe seu LIKE, se inscreva no canal Achadinhos do Dia e comente qual número você mais gostou!

#achadinhosdashopee #shopee #ofertas #achadinhos #achadinhosdodia`;

  return existingChapters && existingChapters.length > 0
    ? injectChaptersIntoDescription(baseDesc, existingChapters)
    : baseDesc;
}

function rebuildFullScriptFromTechZone(
  techZoneData: NonNullable<ScriptResult["techZoneData"]>,
  siteShowcaseText: string,
  includeSiteShowcase: boolean
): string {
  const parts: string[] = [];
  parts.push(`[ABERTURA]\n${techZoneData.introNarration}`);
  if (includeSiteShowcase && siteShowcaseText.trim()) {
    parts.push(`[APRESENTAÇÃO DO SITE]\n${siteShowcaseText.trim()}`);
  }
  techZoneData.items.forEach((it, idx) => {
    parts.push(`[PRODUTO #${idx + 1} — ${it.shortName || it.productName}]\nGancho: ${it.hook}\n${it.narration}`);
  });
  parts.push(`[ENCERRAMENTO E CTA]\n${techZoneData.outroNarration}`);
  return parts.join("\n\n");
}

import type { InitialPipelineProduct } from "./page";

interface Props {
  posts: Post[];
  categories: Category[];
  initialSection?: "pipeline" | "youtube" | "library";
  initialSource?: "auto" | "flash" | "most_clicked" | "search" | "post" | "category" | "youtube";
  initialDays?: number;
  initialCount?: number;
  initialAutogen?: boolean;
  initialPipelineTab?: string;
  initialPipelineProduct?: InitialPipelineProduct;
  initialSearchQuery?: string;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  function handleCopy() {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button
      onClick={handleCopy}
      style={{
        display: "flex", alignItems: "center", gap: "6px",
        padding: "7px 14px", borderRadius: "10px",
        background: copied ? "#dcfce7" : "#f1f5f9",
        border: `1px solid ${copied ? "#86efac" : "#e2e8f0"}`,
        color: copied ? "#166534" : "#475569",
        fontWeight: 700, fontSize: "0.82rem", cursor: "pointer",
      }}
    >
      {copied ? <CheckCheck size={15} /> : <Copy size={15} />}
      {copied ? "Copiado!" : label}
    </button>
  );
}

export function YouTubeScriptGenerator({
  posts,
  categories,
  initialSection = "pipeline",
  initialSource = "auto",
  initialDays = 30,
  initialCount = 10,
  initialAutogen = false,
  initialPipelineTab,
  initialPipelineProduct,
  initialSearchQuery,
}: Props) {
  const [mainSection, setMainSection] = useState<"pipeline" | "youtube" | "library" | "community">(initialSection);
  const [libraryCount, setLibraryCount] = useState<number>(0);
  const [pipelineToast, setPipelineToast] = useState<string | null>(null);

  const [source, setSource] = useState<"auto" | "flash" | "most_clicked" | "search" | "post" | "category" | "youtube">(initialSource);
  const [mostClickedDays, setMostClickedDays] = useState<number>(initialDays);
  const autoGenTriggeredRef = useRef(false);
  const [selectedGenre, setSelectedGenre] = useState("smart");
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery || "");
  const [dailyTrendingTerms, setDailyTrendingTerms] = useState<string[]>([]);
  const [selectedPostId, setSelectedPostId] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [siteUrl, setSiteUrl] = useState(DEFAULT_SITE_URL);
  const [productCount, setProductCount] = useState<number>(initialCount);

  // Controles de Voz, Ritmo e Trava de Vídeo Real (Padrão Pro)
  const [voiceId, setVoiceId] = useState<string>(DEFAULT_VOICE_ID);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [withMusic, setWithMusic] = useState(true);
  const [cutPacing, setCutPacing] = useState<CutPacingMode>("snappy");
  const [includeSiteShowcase, setIncludeSiteShowcase] = useState(true);
  const [showPricesOnCards, setShowPricesOnCards] = useState(true);
  const [requireAllVideos, setRequireAllVideos] = useState(true);
  const [siteShowcaseText, setSiteShowcaseText] = useState<string>(buildDefaultSiteShowcaseText(10));

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScriptResult | null>(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"script" | "description" | "thumbnail" | "tags" | "video">("script");
  const [scriptViewMode, setScriptViewMode] = useState<"editor" | "raw">("editor");

  // Estado do gerador de vídeo FFmpeg + Gemini 3.8 TTS (Assíncrono com progresso ao vivo)
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [renderJob, setRenderJob] = useState<RenderJobState | null>(null);
  const renderPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [videoResult, setVideoResult] = useState<{
    videoUrl: string;
    filename: string;
    thumbnailUrl?: string | null;
    thumbnailFilename?: string | null;
    chapters?: VideoChapter[];
    totalDurationFormatted?: string | null;
    voiceEngine?: string | null;
    cloudPublished?: boolean;
    cloudDownloadUrl?: string | null;
  } | null>(null);
  const [videoError, setVideoError] = useState("");

  // Extração em lote e adição manual de produto
  const [extractingBatch, setExtractingBatch] = useState(false);
  const [addProductInput, setAddProductInput] = useState("");
  const [addingProduct, setAddingProduct] = useState(false);

  useEffect(() => {
    fetch("/api/shopee/trending-searches?limit=10")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success && Array.isArray(d.terms)) {
          setDailyTrendingTerms(
            d.terms
              .map((t: { term?: string }) => t?.term)
              .filter((t: unknown): t is string => typeof t === "string" && t.length > 0)
              .slice(0, 8)
          );
        }
      })
      .catch(() => {});
  }, []);

  // Estado do gerador de Shorts vertical 9:16
  const [generatingShortsIndex, setGeneratingShortsIndex] = useState<number | null>(null);
  const [shortsResults, setShortsResults] = useState<{ [index: number]: { videoUrl: string; filename: string } }>({});
  const [shortsModal, setShortsModal] = useState<{ videoUrl: string; filename: string; productName: string } | null>(null);

  // Estado de exclusão e substituição automática na mesma categoria
  const [replacingProductIndex, setReplacingProductIndex] = useState<number | null>(null);
  const [replaceNotice, setReplaceNotice] = useState<string | null>(null);
  const [discardedIds, setDiscardedIds] = useState<string[]>([]);

  // Estado de anexo de vídeo para cada card
  const [attachingVideoIndex, setAttachingVideoIndex] = useState<number | null>(null);
  const [isExtractingCardVideo, setIsExtractingCardVideo] = useState(false);

  const [isCloud, setIsCloud] = useState(false);

  const stopRenderPolling = useCallback(() => {
    if (renderPollRef.current) {
      clearInterval(renderPollRef.current);
      renderPollRef.current = null;
    }
  }, []);

  useEffect(() => {
    setIsCloud(window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1");
    return () => {
      stopRenderPolling();
    };
  }, [stopRenderPolling]);

  // Carrega contador da biblioteca + dispara autogen se veio do botão "Gerar Vídeo 16:9 dos Mais Clicados"
  useEffect(() => {
    fetch("/api/admin/youtube/library")
      .then((r) => safeResponseJson(r))
      .then((data) => {
        if (data?.counts?.all !== undefined) {
          setLibraryCount(data.counts.all);
        }
      })
      .catch(() => {});

    if (initialAutogen && initialSource === "most_clicked" && !autoGenTriggeredRef.current) {
      autoGenTriggeredRef.current = true;
      handleGenerate({
        sourceOverride: "most_clicked",
        daysOverride: initialDays,
        countOverride: initialCount,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const coverageItems: CoverageProductItem[] = useMemo(() => {
    if (!result) return [];
    return result.products.map((p, idx) => ({
      index: idx,
      number: idx + 1,
      name: p.name,
      shopeeUrl: resolveProductShopeeUrl(p),
      hasVideo: Boolean(p.sellerVideoUrl || p.videoUrl),
    }));
  }, [result]);

  const viralTitlesList = useMemo(() => {
    if (!result) return [];
    if (Array.isArray(result.viralTitles) && result.viralTitles.length > 0) {
      return result.viralTitles;
    }
    return generateHighCtrTitles({ theme: result.title, products: result.products });
  }, [result]);

  const pinnedCommentText = useMemo(() => {
    if (!result) return "";
    if (result.pinnedComment && result.pinnedComment.trim()) return result.pinnedComment;
    return generatePinnedComment({ theme: result.title, siteUrl, products: result.products });
  }, [result, siteUrl]);

  const promoAdCopy = useMemo(() => {
    if (!result) return null;
    return buildPromoAdCopy({
      titleOrProduct: result.title,
      benefitHint: `${result.products.length} achadinhos testados com link oficial.`,
      siteUrl,
    });
  }, [result, siteUrl]);

  async function handleGenerate(overrides?: {
    sourceOverride?: "auto" | "flash" | "most_clicked" | "search" | "post" | "category" | "youtube";
    daysOverride?: number;
    countOverride?: number;
  }) {
    setLoading(true);
    setError("");
    setResult(null);
    setVideoResult(null);
    setRenderJob(null);
    setDiscardedIds([]);

    const activeSource = overrides?.sourceOverride ?? source;
    const activeDays = overrides?.daysOverride ?? mostClickedDays;
    const safeCount = clampVideoProductCount(overrides?.countOverride ?? productCount);
    const body: any = {
      siteUrl,
      source: activeSource,
      productCount: safeCount,
      genre: selectedGenre === "custom" ? "smart" : selectedGenre,
      searchQuery: (activeSource === "search" || selectedGenre === "custom") ? searchQuery.trim() : undefined,
    };
    if (activeSource === "most_clicked") body.days = activeDays;
    if (activeSource === "flash") body.flashDeals = true;
    if (activeSource === "search") {
      if (!searchQuery.trim()) {
        setError("Por favor, digite um termo ou nicho para buscar na Shopee.");
        setLoading(false);
        return;
      }
      body.searchQuery = searchQuery.trim();
    }
    if (activeSource === "post" && selectedPostId) body.postId = selectedPostId;
    if (activeSource === "category" && selectedCategoryId) body.categoryId = selectedCategoryId;
    if (activeSource === "youtube") {
      if (!youtubeUrl.trim()) {
        setError("Por favor, cole a URL de um vídeo do YouTube.");
        setLoading(false);
        return;
      }
      body.youtubeUrl = youtubeUrl.trim();
    }

    try {
      const res = await fetch("/api/admin/youtube/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao gerar roteiro");
      setResult(data);
      setSiteShowcaseText(buildDefaultSiteShowcaseText(data.products?.length || safeCount));
      setActiveTab("script");
      setScriptViewMode(data.techZoneData ? "editor" : "raw");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleExtractAllVideos() {
    if (!result || result.products.length === 0) return;
    if (isCloud) {
      setVideoError("A extração automática em lote com navegador roda no computador local (http://localhost:3000/admin/youtube). Na nuvem, anexe os links de vídeo manualmente em cada card.");
      return;
    }
    setExtractingBatch(true);
    setVideoError("");
    setReplaceNotice(null);

    try {
      const res = await fetch("/api/admin/youtube/extract-videos-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products: result.products }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro na extração em lote");

      if (Array.isArray(data.products)) {
        setResult((prev) => (prev ? { ...prev, products: data.products } : prev));
      }
      setReplaceNotice(
        data.missingCount === 0
          ? `Extração concluída: 100% dos ${data.withVideoCount} produtos já estão com vídeo real da Shopee prontos para renderizar!`
          : `Extração concluída: ${data.withVideoCount} de ${result.products.length} produtos com vídeo real. ${data.missingCount} produto(s) listado(s) no painel acima precisam de anexo manual ou troca.`
      );
    } catch (e: any) {
      setVideoError(e.message || "Falha ao extrair vídeos em lote");
    } finally {
      setExtractingBatch(false);
    }
  }

  async function handleGenerateVideo() {
    if (!result) return;
    if (isCloud) {
      setVideoError("A renderização de vídeos com FFmpeg e voz humana roda no seu computador local (http://localhost:3000/admin/youtube) para utilizar o processador da sua máquina com performance máxima e custo zero. Aqui na nuvem, você pode gerar roteiros, descrições, títulos e tags livremente!");
      return;
    }

    stopRenderPolling();
    setGeneratingVideo(true);
    setVideoError("");
    setRenderJob(null);

    try {
      let scriptTexts: string[] | undefined = undefined;
      if (result.techZoneData && result.techZoneData.items?.length === result.products.length) {
        scriptTexts = [
          result.techZoneData.introNarration,
          ...result.techZoneData.items.map((it) => it.narration),
          result.techZoneData.outroNarration,
        ];
      }

      const productsWithHooks = result.products.map((p, idx) => ({
        ...p,
        hook: result.techZoneData?.items?.[idx]?.hook || undefined,
        isChampion: Boolean(result.techZoneData?.items?.[idx]?.isChampion || idx === 0),
      }));

      const res = await fetch("/api/admin/youtube/generate-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          products: productsWithHooks,
          productCount: productsWithHooks.length,
          theme: result.title,
          siteUrl,
          withAudio: includeAudio,
          withMusic,
          cutPacing,
          showPricesOnCards,
          includeSiteShowcase,
          siteShowcaseText: includeSiteShowcase ? siteShowcaseText : null,
          voiceId,
          requireAllVideos,
          async: true,
          scriptTexts,
          viralTitles: viralTitlesList,
          youtubeDescription: result.youtubeDescription,
          pinnedComment: pinnedCommentText,
          tags: result.tags,
          fullScript: result.fullScript,
        }),
      });

      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao iniciar renderização do vídeo");

      // Fluxo assíncrono com polling ao vivo (sem timeout HTTP)
      if (data.async && data.jobId) {
        if (data.job) setRenderJob(data.job);

        const jobId = String(data.jobId);
        renderPollRef.current = setInterval(async () => {
          try {
            const pollRes = await fetch(`/api/admin/youtube/generate-video?jobId=${encodeURIComponent(jobId)}`);
            const pollData = await safeResponseJson(pollRes);
            if (!pollRes.ok || !pollData.job) {
              stopRenderPolling();
              setGeneratingVideo(false);
              setVideoError(pollData.error || "Conexão perdida com o job de renderização.");
              return;
            }

            const job: RenderJobState = pollData.job;
            setRenderJob(job);

            if (job.status === "done" && job.result) {
              stopRenderPolling();
              setGeneratingVideo(false);
              setVideoResult(job.result);
              const finalChapters = job.result.chapters;
              if (Array.isArray(finalChapters) && finalChapters.length > 0) {
                setResult((prev) =>
                  prev
                    ? {
                        ...prev,
                        youtubeDescription: injectChaptersIntoDescription(prev.youtubeDescription, finalChapters),
                      }
                    : prev
                );
              }
              setLibraryCount((c) => c + 1);
              setActiveTab("video");
            } else if (job.status === "error") {
              stopRenderPolling();
              setGeneratingVideo(false);
              setVideoError(job.error || "Falha durante a renderização.");
            } else if (job.status === "cancelled") {
              stopRenderPolling();
              setGeneratingVideo(false);
              setVideoError("Renderização cancelada pelo operador.");
            }
          } catch (pollErr: any) {
            console.warn("Polling aviso:", pollErr?.message);
          }
        }, 2000);
        return;
      }

      // Fallback síncrono caso o servidor retorne direto
      setVideoResult(data);
      if (Array.isArray(data.chapters) && data.chapters.length > 0) {
        setResult((prev) =>
          prev
            ? {
                ...prev,
                youtubeDescription: injectChaptersIntoDescription(prev.youtubeDescription, data.chapters),
              }
            : prev
        );
      }
      setActiveTab("video");
      setGeneratingVideo(false);
    } catch (e: any) {
      setVideoError(e.message);
      setGeneratingVideo(false);
    }
  }

  async function handleCancelRender() {
    if (!renderJob?.jobId) return;
    try {
      await fetch(`/api/admin/youtube/generate-video?jobId=${encodeURIComponent(renderJob.jobId)}`, {
        method: "DELETE",
      });
    } catch {}
    stopRenderPolling();
    setGeneratingVideo(false);
    setRenderJob((prev) => (prev ? { ...prev, status: "cancelled", stage: "Cancelado pelo usuário" } : null));
  }

  async function handleGenerateShorts(product: ScriptProduct, index: number) {
    if (isCloud) {
      setVideoError("A renderização de Shorts verticais com FFmpeg e voz humana roda no seu computador local (http://localhost:3000/admin/youtube) para utilizar o processador da sua máquina com performance máxima e custo zero. Aqui na nuvem, você pode gerar roteiros, descrições e tags livremente!");
      return;
    }
    setGeneratingShortsIndex(index);
    setVideoError("");

    try {
      const res = await fetch("/api/admin/youtube/generate-shorts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product,
          siteUrl,
          withAudio: includeAudio,
          withMusic,
          voiceId,
        }),
      });

      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao renderizar Shorts");

      setShortsResults((prev) => ({ ...prev, [index]: data }));
      setShortsModal({ videoUrl: data.videoUrl, filename: data.filename, productName: product.name });
      setLibraryCount((c) => c + 1);
    } catch (e: any) {
      setVideoError(e.message);
    } finally {
      setGeneratingShortsIndex(null);
    }
  }

  function handleReorderProduct(index: number, direction: ReorderDirection) {
    setResult((prev) => {
      if (!prev || prev.products.length <= 1) return prev;
      const reorderedProducts = reorderItemsImmutable(prev.products, index, direction);
      let nextTechZone = prev.techZoneData;
      if (prev.techZoneData && prev.techZoneData.items.length === prev.products.length) {
        const reorderedItems = reorderItemsImmutable(prev.techZoneData.items, index, direction).map((it, idx) => ({
          ...it,
          number: idx + 1,
          isChampion: idx === 0,
        }));
        nextTechZone = {
          ...prev.techZoneData,
          championProductIndex: 0,
          items: reorderedItems,
        };
      }
      const nextDescription = rebuildDescriptionForProducts(reorderedProducts, prev.title, siteUrl, videoResult?.chapters);
      const nextPinned = generatePinnedComment({ theme: prev.title, siteUrl, products: reorderedProducts });
      const nextFullScript = nextTechZone
        ? rebuildFullScriptFromTechZone(nextTechZone, siteShowcaseText, includeSiteShowcase)
        : prev.fullScript;

      return {
        ...prev,
        products: reorderedProducts,
        techZoneData: nextTechZone,
        youtubeDescription: nextDescription,
        pinnedComment: nextPinned,
        fullScript: nextFullScript,
      };
    });
    setShortsResults({});
  }

  function handleRemoveProductOnly(index: number) {
    if (!result || result.products.length <= 1) {
      alert("O vídeo precisa ter pelo menos 1 produto. Use 'Trocar por outro' se quiser substituir este item.");
      return;
    }
    setResult((prev) => {
      if (!prev) return prev;
      const nextProducts = prev.products.filter((_, idx) => idx !== index);
      let nextTechZone = prev.techZoneData;
      if (prev.techZoneData && prev.techZoneData.items.length === prev.products.length) {
        const nextItems = prev.techZoneData.items
          .filter((_, idx) => idx !== index)
          .map((it, idx) => ({ ...it, number: idx + 1, isChampion: idx === 0 }));
        nextTechZone = { ...prev.techZoneData, championProductIndex: 0, items: nextItems };
      }
      const nextDescription = rebuildDescriptionForProducts(nextProducts, prev.title, siteUrl);
      const nextPinned = generatePinnedComment({ theme: prev.title, siteUrl, products: nextProducts });
      const nextFullScript = nextTechZone
        ? rebuildFullScriptFromTechZone(nextTechZone, siteShowcaseText, includeSiteShowcase)
        : prev.fullScript;

      return {
        ...prev,
        productCount: nextProducts.length,
        products: nextProducts,
        techZoneData: nextTechZone,
        youtubeDescription: nextDescription,
        pinnedComment: nextPinned,
        fullScript: nextFullScript,
      };
    });
    setShortsResults({});
    setReplaceNotice(`Produto #${index + 1} removido da lista. Roteiro, descrição e comentário fixado atualizados!`);
  }

  async function handleAddManualProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!result || !addProductInput.trim()) return;
    if (result.products.length >= MAX_VIDEO_PRODUCTS) {
      alert(`Limite máximo de ${MAX_VIDEO_PRODUCTS} produtos por vídeo atingido.`);
      return;
    }

    setAddingProduct(true);
    setReplaceNotice(null);
    try {
      const res = await fetch("/api/admin/youtube/add-product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queryOrUrl: addProductInput.trim(),
          position: result.products.length + 1,
          siteUrl,
          extractVideo: !isCloud,
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao adicionar produto");

      const addedProduct: ScriptProduct = data.product;
      const addedItem: TechZoneScriptItem | undefined = data.scriptItem;

      setResult((prev) => {
        if (!prev) return prev;
        const nextProducts = [...prev.products, addedProduct];
        let nextTechZone = prev.techZoneData;
        if (prev.techZoneData && addedItem) {
          nextTechZone = {
            ...prev.techZoneData,
            items: [...prev.techZoneData.items, { ...addedItem, number: nextProducts.length }],
          };
        }
        const nextDescription = rebuildDescriptionForProducts(nextProducts, prev.title, siteUrl);
        const nextPinned = generatePinnedComment({ theme: prev.title, siteUrl, products: nextProducts });
        const nextFullScript = nextTechZone
          ? rebuildFullScriptFromTechZone(nextTechZone, siteShowcaseText, includeSiteShowcase)
          : prev.fullScript;

        return {
          ...prev,
          productCount: nextProducts.length,
          products: nextProducts,
          techZoneData: nextTechZone,
          youtubeDescription: nextDescription,
          pinnedComment: nextPinned,
          fullScript: nextFullScript,
        };
      });

      setAddProductInput("");
      setReplaceNotice(
        `Produto "${addedProduct.name.slice(0, 45)}..." adicionado na posição #${result.products.length + 1}${addedProduct.sellerVideoUrl ? " (já com vídeo real!)" : ""}!`
      );
    } catch (err: any) {
      alert("Erro ao adicionar produto: " + (err.message || "Tente outro termo ou link da Shopee."));
    } finally {
      setAddingProduct(false);
    }
  }

  const handleReceiveProductFromShorts = useCallback(
    (incoming: {
      id?: string;
      itemId?: string;
      shopId?: string;
      name: string;
      price: number;
      imageUrl: string;
      link: string;
      ratingStar?: number;
      sales?: number;
      discount?: number;
      sellerVideoUrl?: string | null;
    }) => {
      const normalized: ScriptProduct = {
        id: incoming.id || incoming.itemId || `manual-${Date.now()}`,
        itemId: incoming.itemId,
        shopId: incoming.shopId,
        categoryName: "Enviado da Esteira Shorts",
        name: incoming.name,
        price: Number(incoming.price) || 0,
        imageUrl: incoming.imageUrl,
        link: incoming.link,
        affiliateLink: incoming.link,
        ratingStar: incoming.ratingStar || 4.9,
        sales: incoming.sales || 0,
        discount: incoming.discount ?? null,
        sellerVideoUrl: incoming.sellerVideoUrl || null,
        videoUrl: incoming.sellerVideoUrl || null,
      };

      const makeItem = (pos: number): TechZoneScriptItem => ({
        number: pos,
        productName: normalized.name,
        shortName: normalized.name.slice(0, 34),
        hook: pos === 1 ? "COMEÇANDO NO TOPO!" : "ACHADINHO VIRAL!",
        narration: `Na posição número ${pos}, olha esse achadinho que tá bombando na Shopee: ${normalized.name.slice(0, 58)}, saindo na faixa de ${normalized.price > 0 ? `R$ ${normalized.price.toFixed(2).replace(".", ",")}` : "um preço excelente"}. O link oficial tá na descrição!`,
        priceSpoken: normalized.price > 0 ? `R$ ${normalized.price.toFixed(2).replace(".", ",")}` : "",
        salesHighlight: normalized.sales ? `${normalized.sales} vendidos` : "Em alta",
        isChampion: pos === 1,
        isBestValue: false,
      });

      setResult((prev) => {
        if (!prev) {
          const products = [normalized];
          const techZoneData = {
            introNarration: "Bora conferir essa seleção especial de achadinhos da Shopee com vídeo real funcionando na prática! Todos os links verificados estão na descrição.",
            outroNarration: "E aí, qual desses achadinhos você mais curtiu? Comenta aqui embaixo, deixa o like e se inscreve no canal Achadinhos do Dia pra não perder as próximas ofertas!",
            championProductIndex: 0,
            items: [makeItem(1)],
          };
          const title = "Top Achadinhos Virais da Shopee (Seleção Personalizada)";
          const showcase = buildDefaultSiteShowcaseText(1);
          setSiteShowcaseText(showcase);
          return {
            title,
            viralTitles: generateHighCtrTitles({ theme: "Achadinhos Virais", products }),
            pinnedComment: generatePinnedComment({ theme: title, siteUrl, products }),
            productCount: 1,
            techZoneData,
            fullScript: rebuildFullScriptFromTechZone(techZoneData, showcase, includeSiteShowcase),
            youtubeDescription: rebuildDescriptionForProducts(products, title, siteUrl),
            thumbnailSuggestion: "Use foto do produto #1 com selo TOP ACHADINHOS e preço em destaque.",
            tags: ["achadinhos da shopee", "shopee", "ofertas shopee", "achadinhos do dia"],
            products,
          };
        }

        const exists = prev.products.some(
          (p) => (normalized.itemId && p.itemId === normalized.itemId) || p.name === normalized.name
        );
        if (exists) return prev;

        const nextProducts = [...prev.products, normalized];
        const nextTechZone = prev.techZoneData
          ? {
              ...prev.techZoneData,
              items: [...prev.techZoneData.items, makeItem(nextProducts.length)],
            }
          : undefined;
        return {
          ...prev,
          productCount: nextProducts.length,
          products: nextProducts,
          techZoneData: nextTechZone,
          youtubeDescription: rebuildDescriptionForProducts(nextProducts, prev.title, siteUrl),
          pinnedComment: generatePinnedComment({ theme: prev.title, siteUrl, products: nextProducts }),
          fullScript: nextTechZone
            ? rebuildFullScriptFromTechZone(nextTechZone, siteShowcaseText, includeSiteShowcase)
            : prev.fullScript,
        };
      });

      setPipelineToast(`"${incoming.name.slice(0, 42)}..." enviado para a fila do Vídeo Longo 16:9!`);
    },
    [siteUrl, siteShowcaseText, includeSiteShowcase]
  );

  function updateTechZoneField(updater: (tz: NonNullable<ScriptResult["techZoneData"]>) => NonNullable<ScriptResult["techZoneData"]>) {
    setResult((prev) => {
      if (!prev || !prev.techZoneData) return prev;
      const nextTz = updater(prev.techZoneData);
      return {
        ...prev,
        techZoneData: nextTz,
        fullScript: rebuildFullScriptFromTechZone(nextTz, siteShowcaseText, includeSiteShowcase),
      };
    });
  }

  async function handleReplaceProduct(index: number, newGenre?: string) {
    if (!result || !result.products[index]) return;
    const prodToRemove = result.products[index];
    setReplacingProductIndex(index);
    setReplaceNotice(null);

    // Acumula IDs e dados do produto removido no histórico da sessão
    const toBlacklist = [
      prodToRemove.id,
      prodToRemove.itemId,
      prodToRemove.slug,
      prodToRemove.name,
    ].filter(Boolean).map(String);

    const updatedDiscarded = Array.from(new Set([...discardedIds, ...toBlacklist]));
    setDiscardedIds(updatedDiscarded);

    try {
      const allProductIds = result.products
        .flatMap((p: any) => [p.id, p.itemId])
        .filter(Boolean)
        .map(String);
      const allProductSlugs = result.products.map((p: any) => p.slug).filter(Boolean).map(String);
      const hasExplicitGenre = Boolean(newGenre && newGenre !== "mesma");

      const res = await fetch("/api/admin/youtube/replace-product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productToRemove: prodToRemove,
          currentProductIds: Array.from(new Set([...allProductIds, ...updatedDiscarded])),
          currentProductSlugs: Array.from(new Set([...allProductSlugs, ...updatedDiscarded])),
          positionIndex: index,
          targetGenre: hasExplicitGenre ? newGenre : undefined,
          searchQuery:
            !hasExplicitGenre && (source === "search" || selectedGenre === "custom") && searchQuery.trim()
              ? searchQuery.trim()
              : undefined,
          activeGenre:
            !hasExplicitGenre && selectedGenre && selectedGenre !== "custom" && selectedGenre !== "smart"
              ? selectedGenre
              : undefined,
          activeCategoryId:
            !hasExplicitGenre && source === "category" && selectedCategoryId
              ? selectedCategoryId
              : undefined,
          siteUrl,
          theme: result.title,
          allProducts: result.products,
          techZoneData: result.techZoneData,
        }),
      });

      const data = await safeResponseJson(res);
      if (!res.ok) throw new Error(data.error || "Erro ao substituir produto");

      // Adiciona o produto recebido também para nunca mais ser repetido nesta sessão
      if (data.replacement) {
        const replacementKeys = [data.replacement.id, data.replacement.itemId, data.replacement.slug].filter(Boolean).map(String);
        setDiscardedIds((prev) => Array.from(new Set([...prev, ...replacementKeys])));
      }

      setResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          products: data.updatedProducts,
          techZoneData: data.techZoneData,
          youtubeDescription: data.updatedDescription,
          pinnedComment: data.pinnedComment || prev.pinnedComment,
          fullScript: data.fullScript,
          tags: data.tags,
        };
      });

      // Limpa Shorts previamente gerado para essa posição substituída
      setShortsResults((prev) => {
        const next = { ...prev };
        delete next[index];
        return next;
      });

      // Se já havia um vídeo compilado, avisa que o roteiro foi atualizado
      if (videoResult) {
        setVideoResult(null);
      }

      setReplaceNotice(
        `Produto #${index + 1} substituído com sucesso por "${data.replacement.name.slice(0, 42)}..." da categoria ${data.categoryName}!`
      );
    } catch (err: any) {
      alert("Erro ao excluir e substituir produto: " + (err.message || "Tente novamente."));
    } finally {
      setReplacingProductIndex(null);
    }
  }

  function handleAttachVideoToProduct(index: number, videoUrlToAttach: string) {
    if (!result || !result.products[index]) return;
    setResult((prev) => {
      if (!prev) return prev;
      const updated = [...prev.products];
      updated[index] = {
        ...updated[index],
        sellerVideoUrl: videoUrlToAttach,
        videoUrl: videoUrlToAttach,
      };
      return { ...prev, products: updated };
    });
    setAttachingVideoIndex(null);
  }

  async function handleCardVideoUpload(e: React.ChangeEvent<HTMLInputElement>, index: number) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsExtractingCardVideo(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch("/api/admin/video/upload", { method: "POST", body: formData });
      const data = await safeResponseJson(res);
      if (data.success && data.videoUrl) {
        handleAttachVideoToProduct(index, data.videoUrl);
      } else {
        throw new Error(data.error || "Falha no envio do vídeo");
      }
    } catch (err: any) {
      alert("Erro ao enviar vídeo: " + err.message);
    } finally {
      setIsExtractingCardVideo(false);
      e.target.value = "";
    }
  }

  async function handleCardImportLatestDownload(index: number) {
    setIsExtractingCardVideo(true);
    try {
      const cardProd = result?.products?.[index] as { id?: string } | undefined;
      const res = await fetch("/api/admin/video/import-latest-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: typeof cardProd?.id === "string" ? cardProd.id : undefined,
          maxAgeMinutes: 120,
        }),
      });
      if (res.status === 401) {
        alert("Sua sessão de administrador expirou. Vamos abrir /login para autenticar novamente.");
        if (typeof window !== "undefined") {
          window.location.href = "/login?redirect=/admin/youtube";
        }
        return;
      }
      const data = await safeResponseJson(res);
      if (data.success && data.videoUrl) {
        handleAttachVideoToProduct(index, data.videoUrl);
      } else {
        throw new Error(data.error || "Nenhum vídeo recente encontrado na pasta Downloads.");
      }
    } catch (err: any) {
      alert("Erro ao puxar vídeo dos Downloads: " + err.message);
    } finally {
      setIsExtractingCardVideo(false);
    }
  }

  const tabStyle = (active: boolean) => ({
    padding: "8px 18px", borderRadius: "10px", fontWeight: 700,
    fontSize: "0.88rem", cursor: "pointer", border: "none",
    background: active ? "#FF5722" : "#f1f5f9",
    color: active ? "#fff" : "#64748b",
  });

  return (
    <div style={{ padding: "3rem", color: "#000" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: "16px", marginBottom: "1.5rem" }}>
        <img
          src="/logo.png"
          alt="Canal Achadinhos do Dia"
          style={{ width: "54px", height: "54px", borderRadius: "50%", objectFit: "cover", border: "2px solid #0066FF", boxShadow: "0 0 14px rgba(0, 102, 255, 0.35)", flexShrink: 0 }}
        />
        <div>
          <h1 style={{ fontFamily: "var(--font-outfit)", fontSize: "2.2rem", fontWeight: 800, margin: 0 }}>
            Gerador de Roteiro e Vídeo YouTube
          </h1>
          <p style={{ margin: 0, color: "#64748b", fontWeight: 500 }}>
            Gera roteiro natural humano, descrição, tags e renderiza vídeo MP4 pronto para o canal dark.
          </p>
        </div>
      </div>

      {isCloud && (
        <div style={{
          background: "linear-gradient(135deg, #fefce8 0%, #fef9c3 100%)",
          border: "1px solid #fef08a",
          borderRadius: "16px",
          padding: "1rem 1.4rem",
          marginBottom: "2rem",
          display: "flex",
          alignItems: "flex-start",
          gap: "12px",
          color: "#854d0e"
        }}>
          <span style={{ fontSize: "1.5rem", lineHeight: 1 }}>☁️</span>
          <div>
            <div style={{ fontWeight: 800, fontSize: "0.95rem", marginBottom: "4px" }}>
              Modo Nuvem (Vercel) Ativo
            </div>
            <div style={{ fontSize: "0.85rem", color: "#713f12", lineHeight: 1.5 }}>
              A geração de roteiros humanos, descrições para YouTube, títulos High-CTR, comentários fixados e esteira de links Shopee funcionam 100% online. Para <strong>renderizar os arquivos de vídeo MP4</strong> com narração humana brasileira (Gemini 3.8 TTS + FFmpeg Full HD), utilize o painel no seu computador local em <code>http://localhost:3000/admin/youtube</code>.
            </div>
          </div>
        </div>
      )}

      {/* Switcher de Seções limpo (1 linha, sem ícone duplicado) */}
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "1.75rem",
          background: "#f8fafc",
          padding: "6px",
          borderRadius: "16px",
          border: "1px solid #e2e8f0",
        }}
      >
        <button
          type="button"
          onClick={() => setMainSection("pipeline")}
          style={{
            padding: "10px 18px",
            borderRadius: "12px",
            border: "none",
            background: mainSection === "pipeline" ? "linear-gradient(135deg, #09090b 0%, #18181b 100%)" : "transparent",
            color: mainSection === "pipeline" ? "#fff" : "#475569",
            fontWeight: 800,
            fontSize: "0.88rem",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            whiteSpace: "nowrap",
            boxShadow: mainSection === "pipeline" ? "0 4px 12px rgba(0,0,0,0.18)" : "none",
          }}
        >
          <Smartphone size={17} color={mainSection === "pipeline" ? "#FF5722" : "currentColor"} />
          <span>Shorts / Reels (9:16)</span>
        </button>

        <button
          type="button"
          onClick={() => setMainSection("youtube")}
          style={{
            padding: "10px 18px",
            borderRadius: "12px",
            border: "none",
            background: mainSection === "youtube" ? "linear-gradient(135deg, #FF5722 0%, #FF7A00 100%)" : "transparent",
            color: mainSection === "youtube" ? "#fff" : "#475569",
            fontWeight: 800,
            fontSize: "0.88rem",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            whiteSpace: "nowrap",
            boxShadow: mainSection === "youtube" ? "0 4px 12px rgba(255,87,34,0.28)" : "none",
          }}
        >
          <Film size={17} />
          <span>Vídeo Longo YouTube (16:9)</span>
          {result && (
            <span
              style={{
                fontSize: "0.7rem",
                background: mainSection === "youtube" ? "rgba(255,255,255,0.22)" : "#ffedd5",
                color: mainSection === "youtube" ? "#fff" : "#c2410c",
                padding: "2px 7px",
                borderRadius: "999px",
                fontWeight: 900,
              }}
            >
              {result.products.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMainSection("library")}
          style={{
            padding: "10px 18px",
            borderRadius: "12px",
            border: "none",
            background: mainSection === "library" ? "#0f172a" : "transparent",
            color: mainSection === "library" ? "#fff" : "#475569",
            fontWeight: 800,
            fontSize: "0.88rem",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            whiteSpace: "nowrap",
            boxShadow: mainSection === "library" ? "0 4px 12px rgba(15,23,42,0.22)" : "none",
          }}
        >
          <FolderOpen size={17} />
          <span>Biblioteca de Vídeos</span>
          {libraryCount > 0 && (
            <span
              style={{
                fontSize: "0.7rem",
                background: mainSection === "library" ? "rgba(255,255,255,0.22)" : "#e2e8f0",
                color: mainSection === "library" ? "#fff" : "#334155",
                padding: "2px 7px",
                borderRadius: "999px",
                fontWeight: 900,
              }}
            >
              {libraryCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMainSection("community")}
          style={{
            padding: "10px 18px",
            borderRadius: "12px",
            border: "none",
            background: mainSection === "community" ? "linear-gradient(135deg, #16a34a 0%, #059669 100%)" : "transparent",
            color: mainSection === "community" ? "#fff" : "#475569",
            fontWeight: 800,
            fontSize: "0.88rem",
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            whiteSpace: "nowrap",
            boxShadow: mainSection === "community" ? "0 4px 12px rgba(22,163,74,0.28)" : "none",
          }}
        >
          <MessageSquare size={17} />
          <span>Posts Comunidade</span>
        </button>
      </div>

      {pipelineToast && (
        <div
          style={{
            background: "#f0fdf4",
            border: "1px solid #86efac",
            borderRadius: "14px",
            padding: "0.85rem 1.2rem",
            marginBottom: "1.25rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
            color: "#166534",
            fontSize: "0.88rem",
            fontWeight: 700,
          }}
        >
          <span>✅ {pipelineToast}</span>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => {
                setMainSection("youtube");
                setPipelineToast(null);
              }}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: "none",
                background: "#16a34a",
                color: "#fff",
                fontWeight: 800,
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              Abrir Vídeo Longo 16:9 →
            </button>
            <button
              type="button"
              onClick={() => setPipelineToast(null)}
              style={{ background: "none", border: "none", color: "#166534", cursor: "pointer" }}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {mainSection === "pipeline" ? (
        <DarkVideoPipeline
          onSendToLongVideo={handleReceiveProductFromShorts}
          initialTab={initialPipelineTab}
          initialDays={initialDays}
          initialProduct={initialPipelineProduct}
        />
      ) : mainSection === "library" ? (
        <VideoLibraryPanel onCountChange={setLibraryCount} />
      ) : mainSection === "community" ? (
        <CommunityPostGenerator />
      ) : (
        <>
      {/* Config Panel */}
      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "20px", padding: "2rem", marginBottom: "2rem", boxShadow: "0 4px 12px rgba(0,0,0,0.03)" }}>
        <h2 style={{ fontSize: "1.1rem", fontWeight: 800, marginBottom: "1.5rem", color: "#0f172a" }}>⚙️ Configurações</h2>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1.25rem" }}>
          {/* Source */}
          <div>
            <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
              Fonte dos produtos
            </label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as any)}
              style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
            >
              <option value="auto">🔥 Automático — Top vendas (Live Shopee)</option>
              <option value="most_clicked">📈 Produtos Mais Clicados do Site (Dados Reais)</option>
              <option value="flash">⚡ Ofertas Relâmpago do Dia (Maiores Descontos)</option>
              <option value="search">🔍 Buscar Nicho Direto na Shopee (Live API)</option>
              <option value="youtube">🎥 A partir de um Vídeo do YouTube (Identificar Produtos)</option>
              <option value="post">📝 A partir de um artigo do blog</option>
              <option value="category">📂 A partir de uma categoria</option>
            </select>
          </div>

          {/* Seletor de Período para Produtos Mais Clicados */}
          {source === "most_clicked" && (
            <div>
              <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
                📅 Período dos Cliques no Site
              </label>
              <select
                value={mostClickedDays}
                onChange={(e) => setMostClickedDays(parseInt(e.target.value, 10))}
                style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              >
                <option value={7}>Últimos 7 dias</option>
                <option value={30}>Últimos 30 dias</option>
                <option value={90}>Últimos 90 dias</option>
                <option value={0}>Todo o período (acumulado)</option>
              </select>
            </div>
          )}

          {/* Seletor de Gênero / Nicho para garantir produtos do mesmo gênero */}
          {(source === "auto" || source === "flash" || source === "search") && (
            <div>
              <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
                🎯 Gênero / Nicho do Vídeo (Produtos do mesmo tema)
              </label>
              <select
                value={selectedGenre}
                onChange={(e) => setSelectedGenre(e.target.value)}
                style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              >
                <option value="smart">✨ Inteligente (IA escolhe um gênero vencedor do dia)</option>
                <option value="techzone">🤖 Produtos TechZone (Invenções & Gadgets Virais)</option>
                <option value="natal">🎄 Natal & Decoração Festiva</option>
                <option value="cozinha">🍳 Casa, Cozinha & Utensílios Práticos</option>
                <option value="tecnologia">📱 Tecnologia & Gadgets Inteligentes</option>
                <option value="organizacao">🧹 Organização & Casa</option>
                <option value="beleza">💄 Beleza, Skincare & Cuidados</option>
                <option value="moda">👟 Moda & Calçados em Alta</option>
                <option value="infantil">🧸 Infantil & Brinquedos Criativos</option>
                <option value="ferramentas">🛠️ Ferramentas & Automotivo</option>
                <option value="fitness">💪 Fitness & Vida Saudável</option>
                <option value="custom">✍️ Digitar Nicho ou Termo Específico...</option>
              </select>
            </div>
          )}

          {/* Atalho 1-clique: Buscas em Alta Hoje na Shopee */}
          {dailyTrendingTerms.length > 0 && (
            <div
              style={{
                gridColumn: "span 2",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "6px",
                padding: "9px 12px",
                borderRadius: "12px",
                background: "#fff7f2",
                border: "1px solid rgba(255, 87, 34, 0.22)",
              }}
            >
              <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#ee4d2d", marginRight: "4px" }}>
                🔥 Buscas em alta hoje (1 clique):
              </span>
              {dailyTrendingTerms.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setSource("search");
                    setSelectedGenre("custom");
                    setSearchQuery(term);
                  }}
                  style={{
                    border: "1px solid rgba(255, 87, 34, 0.28)",
                    background: searchQuery === term && source === "search" ? "#FF5722" : "#fff",
                    color: searchQuery === term && source === "search" ? "#fff" : "#334155",
                    borderRadius: "999px",
                    padding: "4px 11px",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {term}
                </button>
              ))}
            </div>
          )}

          {/* Campo de Busca Direta por Nicho / Palavra-chave */}
          {(source === "search" || selectedGenre === "custom") && (
            <div style={{ gridColumn: "span 2" }}>
              <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
                🔎 Termo de Busca na Shopee (Live Search API)
              </label>
              <input
                type="text"
                placeholder="Ex: air fryer, gadgets inteligentes, fone bluetooth, organizadores, maquiagem..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              />
              <span style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "4px", display: "block" }}>
                ⚡ Busca direto na Open API da Shopee produtos reais mais vendidos desse nicho e converte automaticamente em links de afiliados.
              </span>
            </div>
          )}

          {/* YouTube Video URL input */}
          {source === "youtube" && (
            <div style={{ gridColumn: "span 2" }}>
              <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
                Link do Vídeo do YouTube
              </label>
              <input
                type="text"
                placeholder="Ex: https://www.youtube.com/watch?v=... ou https://youtu.be/..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              />
              <span style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "4px", display: "block" }}>
                💡 O sistema vai carregar o vídeo, identificar os produtos e links da Shopee, baixar as fotos em alta definição e montar o roteiro dinâmico do canal Achadinhos do Dia!
              </span>
            </div>
          )}

          {/* Post selector */}
          {source === "post" && (
            <div>
              <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
                Selecione o artigo
              </label>
              <select
                value={selectedPostId}
                onChange={(e) => setSelectedPostId(e.target.value)}
                style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              >
                <option value="">— Escolha um artigo —</option>
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>{p.title.slice(0, 55)}</option>
                ))}
              </select>
            </div>
          )}

          {/* Category selector */}
          {source === "category" && (
            <div>
              <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
                Selecione a categoria
              </label>
              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
              >
                <option value="">— Escolha uma categoria —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Site URL */}
          <div>
            <label style={{ display: "block", fontWeight: 700, fontSize: "0.85rem", color: "#475569", marginBottom: "6px" }}>
              URL do seu site
            </label>
            <input
              type="text"
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
              style={{ width: "100%", padding: "0.65rem 1rem", borderRadius: "12px", border: "1px solid #cbd5e1", fontSize: "0.9rem" }}
            />
          </div>

          {/* Quantidade de produtos no vídeo */}
          <div style={{ gridColumn: "1 / -1" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
              <label style={{ fontWeight: 700, fontSize: "0.85rem", color: "#475569" }}>
                🔢 Quantidade de produtos no vídeo (5, 8, 10, 12, 15, 20 ou personalizado)
              </label>
              <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#0369a1", background: "#e0f2fe", padding: "3px 10px", borderRadius: "999px" }}>
                ⏱️ Duração estimada: {estimateVideoDurationLabel(productCount)}
                {productCount >= 18 ? " • Ideal pro algoritmo YouTube" : ""}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              {VIDEO_COUNT_PRESETS.map((qty) => {
                const active = productCount === qty;
                return (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => setProductCount(qty)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: "10px",
                      border: active ? "2px solid #FF5722" : "1px solid #cbd5e1",
                      background: active ? "#FF5722" : "#f8fafc",
                      color: active ? "#fff" : "#334155",
                      fontWeight: 800,
                      fontSize: "0.88rem",
                      cursor: "pointer",
                      boxShadow: active ? "0 3px 10px rgba(255,87,34,0.28)" : "none",
                      transition: "all 0.15s ease",
                    }}
                  >
                    Top {qty}
                  </button>
                );
              })}
              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginLeft: "4px", background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "10px", padding: "4px 10px" }}>
                <span style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 700 }}>Outro:</span>
                <input
                  type="number"
                  min={MIN_VIDEO_PRODUCTS}
                  max={MAX_VIDEO_PRODUCTS}
                  value={productCount}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!Number.isNaN(v)) setProductCount(Math.min(MAX_VIDEO_PRODUCTS, Math.max(1, v)));
                  }}
                  onBlur={() => setProductCount(clampVideoProductCount(productCount))}
                  style={{ width: "54px", padding: "4px 6px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "0.88rem", fontWeight: 800, textAlign: "center" }}
                />
                <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>({MIN_VIDEO_PRODUCTS}–{MAX_VIDEO_PRODUCTS})</span>
              </div>
            </div>
          </div>
        </div>

        {(source === "auto" || source === "flash" || source === "search") && (
          <div style={{ marginTop: "1.25rem", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "10px 16px", borderRadius: "12px", fontSize: "0.85rem", color: "#166534", display: "flex", alignItems: "center", gap: "10px" }}>
            <span>⚡ <strong>Mecanismo Live Search Shopee Integrado:</strong> consulta em tempo real a API da Shopee e traz <strong>{clampVideoProductCount(productCount)} produtos</strong> focados no gênero selecionado, com links de afiliados oficiais pré-gerados.</span>
          </div>
        )}

        <div style={{ display: "flex", gap: "12px", marginTop: "1.5rem", flexWrap: "wrap" }}>
          <button
            onClick={() => handleGenerate()}
            disabled={loading}
            style={{
              display: "flex", alignItems: "center", gap: "8px",
              padding: "0.8rem 2rem", borderRadius: "14px",
              background: loading ? "#94a3b8" : "linear-gradient(135deg,#FF5722,#FF7A00)",
              color: "#fff", fontWeight: 800, fontSize: "1rem",
              border: "none", cursor: loading ? "not-allowed" : "pointer",
              boxShadow: "0 4px 16px rgba(255,87,34,0.3)",
            }}
          >
            <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
            {loading
              ? source === "youtube"
                ? "Analisando produtos e gerando roteiro do Achadinhos do Dia..."
                : "Gerando roteiro com IA..."
              : source === "youtube"
              ? "🔍 Identificar Produtos do Vídeo e Gerar Roteiro"
              : "🎬 1. Gerar Roteiro e Dados"}
          </button>
        </div>

        {error && (
          <div style={{ marginTop: "1rem", padding: "0.8rem 1.2rem", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "10px", color: "#991b1b", fontSize: "0.9rem" }}>
            ⚠️ {error}
          </div>
        )}
      </div>

      {/* Result */}
      {result && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

          {/* Stats row */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "1rem" }}>
            {[
              { label: "Produtos no vídeo", value: result.products.length, emoji: "🛍️" },
              {
                label: "Com vídeo real",
                value: `${coverageItems.filter((c) => c.hasVideo).length}/${result.products.length}`,
                emoji: "🎥",
              },
              { label: "Tags geradas", value: result.tags.length, emoji: "🏷️" },
              { label: "Links na descrição", value: result.products.length, emoji: "🔗" },
            ].map((s) => (
              <div key={s.label} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "1.25rem", textAlign: "center" }}>
                <div style={{ fontSize: "1.8rem" }}>{s.emoji}</div>
                <div style={{ fontSize: "2rem", fontWeight: 900, color: "#FF5722" }}>{s.value}</div>
                <div style={{ fontSize: "0.8rem", color: "#64748b", fontWeight: 600 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Estúdio Pro de Renderização, Cobertura 100% Vídeos Reais e Progresso Assíncrono */}
          <LongVideoRenderCard
            productCount={result.products.length}
            coverageItems={coverageItems}
            extractingBatch={extractingBatch}
            onExtractBatch={handleExtractAllVideos}
            onOpenAttachModal={(idx) => {
              setAttachingVideoIndex(idx);
            }}
            onReplaceProduct={(idx) => handleReplaceProduct(idx, "mesma")}
            voiceId={voiceId}
            onVoiceChange={setVoiceId}
            includeAudio={includeAudio}
            onIncludeAudioChange={setIncludeAudio}
            withMusic={withMusic}
            onWithMusicChange={setWithMusic}
            cutPacing={cutPacing}
            onCutPacingChange={setCutPacing}
            includeSiteShowcase={includeSiteShowcase}
            onIncludeSiteShowcaseChange={setIncludeSiteShowcase}
            showPricesOnCards={showPricesOnCards}
            onShowPricesOnCardsChange={setShowPricesOnCards}
            requireAllVideos={requireAllVideos}
            onRequireAllVideosChange={setRequireAllVideos}
            generatingVideo={generatingVideo}
            renderJob={renderJob}
            onStartRender={handleGenerateVideo}
            onCancelRender={handleCancelRender}
          />

          {videoError && (
            <div style={{ padding: "1rem 1.25rem", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "12px", color: "#991b1b", fontSize: "0.9rem" }}>
              ⚠️ {videoError}
            </div>
          )}

          {/* Títulos High-CTR (3 opções clicáveis para escolher o principal) */}
          <div style={{ background: "linear-gradient(135deg,#FF5722,#FF7A00)", borderRadius: "18px", padding: "1.5rem 2rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "6px" }}>
              <div style={{ fontSize: "0.75rem", color: "rgba(255,255,255,0.8)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                Título Principal do Vídeo (Clique abaixo para alternar entre 3 opções High-CTR)
              </div>
              <CopyButton text={result.title} label="Copiar título ativo" />
            </div>
            <div style={{ fontSize: "1.2rem", fontWeight: 900, color: "#fff", lineHeight: 1.3 }}>{result.title}</div>

            {viralTitlesList.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "12px" }}>
                {viralTitlesList.map((t, idx) => {
                  const selected = result.title === t;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setResult((prev) => (prev ? { ...prev, title: t } : prev))}
                      style={{
                        textAlign: "left",
                        padding: "8px 12px",
                        borderRadius: "10px",
                        border: selected ? "2px solid #fff" : "1px solid rgba(255,255,255,0.3)",
                        background: selected ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.14)",
                        color: "#fff",
                        fontSize: "0.82rem",
                        fontWeight: selected ? 800 : 600,
                        cursor: "pointer",
                      }}
                    >
                      {selected ? "✅ " : `Opção ${idx + 1}: `}
                      {t}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tabs */}
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "20px", overflow: "hidden" }}>
            <div style={{ display: "flex", gap: "8px", padding: "1.25rem 1.5rem", borderBottom: "1px solid #f1f5f9", flexWrap: "wrap" }}>
              <button style={tabStyle(activeTab === "video")} onClick={() => setActiveTab("video")}>
                <span style={{ display: "flex", alignItems: "center", gap: "6px" }}><Film size={15} /> Vídeo MP4 {videoResult ? "✅" : ""}</span>
              </button>
              <button style={tabStyle(activeTab === "script")} onClick={() => setActiveTab("script")}>
                <span style={{ display: "flex", alignItems: "center", gap: "6px" }}><FileText size={15} /> Roteiro Completo</span>
              </button>
              <button style={tabStyle(activeTab === "description")} onClick={() => setActiveTab("description")}>
                <span style={{ display: "flex", alignItems: "center", gap: "6px" }}><Play size={15} /> Descrição YouTube</span>
              </button>
              <button style={tabStyle(activeTab === "thumbnail")} onClick={() => setActiveTab("thumbnail")}>
                <span style={{ display: "flex", alignItems: "center", gap: "6px" }}><Image size={15} /> Thumbnail</span>
              </button>
              <button style={tabStyle(activeTab === "tags")} onClick={() => setActiveTab("tags")}>
                <span style={{ display: "flex", alignItems: "center", gap: "6px" }}><Tag size={15} /> Tags</span>
              </button>
            </div>

            <div style={{ padding: "1.5rem" }}>
              {activeTab === "video" && (
                <div>
                  {videoResult ? (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem", flexWrap: "wrap", gap: "10px" }}>
                        <div>
                          <span style={{ fontWeight: 800, fontSize: "1.1rem", color: "#0f172a", display: "block" }}>
                            🎉 Vídeo Padrão Pro pronto em Full HD! {videoResult.totalDurationFormatted ? `(${videoResult.totalDurationFormatted})` : ""}
                          </span>
                          <span style={{ fontSize: "0.85rem", color: "#64748b" }}>
                            1920x1080 H.264 yuv420p • {videoResult.voiceEngine || "Gemini 3.8 TTS"} • Cortes rápidos sem pausa • Capítulos atualizados na Descrição
                            {videoResult.cloudPublished ? " • ☁️ Publicado na Biblioteca do Site Principal!" : ""}
                          </span>
                        </div>

                        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                          <a
                            href={videoResult.videoUrl}
                            download={videoResult.filename}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "8px",
                              padding: "0.75rem 1.5rem",
                              borderRadius: "12px",
                              background: "#16a34a",
                              color: "#fff",
                              fontWeight: 700,
                              fontSize: "0.9rem",
                              textDecoration: "none",
                              boxShadow: "0 4px 12px rgba(22, 163, 74, 0.3)",
                            }}
                          >
                            <Download size={16} /> Baixar Vídeo ({videoResult.filename})
                          </a>
                          {videoResult.thumbnailUrl && (
                            <a
                              href={videoResult.thumbnailUrl}
                              download={videoResult.thumbnailFilename || "thumbnail-youtube.png"}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                                padding: "0.75rem 1.25rem",
                                borderRadius: "12px",
                                background: "#f97316",
                                color: "#fff",
                                fontWeight: 700,
                                fontSize: "0.9rem",
                                textDecoration: "none",
                              }}
                            >
                              <Image size={16} /> Baixar Thumbnail 1280×720
                            </a>
                          )}
                        </div>
                      </div>

                      {videoResult.thumbnailUrl && (
                        <div style={{ marginBottom: "1.25rem", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "1rem", display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                          <img
                            src={videoResult.thumbnailUrl}
                            alt="Thumbnail High-CTR gerada automaticamente"
                            style={{ width: "260px", aspectRatio: "16/9", objectFit: "cover", borderRadius: "10px", border: "2px solid #f97316" }}
                          />
                          <div>
                            <div style={{ fontWeight: 800, color: "#0f172a", marginBottom: "4px" }}>🖼️ Thumbnail High-CTR gerada automaticamente!</div>
                            <div style={{ fontSize: "0.84rem", color: "#64748b", maxWidth: "460px" }}>
                              Pronta para subir direto no YouTube Studio (1280×720). Os capítulos exatos do vídeo também já foram adicionados automaticamente na aba <strong>Descrição YouTube</strong>!
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Video Player */}
                      <div style={{ borderRadius: "16px", overflow: "hidden", background: "#000", boxShadow: "0 10px 30px rgba(0,0,0,0.15)", marginBottom: "1.5rem" }}>
                        <video
                          controls
                          src={videoResult.videoUrl}
                          style={{ width: "100%", maxHeight: "550px", display: "block" }}
                        />
                      </div>

                      {/* Workflow instructions */}
                      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "1.25rem" }}>
                        <h4 style={{ margin: "0 0 8px 0", fontSize: "0.95rem", fontWeight: 800, color: "#1e293b" }}>
                          💡 O vídeo já está com a narração gravada!
                        </h4>
                        <ol style={{ margin: 0, paddingLeft: "1.25rem", color: "#475569", fontSize: "0.88rem", lineHeight: 1.7 }}>
                          <li>O vídeo já contém a <strong>voz neural gerada pelo Google Gemini</strong> sincronizada perfeitamente com os produtos e preços.</li>
                          <li>Se quiser, você pode adicionar uma música de fundo suave ou subir o arquivo direto no YouTube Studio.</li>
                          <li>Copie a <strong>Descrição YouTube</strong> e as <strong>Tags</strong> nas abas ao lado e publique seu vídeo!</li>
                        </ol>
                      </div>
                    </div>
                  ) : (
                    <div style={{ textAlign: "center", padding: "3rem 1rem" }}>
                      <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>🎬</div>
                      <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0f172a", marginBottom: "8px" }}>
                        Nenhum vídeo renderizado ainda
                      </h3>
                      <p style={{ color: "#64748b", maxWidth: "520px", margin: "0 auto 1.5rem auto", fontSize: "0.9rem" }}>
                        Use o painel <strong>Estúdio de Renderização Pro</strong> acima para extrair vídeos reais em lote e compilar seu vídeo Full HD 1080p com voz humana brasileira, trilha suave e thumbnail automática.
                      </p>
                      <button
                        onClick={handleGenerateVideo}
                        disabled={generatingVideo || (requireAllVideos && coverageItems.some((c) => !c.hasVideo))}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "0.8rem 1.6rem",
                          borderRadius: "12px",
                          background:
                            generatingVideo || (requireAllVideos && coverageItems.some((c) => !c.hasVideo))
                              ? "#94a3b8"
                              : "linear-gradient(135deg, #FF5722 0%, #FF8A00 100%)",
                          color: "#fff",
                          fontWeight: 700,
                          fontSize: "0.95rem",
                          border: "none",
                          cursor:
                            generatingVideo || (requireAllVideos && coverageItems.some((c) => !c.hasVideo))
                              ? "not-allowed"
                              : "pointer",
                        }}
                      >
                        <Film size={16} /> Renderizar Vídeo Agora
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "script" && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "1rem" }}>
                    <div style={{ display: "inline-flex", gap: "6px", background: "#f1f5f9", padding: "4px", borderRadius: "10px" }}>
                      {result.techZoneData && (
                        <button
                          type="button"
                          onClick={() => setScriptViewMode("editor")}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "8px",
                            border: "none",
                            background: scriptViewMode === "editor" ? "#0f172a" : "transparent",
                            color: scriptViewMode === "editor" ? "#fff" : "#475569",
                            fontWeight: 700,
                            fontSize: "0.8rem",
                            cursor: "pointer",
                          }}
                        >
                          ✏️ Editor Interativo + Ouvir Voz
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setScriptViewMode("raw")}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "8px",
                          border: "none",
                          background: scriptViewMode === "raw" || !result.techZoneData ? "#0f172a" : "transparent",
                          color: scriptViewMode === "raw" || !result.techZoneData ? "#fff" : "#475569",
                          fontWeight: 700,
                          fontSize: "0.8rem",
                          cursor: "pointer",
                        }}
                      >
                        📄 Texto Completo
                      </button>
                    </div>
                    <CopyButton text={result.fullScript} label="Copiar roteiro completo" />
                  </div>

                  {scriptViewMode === "editor" && result.techZoneData ? (
                    <LongVideoScriptEditor
                      introNarration={result.techZoneData.introNarration}
                      onIntroChange={(val) => updateTechZoneField((tz) => ({ ...tz, introNarration: val }))}
                      includeSiteShowcase={includeSiteShowcase}
                      siteShowcaseText={siteShowcaseText}
                      onSiteShowcaseChange={(val) => {
                        setSiteShowcaseText(val);
                        setResult((prev) =>
                          prev?.techZoneData
                            ? { ...prev, fullScript: rebuildFullScriptFromTechZone(prev.techZoneData, val, includeSiteShowcase) }
                            : prev
                        );
                      }}
                      items={result.techZoneData.items}
                      onItemChange={(idx, patch) =>
                        updateTechZoneField((tz) => ({
                          ...tz,
                          items: tz.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
                        }))
                      }
                      outroNarration={result.techZoneData.outroNarration}
                      onOutroChange={(val) => updateTechZoneField((tz) => ({ ...tz, outroNarration: val }))}
                      voiceId={voiceId}
                    />
                  ) : (
                    <pre style={{
                      background: "#0f172a", color: "#e2e8f0",
                      padding: "1.5rem", borderRadius: "14px",
                      fontSize: "0.82rem", lineHeight: 1.75,
                      overflowX: "auto", whiteSpace: "pre-wrap",
                      fontFamily: "'Fira Code', 'Courier New', monospace",
                      maxHeight: "520px", overflowY: "auto",
                    }}>
                      {result.fullScript}
                    </pre>
                  )}
                </div>
              )}

              {activeTab === "description" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: "8px" }}>
                      <span style={{ fontWeight: 700, color: "#0f172a" }}>Cole esta descrição direto no YouTube Studio (capítulos atualizados automaticamente)</span>
                      <CopyButton text={result.youtubeDescription} label="Copiar descrição" />
                    </div>
                    <pre style={{
                      background: "#f8fafc", color: "#334155",
                      padding: "1.5rem", borderRadius: "14px",
                      fontSize: "0.85rem", lineHeight: 1.75,
                      overflowX: "auto", whiteSpace: "pre-wrap",
                      border: "1px solid #e2e8f0",
                      maxHeight: "420px", overflowY: "auto",
                    }}>
                      {result.youtubeDescription}
                    </pre>
                  </div>

                  {/* Kit para Promoções do YouTube Studio */}
                  {promoAdCopy && (
                    <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "14px", padding: "1.1rem 1.25rem" }}>
                      <div style={{ fontWeight: 800, color: "#1e3a8a", marginBottom: "0.75rem", fontSize: "0.9rem" }}>
                        📣 Texto Curto para Promoções do YouTube Studio (Meta: Visitas ao site)
                      </div>
                      <div style={{ display: "grid", gap: "8px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", background: "#fff", border: "1px solid #93c5fd", borderRadius: "10px", padding: "8px 12px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "0.84rem", fontWeight: 700, color: "#0f172a" }}>
                            🎯 Título Curto: {promoAdCopy.promoAdTitle}
                          </span>
                          <CopyButton text={promoAdCopy.promoAdTitle} label="Copiar título curto" />
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", background: "#fff", border: "1px solid #93c5fd", borderRadius: "10px", padding: "8px 12px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "0.82rem", color: "#334155" }}>
                            💬 Texto: {promoAdCopy.promoAdText}
                          </span>
                          <CopyButton text={promoAdCopy.promoAdText} label="Copiar texto" />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Comentário Fixado Oficial */}
                  <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "14px", padding: "1.25rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: "8px" }}>
                      <span style={{ fontWeight: 800, color: "#9a3412", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        <MessageSquare size={16} /> Comentário Fixado Oficial (Aumenta cliques e engajamento!)
                      </span>
                      <CopyButton text={pinnedCommentText} label="Copiar comentário fixado" />
                    </div>
                    <pre style={{
                      background: "#fff", color: "#334155",
                      padding: "1rem", borderRadius: "10px",
                      fontSize: "0.84rem", lineHeight: 1.65,
                      whiteSpace: "pre-wrap",
                      border: "1px solid #fdba74",
                      margin: 0,
                    }}>
                      {pinnedCommentText}
                    </pre>
                  </div>
                </div>
              )}

              {activeTab === "thumbnail" && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                    <span style={{ fontWeight: 700, color: "#0f172a" }}>Guia para criar a thumbnail no Canva</span>
                    <CopyButton text={result.thumbnailSuggestion} label="Copiar guia" />
                  </div>
                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "1.5rem" }}>
                    <pre style={{ fontSize: "0.88rem", lineHeight: 1.75, color: "#334155", whiteSpace: "pre-wrap", fontFamily: "inherit" }}>
                      {result.thumbnailSuggestion}
                    </pre>
                    <div style={{ marginTop: "1.5rem" }}>
                      <p style={{ fontWeight: 700, marginBottom: "0.75rem", fontSize: "0.9rem" }}>📸 Prévia das imagens dos produtos:</p>
                      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                        {result.products.slice(0, 3).map((p, i) => (
                          <div key={i} style={{ width: "100px", height: "100px", borderRadius: "10px", overflow: "hidden", border: "2px solid #e2e8f0" }}>
                            <img src={p.imageUrl} alt={p.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "tags" && (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                    <span style={{ fontWeight: 700, color: "#0f172a" }}>Cole no campo de tags do YouTube Studio</span>
                    <CopyButton text={result.tags.join(", ")} label="Copiar todas as tags" />
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {result.tags.map((tag) => (
                      <span key={tag} style={{
                        background: "#fff3e0", color: "#FF5722", border: "1px solid #FFB74D",
                        padding: "5px 14px", borderRadius: "20px", fontSize: "0.85rem", fontWeight: 600,
                      }}>
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Product preview & Shorts Generator */}
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "20px", padding: "1.5rem" }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "1.25rem", flexWrap: "wrap", gap: "1rem" }}>
              <div>
                <h3 style={{ fontSize: "1.1rem", fontWeight: 800, margin: 0, color: "#0f172a" }}>
                  🛍️ Produtos do Vídeo ({result.products.length}) •{" "}
                  <span style={{ color: coverageItems.every((c) => c.hasVideo) ? "#16a34a" : "#d97706" }}>
                    {coverageItems.filter((c) => c.hasVideo).length}/{result.products.length} com vídeo real
                  </span>
                </h3>
                <p style={{ margin: "2px 0 0 0", color: "#64748b", fontSize: "0.84rem" }}>
                  Reordene o ranking (#1 aparece primeiro!), troque, remova, anexe vídeos reais da Shopee ou adicione um item específico manualmente.
                </p>
              </div>

              {/* Adicionar produto manualmente */}
              <form onSubmit={handleAddManualProduct} style={{ display: "flex", gap: "8px", flex: "1 1 320px", maxWidth: "480px" }}>
                <input
                  type="text"
                  placeholder="➕ Cole link da Shopee ou nome para adicionar item..."
                  value={addProductInput}
                  onChange={(e) => setAddProductInput(e.target.value)}
                  disabled={addingProduct}
                  style={{
                    flex: 1,
                    padding: "8px 12px",
                    borderRadius: "10px",
                    border: "1px solid #cbd5e1",
                    fontSize: "0.82rem",
                  }}
                />
                <button
                  type="submit"
                  disabled={addingProduct || !addProductInput.trim()}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "8px 14px",
                    borderRadius: "10px",
                    border: "none",
                    background: addingProduct ? "#94a3b8" : "#0f172a",
                    color: "#fff",
                    fontWeight: 800,
                    fontSize: "0.8rem",
                    cursor: addingProduct || !addProductInput.trim() ? "not-allowed" : "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {addingProduct ? <RefreshCw size={13} className="animate-spin" /> : <Plus size={14} />}
                  {addingProduct ? "Buscando..." : "Adicionar"}
                </button>
              </form>
            </div>

            {replaceNotice && (
              <div
                style={{
                  background: "#f0fdf4",
                  border: "1px solid #86efac",
                  color: "#166534",
                  padding: "0.85rem 1.15rem",
                  borderRadius: "12px",
                  marginBottom: "1.25rem",
                  fontSize: "0.88rem",
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  boxShadow: "0 2px 6px rgba(22, 101, 52, 0.08)",
                }}
              >
                <span>✨ {replaceNotice}</span>
                <button
                  onClick={() => setReplaceNotice(null)}
                  style={{ background: "none", border: "none", color: "#166534", cursor: "pointer", padding: "2px" }}
                >
                  <X size={16} />
                </button>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: "1.25rem" }}>
              {result.products.map((p, i) => {
                const isGenerating = generatingShortsIndex === i;
                const isReplacing = replacingProductIndex === i;
                const shorts = shortsResults[i];

                return (
                  <div key={i} style={{ border: "1px solid #e2e8f0", borderRadius: "16px", overflow: "hidden", fontSize: "0.82rem", background: "#fff", display: "flex", flexDirection: "column", justifyContent: "space-between", boxShadow: "0 2px 8px rgba(0,0,0,0.02)", position: "relative" }}>
                    <div>
                      <div style={{ position: "relative" }}>
                        <img src={p.imageUrl} alt={p.name} style={{ width: "100%", aspectRatio: "1/1", objectFit: "cover" }} />
                        <span style={{ position: "absolute", top: "8px", left: "8px", background: "#FF5722", color: "#fff", padding: "3px 9px", borderRadius: "8px", fontWeight: 900, fontSize: "0.75rem", boxShadow: "0 2px 6px rgba(0,0,0,0.2)" }}>
                          #{i + 1}
                        </span>
                        {typeof p.clicks === "number" && p.clicks > 0 && (
                          <span style={{ position: "absolute", bottom: "8px", left: "8px", background: "rgba(15,23,42,0.88)", color: "#fbbf24", padding: "3px 8px", borderRadius: "7px", fontWeight: 800, fontSize: "0.7rem" }}>
                            👆 {p.clicks} {p.clicks === 1 ? "clique" : "cliques"}
                          </span>
                        )}

                        {/* Botão para Excluir e Substituir por outro da mesma categoria */}
                        <button
                          onClick={() => handleReplaceProduct(i)}
                          disabled={isReplacing || replacingProductIndex !== null}
                          title="Excluir este produto e localizar automaticamente outro da mesma categoria"
                          style={{
                            position: "absolute",
                            top: "8px",
                            right: "8px",
                            background: "rgba(225, 29, 72, 0.92)",
                            color: "#fff",
                            border: "1px solid rgba(255,255,255,0.4)",
                            borderRadius: "8px",
                            padding: "4px 8px",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            cursor: isReplacing || replacingProductIndex !== null ? "not-allowed" : "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                            backdropFilter: "blur(4px)",
                            boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <Trash2 size={12} />
                          <span>Excluir</span>
                        </button>

                        {/* Loading Overlay durante a substituição */}
                        {isReplacing && (
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              background: "rgba(15, 23, 42, 0.9)",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "8px",
                              color: "#fff",
                              padding: "1rem",
                              textAlign: "center",
                              zIndex: 10,
                            }}
                          >
                            <RefreshCw size={24} className="animate-spin" style={{ color: "#FF5722" }} />
                            <span style={{ fontSize: "0.78rem", fontWeight: 700, lineHeight: 1.3 }}>
                              Buscando produto da mesma categoria...
                            </span>
                          </div>
                        )}
                      </div>
                      <div style={{ padding: "0.85rem" }}>
                        {p.categoryName && (
                          <div style={{ fontSize: "0.68rem", color: "#6366f1", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "4px" }}>
                            📁 {p.categoryName}
                          </div>
                        )}
                        <div style={{ fontWeight: 700, marginBottom: "6px", lineHeight: 1.35, color: "#0f172a" }}>{p.name.slice(0, 50)}</div>
                        <div style={{ color: "#FF5722", fontWeight: 900, fontSize: "1.05rem" }}>
                          R$ {p.price ? p.price.toFixed(2).replace(".", ",") : "—"}
                        </div>
                        <div style={{ color: "#f59e0b", fontSize: "0.8rem", marginTop: "2px" }}>★ {p.ratingStar?.toFixed(1) || "4.9"}</div>
                        {p.slug && (
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "6px", background: "#f8fafc", padding: "3px 6px", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                            <span style={{ fontSize: "0.68rem", color: "#FF5722", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "140px" }}>
                              /go/{p.slug}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                const fullUrl = `${siteUrl}/go/${p.slug}`;
                                navigator.clipboard.writeText(fullUrl);
                                alert(`Link copiado: ${fullUrl}`);
                              }}
                              title="Copiar link mascarado oficial"
                              style={{ background: "none", border: "none", color: "#475569", cursor: "pointer", padding: "0 2px", display: "flex", alignItems: "center" }}
                            >
                              <Copy size={11} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      {/* Reordenação rápida + Remoção */}
                      <div style={{ padding: "0 0.85rem 0.55rem 0.85rem", display: "flex", gap: "4px", alignItems: "center" }}>
                        <button
                          type="button"
                          onClick={() => handleReorderProduct(i, "top")}
                          disabled={i === 0}
                          title="Mover para #1 (Topo)"
                          style={{ flex: 1, padding: "4px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#f8fafc", color: i === 0 ? "#cbd5e1" : "#334155", cursor: i === 0 ? "not-allowed" : "pointer", display: "flex", justifyContent: "center" }}
                        >
                          <ChevronsUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorderProduct(i, "up")}
                          disabled={i === 0}
                          title="Subir 1 posição"
                          style={{ flex: 1, padding: "4px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#f8fafc", color: i === 0 ? "#cbd5e1" : "#334155", cursor: i === 0 ? "not-allowed" : "pointer", display: "flex", justifyContent: "center" }}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorderProduct(i, "down")}
                          disabled={i === result.products.length - 1}
                          title="Descer 1 posição"
                          style={{ flex: 1, padding: "4px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#f8fafc", color: i === result.products.length - 1 ? "#cbd5e1" : "#334155", cursor: i === result.products.length - 1 ? "not-allowed" : "pointer", display: "flex", justifyContent: "center" }}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorderProduct(i, "bottom")}
                          disabled={i === result.products.length - 1}
                          title="Mover para o final"
                          style={{ flex: 1, padding: "4px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#f8fafc", color: i === result.products.length - 1 ? "#cbd5e1" : "#334155", cursor: i === result.products.length - 1 ? "not-allowed" : "pointer", display: "flex", justifyContent: "center" }}
                        >
                          <ChevronsDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveProductOnly(i)}
                          title="Remover sem substituir (reduz a lista)"
                          style={{ padding: "4px 7px", borderRadius: "6px", border: "1px solid #fecaca", background: "#fef2f2", color: "#dc2626", fontSize: "0.7rem", fontWeight: 700, cursor: "pointer" }}
                        >
                          Remover
                        </button>
                      </div>

                      {/* Botões de Troca de Categoria / Nicho */}
                      <div style={{ padding: "0 0.85rem 0.6rem 0.85rem", display: "flex", flexDirection: "column", gap: "5px" }}>
                        <button
                          onClick={() => handleReplaceProduct(i, "mesma")}
                          disabled={isReplacing || replacingProductIndex !== null}
                          title="Buscar outro produto diferente da mesma categoria"
                          style={{
                            width: "100%",
                            padding: "6px 8px",
                            borderRadius: "8px",
                            border: "1px dashed #cbd5e1",
                            background: "#f8fafc",
                            color: "#475569",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            cursor: isReplacing || replacingProductIndex !== null ? "not-allowed" : "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "5px",
                          }}
                        >
                          <RefreshCw size={11} className={isReplacing ? "animate-spin" : ""} />
                          Trocar por outro da categoria
                        </button>

                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleReplaceProduct(i, e.target.value);
                              e.target.value = "";
                            }
                          }}
                          disabled={isReplacing || replacingProductIndex !== null}
                          title="Substituir este produto por outro nicho ou tema específico"
                          style={{
                            width: "100%",
                            padding: "5px 8px",
                            borderRadius: "8px",
                            border: "1px solid #e2e8f0",
                            background: "#fff",
                            color: "#334155",
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            cursor: isReplacing || replacingProductIndex !== null ? "not-allowed" : "pointer",
                          }}
                        >
                          <option value="" disabled>🎯 Trocar por nicho...</option>
                          <option value="techzone">🤖 Produtos TechZone</option>
                          <option value="natal">🎄 Natal & Decoração</option>
                          <option value="cozinha">🍳 Cozinha & Utensílios</option>
                          <option value="tecnologia">📱 Tecnologia & Gadgets</option>
                          <option value="organizacao">🧹 Casa & Organização</option>
                          <option value="beleza">💄 Beleza & Skincare</option>
                          <option value="moda">👟 Moda & Calçados</option>
                          <option value="infantil">🧸 Infantil & Brinquedos</option>
                          <option value="ferramentas">🛠️ Ferramentas & Auto</option>
                          <option value="fitness">💪 Fitness & Saúde</option>
                        </select>
                      </div>

                      {/* Botão de Anexar / Ver Vídeo Real Shopee (Galeria ou Comentários) */}
                      <div style={{ padding: "0 0.85rem 0.6rem 0.85rem" }}>
                        {p.sellerVideoUrl ? (
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "5px 8px", borderRadius: "8px" }}>
                            <span style={{ fontSize: "0.72rem", color: "#166534", fontWeight: 800, display: "flex", alignItems: "center", gap: "4px" }}>
                              🎬 Vídeo Real Ativo
                            </span>
                            <button
                              onClick={() => {
                                setAttachingVideoIndex(i);
                              }}
                              style={{ background: "none", border: "none", color: "#15803d", fontSize: "0.7rem", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}
                            >
                              Ver / Trocar
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setAttachingVideoIndex(i);
                            }}
                            title="Anexar vídeo da galeria oficial ou dos comentários de clientes da Shopee"
                            style={{
                              width: "100%",
                              padding: "6px 8px",
                              borderRadius: "8px",
                              border: "1px solid #fed7aa",
                              background: "#fff7ed",
                              color: "#c2410c",
                              fontSize: "0.72rem",
                              fontWeight: 800,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "5px",
                            }}
                          >
                            <Video size={12} />
                            Anexar Vídeo Shopee
                          </button>
                        )}
                      </div>

                      <div style={{ padding: "0.6rem 0.85rem 0.85rem 0.85rem", borderTop: "1px solid #f1f5f9" }}>
                      {shorts ? (
                        <div style={{ display: "flex", gap: "6px" }}>
                          <button
                            onClick={() => setShortsModal({ videoUrl: shorts.videoUrl, filename: shorts.filename, productName: p.name })}
                            style={{
                              flex: 1, padding: "8px 10px", borderRadius: "10px", border: "none",
                              background: "#10b981", color: "#fff", fontWeight: 800, fontSize: "0.78rem",
                              cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "5px"
                            }}
                          >
                            <Play size={14} /> Assistir
                          </button>
                          <a
                            href={shorts.videoUrl}
                            download={shorts.filename}
                            style={{
                              padding: "8px 12px", borderRadius: "10px", border: "1px solid #cbd5e1",
                              background: "#f8fafc", color: "#0f172a", fontWeight: 800, fontSize: "0.78rem",
                              textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center"
                            }}
                            title="Baixar Shorts MP4"
                          >
                            <Download size={14} />
                          </a>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleGenerateShorts(p, i)}
                          disabled={isGenerating || generatingShortsIndex !== null}
                          style={{
                            width: "100%", padding: "8px 12px", borderRadius: "10px", border: "none",
                            background: isGenerating ? "#94a3b8" : "linear-gradient(135deg, #FF5722, #FF7A00)",
                            color: "#fff", fontWeight: 800, fontSize: "0.78rem", cursor: isGenerating ? "not-allowed" : "pointer",
                            display: "flex", alignItems: "center", justifyContent: "center", gap: "6px",
                            boxShadow: "0 2px 8px rgba(255,87,34,0.25)"
                          }}
                        >
                          <Smartphone size={14} className={isGenerating ? "animate-spin" : ""} />
                          {isGenerating ? "Renderizando Shorts..." : "📱 Gerar Shorts 9:16"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          </div>

        </div>
      )}

      {/* Modal Shorts Vertical 9:16 Player */}
      {shortsModal && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(0, 0, 0, 0.85)", backdropFilter: "blur(8px)",
          display: "flex", alignItems: "center", justifyContent: "center",
          zIndex: 9999, padding: "1.5rem"
        }}>
          <div style={{
            background: "#1e1e24", borderRadius: "24px", padding: "1.5rem",
            maxWidth: "420px", width: "100%", display: "flex", flexDirection: "column",
            alignItems: "center", position: "relative", border: "1px solid rgba(255,255,255,0.15)",
            boxShadow: "0 20px 40px rgba(0,0,0,0.5)"
          }}>
            <button
              onClick={() => setShortsModal(null)}
              style={{
                position: "absolute", top: "16px", right: "16px",
                background: "rgba(255,255,255,0.1)", border: "none", color: "#fff",
                borderRadius: "50%", width: "36px", height: "36px", cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center"
              }}
            >
              <X size={20} />
            </button>

            <div style={{ color: "#FF5722", fontWeight: 800, fontSize: "0.85rem", marginBottom: "4px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              📱 Shorts / Reels 9:16
            </div>
            <h4 style={{ color: "#fff", fontSize: "1rem", fontWeight: 700, margin: "0 0 1rem 0", textAlign: "center", padding: "0 30px" }}>
              {shortsModal.productName}
            </h4>

            {/* Video Player 9:16 */}
            <div style={{ width: "270px", height: "480px", borderRadius: "18px", overflow: "hidden", background: "#000", boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}>
              <video
                src={shortsModal.videoUrl}
                controls
                autoPlay
                playsInline
                loop
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </div>

            <div style={{ marginTop: "1.25rem", display: "flex", gap: "10px", width: "100%" }}>
              <a
                href={shortsModal.videoUrl}
                download={shortsModal.filename}
                style={{
                  flex: 1, padding: "0.75rem 1rem", borderRadius: "12px",
                  background: "linear-gradient(135deg, #FF5722, #FF7A00)", color: "#fff",
                  fontWeight: 800, fontSize: "0.9rem", textDecoration: "none",
                  display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                  boxShadow: "0 4px 14px rgba(255,87,34,0.4)"
                }}
              >
                <Download size={18} /> Baixar Vídeo MP4
              </a>
              <button
                onClick={() => setShortsModal(null)}
                style={{
                  padding: "0.75rem 1.25rem", borderRadius: "12px", border: "1px solid #475569",
                  background: "transparent", color: "#cbd5e1", fontWeight: 700, fontSize: "0.9rem",
                  cursor: "pointer"
                }}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal para Anexar Vídeo Shopee ao Produto (Galeria / Comentários) */}
      {attachingVideoIndex !== null && result && result.products[attachingVideoIndex] && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(15, 23, 42, 0.8)", backdropFilter: "blur(8px)",
          display: "flex", alignItems: "center", justifyContent: "center",
          zIndex: 9999, padding: "1.5rem"
        }}>
          <div style={{
            background: "#fff", borderRadius: "24px", padding: "2rem",
            maxWidth: "540px", width: "100%", maxHeight: "90vh", overflowY: "auto",
            position: "relative", boxShadow: "0 25px 50px -12px rgba(0,0,0,0.3)"
          }}>
            <button
              onClick={() => setAttachingVideoIndex(null)}
              style={{
                position: "absolute", top: "18px", right: "18px",
                background: "#f1f5f9", border: "none", color: "#64748b",
                borderRadius: "50%", width: "32px", height: "32px", cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center"
              }}
            >
              <X size={18} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "1rem" }}>
              <div style={{ background: "linear-gradient(135deg, #FF5722, #FF7A00)", borderRadius: "12px", width: "40px", height: "40px", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>
                <Video size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900, color: "#0f172a" }}>
                  Anexar Vídeo Real da Shopee
                </h3>
                <span style={{ fontSize: "0.78rem", color: "#64748b" }}>
                  Produto #{attachingVideoIndex + 1}: {result.products[attachingVideoIndex].name.slice(0, 45)}...
                </span>
              </div>
            </div>

            {/* Prévia do Vídeo Atual se houver */}
            {result.products[attachingVideoIndex].sellerVideoUrl ? (
              <div style={{ background: "#090a0f", borderRadius: "16px", padding: "12px", marginBottom: "1.25rem", textAlign: "center" }}>
                <div style={{ color: "#22c55e", fontSize: "0.78rem", fontWeight: 800, marginBottom: "8px" }}>
                  ✅ VÍDEO ATUALMENTE ANEXADO
                </div>
                <video
                  src={result.products[attachingVideoIndex].sellerVideoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  style={{ width: "100%", maxHeight: "200px", objectFit: "contain", borderRadius: "8px" }}
                />
                <button
                  onClick={() => handleAttachVideoToProduct(attachingVideoIndex, "")}
                  style={{ marginTop: "8px", background: "none", border: "none", color: "#f87171", fontSize: "0.75rem", cursor: "pointer", fontWeight: 700 }}
                >
                  Remover Vídeo
                </button>
              </div>
            ) : null}

            {/* Upload de arquivo do PC */}
            <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: "1rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", marginBottom: "1rem" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "0.82rem", color: "#0f172a" }}>Ou envie arquivo de vídeo do PC:</div>
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>Formatos suportados: MP4, WebM, MOV</div>
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => handleCardImportLatestDownload(attachingVideoIndex)}
                  disabled={isExtractingCardVideo}
                  style={{
                    padding: "8px 12px", borderRadius: "10px",
                    background: "linear-gradient(135deg, #16a34a 0%, #15803d 100%)",
                    color: "#fff", border: "none", fontWeight: 800, fontSize: "0.76rem",
                    cursor: isExtractingCardVideo ? "not-allowed" : "pointer", whiteSpace: "nowrap"
                  }}
                >
                  {isExtractingCardVideo ? "Importando..." : "📥 Último dos Downloads"}
                </button>
                <label style={{
                  padding: "8px 14px", borderRadius: "10px", background: "#334155",
                  color: "#fff", fontWeight: 700, fontSize: "0.78rem", cursor: isExtractingCardVideo ? "not-allowed" : "pointer"
                }}>
                  {isExtractingCardVideo ? "Enviando..." : "Escolher Arquivo"}
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/*"
                    onChange={(e) => handleCardVideoUpload(e, attachingVideoIndex)}
                    disabled={isExtractingCardVideo}
                    style={{ display: "none" }}
                  />
                </label>
              </div>
            </div>

            {/* Criar slideshow das fotos do anúncio usando invideo */}
            <InvideoSlidesCard
              productName={result.products[attachingVideoIndex]?.name || "Produto Shopee"}
              initialImageUrl={result.products[attachingVideoIndex]?.imageUrl}
              shopeeUrl={result.products[attachingVideoIndex]?.link}
              productId={result.products[attachingVideoIndex]?.id}
              aspectRatio="16:9"
              compact
              onVideoGenerated={(videoUrl) => {
                handleAttachVideoToProduct(attachingVideoIndex, videoUrl);
              }}
            />
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
