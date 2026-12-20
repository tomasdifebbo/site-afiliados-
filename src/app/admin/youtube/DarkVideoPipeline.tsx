"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { safeResponseJson } from "@/lib/safeJson";
import { InvideoSlidesCard } from "./components/InvideoSlidesCard";
import {
  DEFAULT_SITE_URL,
  DEFAULT_VOICE_ID,
  VOICE_OPTIONS,
  generateShortsVideoTags,
} from "@/lib/youtubeVideoConfig";
import { buildPromoAdCopy } from "@/lib/videoPostingKit";
import {
  Sparkles,
  Film,
  Play,
  CheckCircle,
  RefreshCw,
  Download,
  Copy,
  Check,
  Flame,
  TrendingUp,
  Zap,
  Search,
  Video,
  Smartphone,
  ArrowRight,
  ArrowLeft,
  ExternalLink,
  Tag,
  ShoppingBag,
  Trash2,
  Clock,
  AlertTriangle
} from "lucide-react";

interface ProductItem {
  productId?: string;
  itemId: string | number;
  shopId: string | number;
  productName: string;
  price: string | number;
  imageUrl: string;
  sales?: number;
  clicks?: number;
  priceDiscountRate?: number;
  discountRate?: number;
  productLink?: string;
  offerLink?: string;
  videoUrl?: string | null;
  slug?: string;
  maskedUrl?: string;
  isFlashDeal?: boolean;
}

interface YouTubeAchadinhoVideo {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  url: string;
  isShort: boolean;
  publishedTime?: string;
  views?: string;
  mentions: number;
  products: (ProductItem & { mentionedAs?: string; matchType?: "link" | "keyword" })[];
}

interface TechZoneVideoSummary {
  videoId: string;
  title: string;
  url: string;
  thumbnail: string;
  publishedAt?: string;
  mentions: number;
  products: (ProductItem & {
    mentionedAs?: string;
    matchType?: "link" | "keyword";
    techzoneVideoId?: string;
    techzoneVideoTitle?: string;
    techzoneProductName?: string;
    shopeeQueryUsed?: string;
  })[];
}

interface SavedVideo {
  id: string;
  productName: string;
  price?: number | null;
  affiliateLink?: string | null;
  imageUrl?: string | null;
  sellerVideoUrl?: string | null;
  videoUrl?: string | null;
  scriptText?: string | null;
  captionText?: string | null;
  status: string;
  createdAt: string;
}

const TRENDING_TABS = [
  { id: "flash_deals", label: "⚡ Ofertas Relâmpago", keyword: "" },
  { id: "most_clicked", label: "📈 Mais Clicados do Site", keyword: "" },
  { id: "youtube", label: "▶️ Achadinhos do YouTube", keyword: "" },
  { id: "techzone", label: "🤖 Produtos TechZone", keyword: "" },
  { id: "top_geral", label: "🔥 Top Mais Vendidos Shopee", keyword: "" },
  { id: "natal", label: "🎄 Natal & Decoração", keyword: "pisca pisca natal" },
  { id: "tecnologia", label: "📱 Tecnologia & Eletrônicos", keyword: "celular" },
  { id: "fone_smart", label: "🎧 Fone Bluetooth & Smartwatch", keyword: "smartwatch" },
  { id: "casa", label: "🏠 Casa & Organização", keyword: "organizador" },
  { id: "cozinha", label: "🍳 Cozinha & Utensílios", keyword: "utensilios cozinha" },
  { id: "beleza", label: "💄 Beleza & Skincare", keyword: "maquiagem" },
  { id: "moda", label: "👟 Moda & Acessórios", keyword: "tenis" },
  { id: "infantil", label: "🧸 Brinquedos & Infantil", keyword: "brinquedo" },
  { id: "ferramentas", label: "🛠️ Ferramentas & Auto", keyword: "furadeira" },
  { id: "fitness", label: "💪 Fitness & Saúde", keyword: "academia" },
];

const YT_CATEGORIES = [
  { id: "todos", label: "🔥 Todos", query: "achadinhos da shopee" },
  { id: "natal", label: "🎄 Natal & Decoração", query: "achadinhos da shopee natal decoracao" },
  { id: "casa", label: "🏠 Casa & Organização", query: "achadinhos da shopee casa organizacao" },
  { id: "cozinha", label: "🍳 Cozinha", query: "achadinhos da shopee cozinha" },
  { id: "tecnologia", label: "📱 Tecnologia & Gadgets", query: "achadinhos da shopee tecnologia gadgets" },
  { id: "beleza", label: "💄 Beleza & Skincare", query: "achadinhos da shopee beleza maquiagem" },
  { id: "moda", label: "👟 Moda & Calçados", query: "achadinhos da shopee moda roupas" },
  { id: "infantil", label: "🧸 Brinquedos & Infantil", query: "achadinhos da shopee brinquedos bebe" },
  { id: "ferramentas", label: "🛠️ Ferramentas & Auto", query: "achadinhos da shopee ferramentas carro" },
  { id: "fitness", label: "💪 Fitness & Academia", query: "achadinhos da shopee fitness academia" },
];

type YtSortMode = "padrao" | "mais_vendidos" | "mais_procurados";

const YT_SORT_OPTIONS: { id: YtSortMode; label: string; title: string }[] = [
  { id: "padrao", label: "🎬 Ordem dos vídeos", title: "Ordem original retornada pelo YouTube" },
  { id: "mais_vendidos", label: "🔥 Mais vendidos", title: "Ordena pelos produtos com maior número de vendas na Shopee" },
  { id: "mais_procurados", label: "📈 Mais procurados", title: "Ordena pelos vídeos mais vistos no YouTube e produtos mais citados/buscados" },
];

function parseViewsCount(views?: string): number {
  if (!views) return 0;
  const s = views.toLowerCase().trim();
  const match = s.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return 0;
  const hasBi = /\bbi\b|\b\d+(?:[.,]\d+)?\s*b\b/.test(s);
  const hasMi = /\bmi\b|\bmilh(?:ão|ões|ao|oes)\b|\d+(?:[.,]\d+)?\s*m\b/.test(s);
  const hasMil = /\bmil\b|\d+(?:[.,]\d+)?\s*k\b/.test(s);
  if (hasBi || hasMi || hasMil) {
    const num = Number(match[1].replace(",", "."));
    if (!Number.isFinite(num)) return 0;
    if (hasBi) return num * 1_000_000_000;
    if (hasMi) return num * 1_000_000;
    return num * 1_000;
  }
  const intMatch = s.match(/\d[\d.,]*/);
  if (!intMatch) return 0;
  return Number(intMatch[0].replace(/[.,]/g, "")) || 0;
}

export function DarkVideoPipeline({
  onSendToLongVideo,
  initialTab,
  initialDays,
  initialProduct,
}: {
  onSendToLongVideo?: (prod: {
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
  }) => void;
  initialTab?: string;
  initialDays?: number;
  initialProduct?: ProductItem;
} = {}) {
  // Controle do Passo Ativo (1 a 4) — se veio de um produto específico no Dashboard, já abre no Passo 2!
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(initialProduct ? 2 : 1);
  const [voiceId, setVoiceId] = useState<string>(DEFAULT_VOICE_ID);
  const [withMusic, setWithMusic] = useState<boolean>(true);

  // ── PASSO 1: Busca e Seleção de Mais Vendidos / Mais Clicados ──
  const [activeTab, setActiveTab] = useState(initialTab || "top_geral");
  const [mostClickedDays, setMostClickedDays] = useState<number>(initialDays ?? 30);
  const [flashCategories, setFlashCategories] = useState<Array<{ id: number; name: string }>>([]);
  const [flashCategoryId, setFlashCategoryId] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [dailyTrendingTerms, setDailyTrendingTerms] = useState<string[]>([]);
  const [trendingProducts, setTrendingProducts] = useState<ProductItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(initialProduct || null);

  // ── Achadinhos do YouTube ──
  const [ytVideos, setYtVideos] = useState<YouTubeAchadinhoVideo[]>([]);
  const [loadingYt, setLoadingYt] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytOnlyRecent, setYtOnlyRecent] = useState(true);
  const [ytCategory, setYtCategory] = useState("todos");
  const [ytSort, setYtSort] = useState<YtSortMode>("padrao");

  // ── Produtos TechZone (@techzone3887) ──
  const [techzoneVideos, setTechzoneVideos] = useState<TechZoneVideoSummary[]>([]);
  const [techzoneNodes, setTechzoneNodes] = useState<
    (ProductItem & { mentionedAs?: string; matchType?: "link" | "keyword"; techzoneVideoId?: string })[]
  >([]);
  const [loadingTechzone, setLoadingTechzone] = useState(false);
  const [techzoneError, setTechzoneError] = useState<string | null>(null);
  const [techzoneChannelUrl, setTechzoneChannelUrl] = useState("https://www.youtube.com/@techzone3887");

  // Sentinel ref para IntersectionObserver (Rolagem Infinita)
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  loadingMoreRef.current = loadingMore;
  const hasNextPageRef = useRef(true);
  hasNextPageRef.current = hasNextPage;
  const currentPageRef = useRef(1);
  currentPageRef.current = currentPage;
  const fetchReqIdRef = useRef(0);

  // ── PASSO 2: Vídeo do Produto ──
  const [desktopShopeeUrl, setDesktopShopeeUrl] = useState<string | null>(null);
  const [sellerVideoUrl, setSellerVideoUrl] = useState<string | null>(initialProduct?.videoUrl || null);
  const [availableVideos, setAvailableVideos] = useState<Array<{ url: string; title: string; type: string; rating?: number }>>(
    initialProduct?.videoUrl ? [{ url: initialProduct.videoUrl, title: "Vídeo do Produto", type: "gallery" }] : []
  );
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Link do Produto Mascarado (/go/[slug])
  const [maskedLink, setMaskedLink] = useState<string>(initialProduct?.maskedUrl || "");
  const [copiedMaskedLink, setCopiedMaskedLink] = useState(false);
  const [loadingMaskedLink, setLoadingMaskedLink] = useState(false);

  // ── PASSO 3: Narrativa Detalhada com Gemini AI ──
  const [generatingScript, setGeneratingScript] = useState(false);
  const [scriptText, setScriptText] = useState("");
  const [captionText, setCaptionText] = useState("");
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [pinnedComment, setPinnedComment] = useState("");
  const [copiedPinnedComment, setCopiedPinnedComment] = useState(false);
  const [viralTitles, setViralTitles] = useState<string[]>([]);
  const [copiedTitleIndex, setCopiedTitleIndex] = useState<number | null>(null);
  const [hookLabel, setHookLabel] = useState("");
  const [promoAdTitle, setPromoAdTitle] = useState("");
  const [promoAdText, setPromoAdText] = useState("");
  const [copiedPromoTitle, setCopiedPromoTitle] = useState(false);
  const [copiedPromoText, setCopiedPromoText] = useState(false);
  const [videoTags, setVideoTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");
  const [copiedTags, setCopiedTags] = useState(false);
  const [copiedHashtags, setCopiedHashtags] = useState(false);
  const [narrationAudioUrl, setNarrationAudioUrl] = useState<string | null>(null);
  const [generatingAudio, setGeneratingAudio] = useState(false);

  // ── PASSO 4: Gerador de Vídeo Final ──
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState("");
  const [finalVideoUrl, setFinalVideoUrl] = useState<string | null>(null);
  const [finalCloudPublished, setFinalCloudPublished] = useState(false);

  // ── Histórico de Vídeos Gerados ──
  const [savedVideos, setSavedVideos] = useState<SavedVideo[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Carregar produtos mais vendidos no passo 1
  const fetchTrendingProducts = async (
    keyword?: string,
    page: number = 1,
    append: boolean = false,
    categoryId?: string
  ) => {
    const reqId = ++fetchReqIdRef.current;

    if (append) {
      setLoadingMore(true);
    } else {
      setTrendingProducts([]);
      setHasNextPage(false);
      setLoadingProducts(true);
      setCurrentPage(1);
    }

    try {
      const catId = categoryId ?? activeTab;
      const q =
        keyword !== undefined
          ? keyword.trim()
          : searchQuery.trim() || TRENDING_TABS.find((t) => t.id === catId)?.keyword || "";
      const params = new URLSearchParams({
        sortType: "2",
        limit: "30",
        page: String(page),
        category: catId,
      });
      if (q) {
        params.set("keyword", q);
      }

      const res = await fetch(`/api/admin/shopee/search?${params.toString()}`);
      const data = await safeResponseJson(res);
      if (reqId !== fetchReqIdRef.current) return;

      if (data.nodes) {
        if (append) {
          setTrendingProducts((prev) => [...prev, ...data.nodes]);
          setCurrentPage(page);
        } else {
          setTrendingProducts(data.nodes);
        }
        setHasNextPage(Boolean(data.pageInfo?.hasNextPage));
      } else if (!append) {
        setTrendingProducts([]);
        setHasNextPage(false);
      }
    } catch (e: any) {
      console.warn("Erro ao buscar mais vendidos:", e?.message || e);
    } finally {
      if (reqId === fetchReqIdRef.current) {
        setLoadingProducts(false);
        setLoadingMore(false);
      }
    }
  };

  // Carregar produtos mais clicados no site (dados reais da tabela Click)
  const fetchMostClickedProducts = async (daysOverride?: number) => {
    const reqId = ++fetchReqIdRef.current;
    const targetDays = daysOverride !== undefined ? daysOverride : mostClickedDays;
    setTrendingProducts([]);
    setHasNextPage(false);
    setLoadingProducts(true);
    setCurrentPage(1);
    try {
      const res = await fetch(`/api/admin/youtube/most-clicked?days=${targetDays}&limit=30`);
      const data = await safeResponseJson(res);
      if (reqId !== fetchReqIdRef.current) return;
      setTrendingProducts(Array.isArray(data.nodes) ? data.nodes : []);
    } catch (e: any) {
      console.warn("Erro ao buscar mais clicados:", e?.message || e);
    } finally {
      if (reqId === fetchReqIdRef.current) {
        setLoadingProducts(false);
      }
    }
  };

  // Carregar produtos das Ofertas Relâmpago da Shopee (com paginação completa nas próximas páginas)
  const fetchFlashDealProducts = async (
    catIdOverride?: number,
    bypassCache = false,
    pageNum = 1,
    append = false
  ) => {
    const reqId = ++fetchReqIdRef.current;
    const targetCat = catIdOverride !== undefined ? catIdOverride : flashCategoryId;
    if (append) {
      setLoadingMore(true);
    } else {
      setTrendingProducts([]);
      setHasNextPage(false);
      setLoadingProducts(true);
      setCurrentPage(1);
    }
    try {
      const params = new URLSearchParams({
        categoryId: String(targetCat),
        limit: pageNum === 1 ? "60" : "50",
        page: String(pageNum),
        sort: "popular",
      });
      if (bypassCache) params.set("refresh", "1");
      const res = await fetch(`/api/admin/youtube/flash-deals?${params.toString()}`);
      const data = await safeResponseJson(res);
      if (reqId !== fetchReqIdRef.current) return;
      if (Array.isArray(data.categories) && data.categories.length > 0) {
        setFlashCategories(data.categories);
      }
      const incoming: ProductItem[] = Array.isArray(data.nodes) ? data.nodes : [];
      if (append) {
        setTrendingProducts((prev) => {
          const seen = new Set(prev.map((p) => String(p.itemId || p.productId || "")));
          const fresh = incoming.filter((p) => {
            const key = String(p.itemId || p.productId || "");
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          return [...prev, ...fresh];
        });
      } else {
        setTrendingProducts(incoming);
      }
      setCurrentPage(pageNum);
      setHasNextPage(Boolean(data.hasNextPage));
    } catch (e: any) {
      console.warn("Erro ao buscar ofertas relâmpago:", e?.message || e);
    } finally {
      if (reqId === fetchReqIdRef.current) {
        setLoadingProducts(false);
        setLoadingMore(false);
      }
    }
  };

  const handleLoadMore = useCallback(() => {
    if (loadingMoreRef.current || !hasNextPageRef.current) return;
    if (activeTab === "youtube" || activeTab === "most_clicked") return;
    if (activeTab === "flash_deals") {
      fetchFlashDealProducts(flashCategoryId, false, currentPageRef.current + 1, true);
      return;
    }
    const currentKeyword = searchQuery.trim() || TRENDING_TABS.find(t => t.id === activeTab)?.keyword || "";
    fetchTrendingProducts(currentKeyword, currentPageRef.current + 1, true, activeTab);
  }, [searchQuery, activeTab, flashCategoryId]);

  // Observer para Rolagem Infinita automática
  useEffect(() => {
    if (currentStep !== 1) return;
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries[0];
        if (first.isIntersecting && !loadingMoreRef.current && hasNextPageRef.current) {
          handleLoadMore();
        }
      },
      { threshold: 0.1, rootMargin: "300px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [currentStep, handleLoadMore]);

  useEffect(() => {
    if (initialTab === "most_clicked") {
      setActiveTab("most_clicked");
      fetchMostClickedProducts(initialDays ?? 30);
    } else if (initialTab === "flash_deals") {
      setActiveTab("flash_deals");
      fetchFlashDealProducts(0);
    } else if (!initialProduct) {
      fetchTrendingProducts();
    }
    fetchSavedVideos();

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

    // Se veio do botão "Gerar Short" de um produto Mais Clicado no Dashboard /admin:
    // o produto já veio pré-carregado do servidor (Passo 2), então só assegura link e URL do anúncio.
    if (initialProduct) {
      ensureMaskedLink(initialProduct);
      const hasIds =
        /^\d{4,20}$/.test(String(initialProduct.shopId || "")) &&
        /^\d{5,20}$/.test(String(initialProduct.itemId || ""));
      setDesktopShopeeUrl(
        hasIds
          ? `https://shopee.com.br/product/${initialProduct.shopId}/${initialProduct.itemId}`
          : initialProduct.productLink || initialProduct.offerLink || null
      );
    }

    // Se a página foi aberta com parâmetros de produto (via Radar ou link direto)
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlVideo = params.get("videoUrl")?.trim() || "";
      const pName = params.get("productName")?.trim() || "";
      const pPrice = params.get("price")?.trim() || "0";
      const pImg = params.get("imageUrl")?.trim() || "";
      const pAffiliateLink = params.get("affiliateLink")?.trim() || "";
      const pProductLink = params.get("productLink")?.trim() || pAffiliateLink;
      const pItemId = params.get("itemId")?.trim() || "";
      const pShopId = params.get("shopId")?.trim() || "";
      const pSalesRaw = Number(params.get("sales") || "");
      const pDiscountRaw = Number(params.get("discountRate") || "");

      if (urlVideo) {
        setSellerVideoUrl(urlVideo);
        setAvailableVideos([
          { url: urlVideo, title: "Vídeo Selecionado", type: "shopee" }
        ]);
      }

      if (!initialProduct && pName) {
        const hasNumericIds = /^\d{4,20}$/.test(pShopId) && /^\d{5,20}$/.test(pItemId);
        const item: ProductItem = {
          productName: pName,
          price: pPrice,
          imageUrl: pImg,
          productLink: pProductLink,
          offerLink: pAffiliateLink || pProductLink,
          itemId: pItemId || "radar-" + Date.now(),
          shopId: pShopId || "shopee",
          sales: Number.isFinite(pSalesRaw) && pSalesRaw > 0 ? pSalesRaw : undefined,
          discountRate: Number.isFinite(pDiscountRaw) && pDiscountRaw > 0 ? pDiscountRaw : undefined,
          priceDiscountRate: Number.isFinite(pDiscountRaw) && pDiscountRaw > 0 ? pDiscountRaw : undefined,
          videoUrl: urlVideo || null,
        };
        setSelectedProduct(item);
        setDesktopShopeeUrl(
          hasNumericIds
            ? `https://shopee.com.br/product/${pShopId}/${pItemId}`
            : pProductLink || pAffiliateLink || null
        );
        ensureMaskedLink(item);
        setCurrentStep(2);
      }
    }
  }, []);

  // Assegura link mascarado oficial no banco (/go/[slug]) sempre com domínio público oficial
  const ensureMaskedLink = async (prod: ProductItem): Promise<string> => {
    setLoadingMaskedLink(true);
    const origin = DEFAULT_SITE_URL;
    try {
      const res = await fetch("/api/admin/products/ensure-masked", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: prod.productName,
          price: prod.price,
          imageUrl: prod.imageUrl,
          affiliateLink: prod.offerLink || prod.productLink,
          itemId: prod.itemId,
          shopId: prod.shopId,
          siteUrl: origin,
        }),
      });
      const data = await safeResponseJson(res);
      if (data.success && data.maskedUrl) {
        setMaskedLink(data.maskedUrl);
        setSelectedProduct((prev) => (prev ? { ...prev, slug: data.slug, maskedUrl: data.maskedUrl } : null));
        setLoadingMaskedLink(false);
        return data.maskedUrl;
      }
    } catch (err) {
      console.error("Erro ao gerar link mascarado:", err);
    }
    const cleanSlug = prod.productName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 35);
    const fallback = `${origin}/go/${cleanSlug}`;
    setMaskedLink(fallback);
    setLoadingMaskedLink(false);
    return fallback;
  };

  const handleTabChange = (tab: typeof TRENDING_TABS[0]) => {
    setActiveTab(tab.id);
    setSearchQuery("");
    if (tab.id === "youtube") {
      setYtCategory("todos");
      fetchYouTubeAchadinhos();
      return;
    }
    if (tab.id === "techzone") {
      fetchTechZoneProducts(false);
      return;
    }
    if (tab.id === "most_clicked") {
      fetchMostClickedProducts(mostClickedDays);
      return;
    }
    if (tab.id === "flash_deals") {
      fetchFlashDealProducts(flashCategoryId);
      return;
    }
    fetchTrendingProducts(tab.keyword, 1, false, tab.id);
  };

  // Busca vídeos do canal TechZone (@techzone3887) e localiza produtos equivalentes na Shopee
  const fetchTechZoneProducts = async (force = false) => {
    setLoadingTechzone(true);
    setTechzoneError(null);
    try {
      const res = await fetch(`/api/admin/youtube/techzone?maxVideos=5&force=${force ? "1" : "0"}`);
      const data = await safeResponseJson(res);
      if (!res.ok || !data.success) throw new Error(data.error || `Erro ${res.status}`);
      setTechzoneVideos(data.videos || []);
      setTechzoneNodes(data.nodes || []);
      if (data.channelUrl) setTechzoneChannelUrl(data.channelUrl);
      if (!data.videos?.length && !data.nodes?.length) {
        setTechzoneError("Nenhum produto TechZone encontrado no momento. Clique em Atualizar Canal para tentar novamente.");
      }
    } catch (e: any) {
      setTechzoneVideos([]);
      setTechzoneNodes([]);
      setTechzoneError(e?.message || "Erro ao analisar o canal TechZone.");
    } finally {
      setLoadingTechzone(false);
    }
  };

  // Busca vídeos de achadinhos no YouTube e identifica os produtos da Shopee citados
  const fetchYouTubeAchadinhos = async (opts: { query?: string; force?: boolean; recent?: boolean } = {}) => {
    setLoadingYt(true);
    setYtError(null);
    try {
      const q = (opts.query ?? "").trim();
      const params = new URLSearchParams({ videos: "8" });
      const isYtLink = /youtu\.?be/i.test(q);
      if (isYtLink) params.set("url", q);
      else if (q) params.set("q", q);
      if (opts.force) params.set("force", "1");
      if (!(opts.recent ?? ytOnlyRecent)) params.set("recent", "0");

      const res = await fetch(`/api/admin/youtube/achadinhos?${params.toString()}`);
      const data = await safeResponseJson(res);
      if (!res.ok || !data.success) throw new Error(data.error || `Erro ${res.status}`);
      setYtVideos(data.videos || []);
      if (!data.videos?.length) setYtError("Nenhum vídeo com links da Shopee foi encontrado para essa busca.");
    } catch (e: any) {
      setYtVideos([]);
      setYtError(e?.message || "Falha ao buscar achadinhos do YouTube.");
    } finally {
      setLoadingYt(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === "youtube") {
      fetchYouTubeAchadinhos({ query: searchQuery });
      return;
    }
    if (searchQuery.trim()) {
      fetchTrendingProducts(searchQuery.trim(), 1, false, activeTab);
    }
  };

  // Carregar histórico de vídeos
  const fetchSavedVideos = async () => {
    setLoadingSaved(true);
    try {
      const res = await fetch("/api/admin/dark-video/queue?status=todos");
      const data = await safeResponseJson(res);
      if (data.items) {
        setSavedVideos(data.items);
      }
    } catch {}
    setLoadingSaved(false);
  };

  // ── AÇÃO: Selecionar Produto (Vai para Passo 2) ──
  const handleSelectProduct = async (prod: ProductItem) => {
    setSelectedProduct(prod);
    setSellerVideoUrl(prod.videoUrl || null);
    if (prod.videoUrl) {
      setAvailableVideos([{ url: prod.videoUrl, title: "Vídeo do Produto", type: "gallery" }]);
    } else {
      setAvailableVideos([]);
    }
    const hasNumericIds =
      /^\d{4,20}$/.test(String(prod.shopId || "")) && /^\d{5,20}$/.test(String(prod.itemId || ""));
    setDesktopShopeeUrl(
      hasNumericIds
        ? `https://shopee.com.br/product/${prod.shopId}/${prod.itemId}`
        : prod.productLink || prod.offerLink || null
    );
    setCurrentStep(2);
    ensureMaskedLink(prod);
  };

  // Upload direto de arquivo de vídeo do computador
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingVideo(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/admin/video/upload", {
        method: "POST",
        body: formData,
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
        setSellerVideoUrl(data.videoUrl);
        setAvailableVideos((prev) => [
          { url: data.videoUrl, title: `📁 ${file.name}`, type: "upload" },
          ...prev.filter((v) => v.url !== data.videoUrl),
        ]);
      } else {
        throw new Error(data.error || "Falha no envio do vídeo");
      }
    } catch (err: any) {
      alert("Erro ao enviar vídeo: " + err.message);
    } finally {
      setUploadingVideo(false);
      e.target.value = "";
    }
  };

  // Importa automaticamente o vídeo mais recente da pasta Downloads (após clicar em Transferir na Shopee)
  const handleImportLatestDownload = async () => {
    setUploadingVideo(true);
    try {
      const res = await fetch("/api/admin/video/import-latest-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProduct?.productId,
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
        setSellerVideoUrl(data.videoUrl);
        setAvailableVideos((prev) => [
          { url: data.videoUrl, title: `📥 ${data.fileName} (Downloads)`, type: "upload" },
          ...prev.filter((v) => v.url !== data.videoUrl),
        ]);
      } else {
        throw new Error(data.error || "Nenhum vídeo recente encontrado na pasta Downloads.");
      }
    } catch (err: any) {
      alert("Erro ao puxar vídeo dos Downloads: " + err.message);
    } finally {
      setUploadingVideo(false);
    }
  };

  // ── Gerar Narrativa com Gemini AI (Passo 3) ──
  const handleGenerateGeminiNarrative = async () => {
    if (!selectedProduct) return;
    setGeneratingScript(true);
    setNarrationAudioUrl(null);
    try {
      const res = await fetch("/api/admin/dark-video/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: selectedProduct.productName,
          price: Number(selectedProduct.price) || null,
          categoryName: selectedProduct.isFlashDeal ? "Ofertas Relâmpago Shopee" : "Achadinhos Shopee",
          maskedUrl: maskedLink,
          voiceId,
          withAudio: true,
          isFlashDeal: Boolean(selectedProduct.isFlashDeal),
        }),
      });
      const data = await safeResponseJson(res);
      if (data.success) {
        setScriptText(data.script || "");
        setCaptionText(data.caption || "");
        setPinnedComment(data.pinnedComment || "");
        setViralTitles(Array.isArray(data.viralTitles) ? data.viralTitles : []);
        setHookLabel(typeof data.hookLabel === "string" ? data.hookLabel : "");
        setPromoAdTitle(typeof data.promoAdTitle === "string" ? data.promoAdTitle : "");
        setPromoAdText(typeof data.promoAdText === "string" ? data.promoAdText : "");
        const nextTags =
          Array.isArray(data.tags) && data.tags.length > 0
            ? data.tags
            : generateShortsVideoTags({
                productName: selectedProduct.productName,
                extraTags: Array.isArray(data.hashtags) ? data.hashtags : [],
              });
        setVideoTags(nextTags);
        if (data.audioUrl) {
          setNarrationAudioUrl(data.audioUrl);
        }
      } else {
        throw new Error(data.error || "Erro ao gerar narrativa");
      }
    } catch (e: any) {
      alert("Falha ao gerar roteiro com Gemini AI: " + e.message);
    } finally {
      setGeneratingScript(false);
    }
  };

  // Gerar ou regravar apenas o áudio para o texto editado (usando Gemini 3.8 TTS voz humana!)
  const handleRegenerateAudio = async () => {
    if (!scriptText.trim()) return;
    setGeneratingAudio(true);
    try {
      const res = await fetch("/api/admin/dark-video/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: selectedProduct?.productName || "Achadinho",
          customScriptText: scriptText.trim(),
          voiceId,
          withAudio: true,
        }),
      });
      const data = await safeResponseJson(res);
      if (!res.ok || !data.audioUrl) {
        throw new Error(data.error || "Não foi possível regravar o áudio");
      }
      setNarrationAudioUrl(data.audioUrl);
    } catch (e: any) {
      alert("Erro ao sintetizar áudio: " + e.message);
    } finally {
      setGeneratingAudio(false);
    }
  };

  // Quando avança para o Passo 3, gera a narrativa automaticamente se estiver vazia
  const handleGoToStep3 = () => {
    setCurrentStep(3);
    if (!scriptText && selectedProduct) {
      handleGenerateGeminiNarrative();
    }
  };

  // ── Renderizar Vídeo Final para Shorts, TikTok e Kwai (Passo 4) ──
  const handleRenderFinalVideo = async () => {
    if (!selectedProduct) return;
    setIsRendering(true);
    setRenderProgress("Iniciando renderização de vídeo vertical 9:16...");
    try {
      const priceNum = Number(selectedProduct.price) || 0;
      const res = await fetch("/api/admin/dark-video/render-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: selectedProduct.productName,
          price: priceNum,
          imageUrl: selectedProduct.imageUrl,
          sellerVideoUrl: sellerVideoUrl,
          scriptText: scriptText,
          captionText: captionText,
          affiliateLink: maskedLink || selectedProduct.offerLink || selectedProduct.productLink,
          sales: selectedProduct.sales,
          discountRate: selectedProduct.priceDiscountRate || selectedProduct.discountRate,
          voiceId,
          withMusic,
          viralTitles,
          pinnedComment,
          tags: effectiveVideoTags,
          hookLabel: hookLabel || undefined,
          promoAdTitle: effectivePromoCopy.promoAdTitle,
          promoAdText: effectivePromoCopy.promoAdText,
          isFlashDeal: Boolean(selectedProduct.isFlashDeal),
        }),
      });
      const data = await safeResponseJson(res);
      if (data.success && data.videoUrl) {
        setFinalVideoUrl(data.videoUrl);
        setFinalCloudPublished(Boolean(data.cloudPublished));
        await fetchSavedVideos();
      } else {
        throw new Error(data.error || "Falha ao renderizar vídeo.");
      }
    } catch (e: any) {
      alert("Erro na renderização: " + e.message);
    } finally {
      setIsRendering(false);
    }
  };

  const handleCopyCaption = () => {
    if (!captionText) return;
    navigator.clipboard.writeText(captionText);
    setCopiedCaption(true);
    setTimeout(() => setCopiedCaption(false), 2500);
  };

  const handleCopyPinnedComment = () => {
    if (!pinnedComment) return;
    navigator.clipboard.writeText(pinnedComment);
    setCopiedPinnedComment(true);
    setTimeout(() => setCopiedPinnedComment(false), 2500);
  };

  const handleCopyTitle = (title: string, index: number) => {
    navigator.clipboard.writeText(title);
    setCopiedTitleIndex(index);
    setTimeout(() => setCopiedTitleIndex(null), 2500);
  };

  // Garante que sempre existam tags SEO prontas mesmo se o usuário avançar direto pro Passo 4
  const effectiveVideoTags = useMemo(() => {
    if (videoTags.length > 0) return videoTags;
    if (!selectedProduct) return [];
    return generateShortsVideoTags({ productName: selectedProduct.productName });
  }, [videoTags, selectedProduct]);

  const effectivePromoCopy = useMemo(() => {
    const fallback = buildPromoAdCopy({
      titleOrProduct: selectedProduct?.productName || "Achadinhos da Shopee",
      siteUrl: DEFAULT_SITE_URL,
    });
    return {
      promoAdTitle: promoAdTitle.trim() || fallback.promoAdTitle,
      promoAdText: promoAdText.trim() || fallback.promoAdText,
    };
  }, [promoAdTitle, promoAdText, selectedProduct]);

  const tagsAsCommaString = useMemo(() => effectiveVideoTags.join(", "), [effectiveVideoTags]);

  const tagsAsHashtagsString = useMemo(
    () =>
      effectiveVideoTags
        .slice(0, 10)
        .map((t) => "#" + t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "").toLowerCase())
        .filter((h) => h.length > 2)
        .join(" "),
    [effectiveVideoTags]
  );

  const handleCopyTags = () => {
    if (!tagsAsCommaString) return;
    navigator.clipboard.writeText(tagsAsCommaString);
    setCopiedTags(true);
    setTimeout(() => setCopiedTags(false), 2500);
  };

  const handleCopyHashtags = () => {
    if (!tagsAsHashtagsString) return;
    navigator.clipboard.writeText(tagsAsHashtagsString);
    setCopiedHashtags(true);
    setTimeout(() => setCopiedHashtags(false), 2500);
  };

  const handleAddCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTagInput.replace(/^#+/, "").replace(/[,]+/g, " ").trim().toLowerCase();
    if (!cleaned) return;
    const base = effectiveVideoTags;
    if (!base.some((t) => t.toLowerCase() === cleaned)) {
      setVideoTags([...base, cleaned]);
    }
    setNewTagInput("");
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setVideoTags(effectiveVideoTags.filter((t) => t !== tagToRemove));
  };

  const handleResetWorkflow = () => {
    setSelectedProduct(null);
    setSellerVideoUrl(null);
    setScriptText("");
    setCaptionText("");
    setPinnedComment("");
    setViralTitles([]);
    setVideoTags([]);
    setNewTagInput("");
    setFinalVideoUrl(null);
    setFinalCloudPublished(false);
    setMaskedLink("");
    setCurrentStep(1);
  };

  // Card de produto reutilizado nas abas da Shopee e em "Achadinhos do YouTube"
  const renderProductCard = (
    p: ProductItem & { mentionedAs?: string; matchType?: "link" | "keyword" },
    key: string
  ) => {
    const discount = p.priceDiscountRate || p.discountRate;
    const priceNum = Number(p.price) || 0;
    return (
      <div
        key={key}
        style={{
          background: "#fff", borderRadius: "16px", border: "1px solid #e2e8f0",
          overflow: "hidden", display: "flex", flexDirection: "column",
          justifyContent: "space-between", boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
          transition: "transform 0.15s ease",
        }}
      >
        <div>
          <div style={{ position: "relative", width: "100%", aspectRatio: "1/1", background: "#f1f5f9" }}>
            <img src={p.imageUrl} alt={p.productName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            {discount ? (
              <div style={{ position: "absolute", top: "8px", right: "8px", background: "#ef4444", color: "#fff", fontSize: "0.72rem", fontWeight: 900, padding: "2px 8px", borderRadius: "6px" }}>
                -{discount}%
              </div>
            ) : null}
            {typeof p.clicks === "number" && p.clicks > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "8px",
                  left: "8px",
                  background: "rgba(234, 88, 12, 0.94)",
                  color: "#fff",
                  fontSize: "0.72rem",
                  fontWeight: 900,
                  padding: "3px 8px",
                  borderRadius: "7px",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
                }}
              >
                👆 {p.clicks} {p.clicks === 1 ? "clique" : "cliques"}
              </div>
            )}
            {p.matchType && (
              <div
                title={p.matchType === "link" ? "Produto exato do link na descrição do vídeo" : "Produto similar encontrado pelo nome citado no vídeo"}
                style={{ position: "absolute", top: "8px", left: "8px", background: p.matchType === "link" ? "#16a34a" : "#f59e0b", color: "#fff", fontSize: "0.65rem", fontWeight: 900, padding: "2px 7px", borderRadius: "6px" }}
              >
                {p.matchType === "link" ? "✓ PRODUTO EXATO" : "≈ SIMILAR"}
              </div>
            )}
            {p.sales ? (
              <div style={{ position: "absolute", bottom: "8px", left: "8px", background: "rgba(0,0,0,0.75)", color: "#facc15", fontSize: "0.72rem", fontWeight: 800, padding: "3px 8px", borderRadius: "6px", display: "flex", alignItems: "center", gap: "4px" }}>
                <Flame size={12} /> {p.sales >= 1000 ? `${(p.sales / 1000).toFixed(1)}k` : p.sales} vendidos
              </div>
            ) : null}
          </div>

          <div style={{ padding: "12px" }}>
            <h4 style={{ margin: "0 0 6px 0", fontSize: "0.88rem", fontWeight: 700, color: "#1e293b", lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {p.productName}
            </h4>
            <div style={{ fontSize: "1.15rem", fontWeight: 900, color: "#FF5722" }}>
              R$ {priceNum.toFixed(2).replace(".", ",")}
            </div>
            {p.mentionedAs && (
              <div style={{ marginTop: "6px", fontSize: "0.72rem", color: "#64748b", lineHeight: 1.35, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                🎬 No vídeo: <em>“{p.mentionedAs}”</em>
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: "12px", borderTop: "1px solid #f1f5f9", display: "flex", flexDirection: "column", gap: "6px" }}>
          <button
            onClick={() => handleSelectProduct(p)}
            style={{
              width: "100%", padding: "10px", borderRadius: "10px", border: "none",
              background: "linear-gradient(135deg, #FF5722 0%, #FF7A00 100%)",
              color: "#fff", fontWeight: 800, fontSize: "0.85rem", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center", gap: "6px",
              boxShadow: "0 4px 12px rgba(255,87,34,0.3)"
            }}
          >
            Criar Shorts 9:16 Deste Produto
          </button>
          {onSendToLongVideo && (
            <button
              type="button"
              onClick={() =>
                onSendToLongVideo({
                  id: String(p.itemId),
                  itemId: String(p.itemId),
                  shopId: String(p.shopId),
                  name: p.productName,
                  price: priceNum,
                  imageUrl: p.imageUrl,
                  link: p.offerLink || p.productLink || "",
                  ratingStar: 4.8,
                  sales: p.sales || 0,
                  discount: discount || undefined,
                  sellerVideoUrl: p.videoUrl || null,
                })
              }
              style={{
                width: "100%", padding: "7px 10px", borderRadius: "9px",
                border: "1px solid #cbd5e1", background: "#f8fafc", color: "#334155",
                fontWeight: 700, fontSize: "0.76rem", cursor: "pointer",
              }}
            >
              ➕ Enviar p/ Vídeo Longo 16:9
            </button>
          )}
        </div>
      </div>
    );
  };

  const displayedYtVideos = useMemo(() => {
    if (ytSort === "padrao") return ytVideos;

    const mentionFreq = new Map<string, number>();
    for (const video of ytVideos) {
      for (const prod of video.products) {
        const key = String(prod.itemId);
        mentionFreq.set(key, (mentionFreq.get(key) || 0) + 1);
      }
    }

    if (ytSort === "mais_vendidos") {
      return ytVideos
        .map((video) => ({
          ...video,
          products: [...video.products].sort((a, b) => {
            const salesDiff = (b.sales || 0) - (a.sales || 0);
            if (salesDiff !== 0) return salesDiff;
            const discB = b.priceDiscountRate ?? b.discountRate ?? 0;
            const discA = a.priceDiscountRate ?? a.discountRate ?? 0;
            return discB - discA;
          }),
        }))
        .sort((a, b) => {
          const maxA = a.products[0]?.sales || 0;
          const maxB = b.products[0]?.sales || 0;
          if (maxB !== maxA) return maxB - maxA;
          const sumA = a.products.reduce((acc, p) => acc + (p.sales || 0), 0);
          const sumB = b.products.reduce((acc, p) => acc + (p.sales || 0), 0);
          return sumB - sumA;
        });
    }

    return ytVideos
      .map((video) => ({
        ...video,
        products: [...video.products].sort((a, b) => {
          const freqDiff =
            (mentionFreq.get(String(b.itemId)) || 0) -
            (mentionFreq.get(String(a.itemId)) || 0);
          if (freqDiff !== 0) return freqDiff;
          return (b.sales || 0) - (a.sales || 0);
        }),
      }))
      .sort((a, b) => {
        const viewsDiff = parseViewsCount(b.views) - parseViewsCount(a.views);
        if (viewsDiff !== 0) return viewsDiff;
        return b.products.length - a.products.length;
      });
  }, [ytVideos, ytSort]);

  return (
    <div style={{ maxWidth: "1200px", margin: "0 auto", paddingBottom: "4rem" }}>
      {/* ── CABEÇALHO DO ESTÚDIO ── */}
      <div
        style={{
          background: "linear-gradient(135deg, #090a0f 0%, #161824 100%)",
          borderRadius: "24px",
          padding: "2rem",
          marginBottom: "2rem",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          boxShadow: "0 20px 40px rgba(0,0,0,0.4)",
          color: "#fff",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "1.25rem" }}>
          <div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "rgba(0, 102, 255, 0.15)", border: "1px solid rgba(0, 102, 255, 0.4)", color: "#60a5fa", padding: "5px 14px", borderRadius: "100px", fontSize: "0.8rem", fontWeight: 800, marginBottom: "8px" }}>
              <img src="/logo.png" alt="Logo" style={{ width: "20px", height: "20px", borderRadius: "50%", objectFit: "cover", border: "1px solid #0066FF" }} />
              ESTÚDIO VIRAL ACHADINHOS DO DIA ➔ SHORTS, TIKTOK & KWAI
            </div>
            <h1 style={{ fontSize: "2rem", fontWeight: 900, margin: "0 0 6px 0", letterSpacing: "-0.02em" }}>
              Criador de Vídeos de Alta Conversão
            </h1>
            <p style={{ color: "#94a3b8", fontSize: "0.92rem", margin: 0, maxWidth: "620px" }}>
              Crie vídeos com os maiores sucessos de vendas da Shopee em 4 etapas guiadas com IA do Gemini e narração neural.
            </p>
          </div>

          <div style={{ display: "flex", gap: "10px" }}>
            <button
              onClick={() => setShowHistory(!showHistory)}
              style={{
                display: "flex", alignItems: "center", gap: "6px",
                background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)",
                padding: "10px 16px", borderRadius: "12px", color: "#fff",
                fontWeight: 700, fontSize: "0.85rem", cursor: "pointer",
              }}
            >
              <Film size={16} /> Meus Vídeos Gerados ({savedVideos.length})
            </button>
            {selectedProduct && (
              <button
                onClick={handleResetWorkflow}
                style={{
                  display: "flex", alignItems: "center", gap: "6px",
                  background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)",
                  padding: "10px 16px", borderRadius: "12px", color: "#f87171",
                  fontWeight: 700, fontSize: "0.85rem", cursor: "pointer",
                }}
              >
                Recomeçar
              </button>
            )}
          </div>
        </div>

        {/* ── BARRA DE PROGRESSO EM 4 PASSOS ── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px", marginTop: "1rem" }}>
          {[
            { step: 1, title: "1. Mais Vendidos", desc: "Buscas em alta na Shopee" },
            { step: 2, title: "2. Vídeo do Produto", desc: "Vídeo original do vendedor" },
            { step: 3, title: "3. Narrativa Gemini", desc: "Roteiro persuasivo e legenda" },
            { step: 4, title: "4. Gerar Vídeo", desc: "YouTube Shorts, TikTok & Kwai" },
          ].map((s) => {
            const isActive = currentStep === s.step;
            const isCompleted = currentStep > s.step;
            return (
              <div
                key={s.step}
                onClick={() => {
                  if (s.step === 1 || (s.step === 2 && selectedProduct) || (s.step === 3 && selectedProduct) || (s.step === 4 && selectedProduct && scriptText)) {
                    setCurrentStep(s.step as any);
                  }
                }}
                style={{
                  background: isActive
                    ? "linear-gradient(135deg, rgba(255,87,34,0.25), rgba(255,122,0,0.15))"
                    : isCompleted
                    ? "rgba(16, 185, 129, 0.12)"
                    : "rgba(255,255,255,0.03)",
                  border: isActive
                    ? "2px solid #FF5722"
                    : isCompleted
                    ? "1px solid #10b981"
                    : "1px solid rgba(255,255,255,0.08)",
                  borderRadius: "14px",
                  padding: "12px 14px",
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
                  <span style={{ fontSize: "0.85rem", fontWeight: 800, color: isActive ? "#FF7A00" : isCompleted ? "#10b981" : "#94a3b8" }}>
                    {s.title}
                  </span>
                  {isCompleted && <CheckCircle size={14} color="#10b981" />}
                </div>
                <div style={{ fontSize: "0.72rem", color: "#64748b" }}>{s.desc}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── PASSO 1: PROCURAR MAIS VENDIDOS & BUSCAS EM ALTA ── */}
      {currentStep === 1 && (
        <div style={{ background: "#fff", borderRadius: "20px", border: "1px solid #e2e8f0", padding: "1.75rem", boxShadow: "0 4px 20px rgba(0,0,0,0.04)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "1.25rem" }}>
            <div>
              <h2 style={{ fontSize: "1.35rem", fontWeight: 900, margin: "0 0 4px 0", color: "#0f172a" }}>
                Passo 1: Escolha um Produto Campeão de Vendas
              </h2>
              <p style={{ margin: 0, color: "#64748b", fontSize: "0.88rem" }}>
                Estes são os produtos com maior volume de buscas e vendas confirmadas na Shopee. Selecione um para criar o vídeo.
              </p>
            </div>

            {/* Barra de Busca de Tendências */}
            <form onSubmit={handleSearchSubmit} style={{ display: "flex", gap: "8px" }}>
              <input
                type="text"
                placeholder={activeTab === "youtube" ? "Tema no YouTube ou link de um vídeo..." : "Pesquisar termo em alta (ex: copo termico)..."}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  padding: "10px 14px", borderRadius: "10px", border: "1px solid #cbd5e1",
                  fontSize: "0.85rem", width: "260px", outline: "none"
                }}
              />
              <button
                type="submit"
                style={{
                  background: activeTab === "youtube" ? "#FF0000" : "#FF5722", border: "none", color: "#fff", padding: "10px 16px",
                  borderRadius: "10px", fontWeight: 800, fontSize: "0.85rem", cursor: "pointer",
                  display: "flex", alignItems: "center", gap: "6px"
                }}
              >
                <Search size={14} /> Buscar
              </button>
            </form>
          </div>

          {/* Atalhos de 1 clique: Buscas em Alta Hoje na Shopee */}
          {dailyTrendingTerms.length > 0 && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "6px",
                marginBottom: "0.85rem",
                padding: "8px 12px",
                borderRadius: "12px",
                background: "#fff7f2",
                border: "1px solid rgba(255, 87, 34, 0.2)",
              }}
            >
              <span
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 800,
                  color: "#ee4d2d",
                  marginRight: "4px",
                  whiteSpace: "nowrap",
                }}
              >
                🔥 Buscas em alta hoje:
              </span>
              {dailyTrendingTerms.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setActiveTab("top_geral");
                    setSearchQuery(term);
                    fetchTrendingProducts(term, 1, false, "top_geral");
                  }}
                  style={{
                    border: "1px solid rgba(255, 87, 34, 0.28)",
                    background: searchQuery === term ? "#FF5722" : "#fff",
                    color: searchQuery === term ? "#fff" : "#334155",
                    borderRadius: "999px",
                    padding: "4px 11px",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {term}
                </button>
              ))}
            </div>
          )}

          {/* Abas de Tendências Oficiais */}
          <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "12px", marginBottom: "1.5rem" }}>
            {TRENDING_TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              const isYt = tab.id === "youtube";
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab)}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "100px",
                    border: isSelected ? "none" : isYt ? "1px solid #fecaca" : "none",
                    background: isSelected ? (isYt ? "#FF0000" : "#FF5722") : isYt ? "#fef2f2" : "#f1f5f9",
                    color: isSelected ? "#fff" : isYt ? "#dc2626" : "#475569",
                    fontWeight: 800,
                    fontSize: "0.82rem",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    transition: "all 0.15s ease",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Banner das Ofertas Relâmpago */}
          {activeTab === "flash_deals" && (
            <div
              style={{
                background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)",
                border: "1px solid #fcd34d",
                borderRadius: "14px",
                padding: "12px 16px",
                marginBottom: "1.25rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <div style={{ fontWeight: 900, fontSize: "0.92rem", color: "#92400e" }}>
                    ⚡ Ofertas Relâmpago da Shopee
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "#78350f" }}>
                    Apenas os Shorts gerados por esta aba recebem a narrativa de promoção válida até o final do dia + aviso de preço atualizado no link do comentário fixado.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fetchFlashDealProducts(flashCategoryId, true)}
                  disabled={loadingProducts}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "7px 12px",
                    borderRadius: "9px",
                    border: "none",
                    background: "#d97706",
                    color: "#fff",
                    fontWeight: 800,
                    fontSize: "0.76rem",
                    cursor: loadingProducts ? "not-allowed" : "pointer",
                  }}
                >
                  <RefreshCw size={13} className={loadingProducts ? "animate-spin" : ""} /> Atualizar Ofertas
                </button>
              </div>
              {flashCategories.length > 0 && (
                <div style={{ display: "flex", gap: "6px", overflowX: "auto", paddingTop: "10px" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setFlashCategoryId(0);
                      fetchFlashDealProducts(0);
                    }}
                    style={{
                      padding: "5px 11px",
                      borderRadius: "999px",
                      border: flashCategoryId === 0 ? "none" : "1px solid #fcd34d",
                      background: flashCategoryId === 0 ? "#b45309" : "#fff",
                      color: flashCategoryId === 0 ? "#fff" : "#92400e",
                      fontWeight: 800,
                      fontSize: "0.74rem",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Todas
                  </button>
                  {flashCategories.map((c, idx) => (
                    <button
                      key={`${c.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        setFlashCategoryId(c.id);
                        fetchFlashDealProducts(c.id);
                      }}
                      style={{
                        padding: "5px 11px",
                        borderRadius: "999px",
                        border: flashCategoryId === c.id ? "none" : "1px solid #fcd34d",
                        background: flashCategoryId === c.id ? "#b45309" : "#fff",
                        color: flashCategoryId === c.id ? "#fff" : "#92400e",
                        fontWeight: 800,
                        fontSize: "0.74rem",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Banner de Período quando na aba Mais Clicados do Site */}
          {activeTab === "most_clicked" && (
            <div
              style={{
                background: "linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)",
                border: "1px solid #fdba74",
                borderRadius: "14px",
                padding: "12px 16px",
                marginBottom: "1.25rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div>
                <div style={{ fontWeight: 900, fontSize: "0.92rem", color: "#9a3412" }}>
                  📈 Produtos Mais Clicados no Seu Site (Audiência Real!)
                </div>
                <div style={{ fontSize: "0.78rem", color: "#7c2d12" }}>
                  Produtos ordenados pelos cliques reais do seu catálogo — clique em qualquer um para criar Short 9:16 ou mande para o Vídeo Longo 16:9.
                </div>
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {[
                  { d: 7, label: "7 dias" },
                  { d: 30, label: "30 dias" },
                  { d: 90, label: "90 dias" },
                  { d: 0, label: "Todo período" },
                ].map((opt) => (
                  <button
                    key={opt.d}
                    type="button"
                    onClick={() => {
                      setMostClickedDays(opt.d);
                      fetchMostClickedProducts(opt.d);
                    }}
                    style={{
                      padding: "6px 11px",
                      borderRadius: "9px",
                      border: mostClickedDays === opt.d ? "none" : "1px solid #fdba74",
                      background: mostClickedDays === opt.d ? "#ea580c" : "#fff",
                      color: mostClickedDays === opt.d ? "#fff" : "#9a3412",
                      fontWeight: 800,
                      fontSize: "0.76rem",
                      cursor: "pointer",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── ACHADINHOS DO YOUTUBE ── */}
          {activeTab === "youtube" ? (
            <div>
              <div
                style={{
                  background: "linear-gradient(135deg, #0f0f0f 0%, #282828 100%)",
                  borderRadius: "16px", padding: "16px 20px", marginBottom: "1.25rem", color: "#fff",
                  display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div style={{ background: "#FF0000", width: "44px", height: "31px", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Play size={18} fill="#fff" color="#fff" />
                  </div>
                  <div>
                    <div style={{ fontWeight: 900, fontSize: "1rem" }}>Achadinhos do YouTube</div>
                    <div style={{ fontSize: "0.78rem", color: "#aaa" }}>
                      Vídeos recentes sobre a Shopee → produtos identificados pelo link da descrição, já com o SEU link de afiliado.
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", fontWeight: 700, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={ytOnlyRecent}
                      onChange={(e) => {
                        setYtOnlyRecent(e.target.checked);
                        fetchYouTubeAchadinhos({ query: searchQuery, recent: e.target.checked });
                      }}
                    />
                    Mais recentes
                  </label>
                  <button
                    onClick={() => fetchYouTubeAchadinhos({ query: searchQuery, force: true })}
                    disabled={loadingYt}
                    style={{
                      background: "#FF0000", border: "none", color: "#fff", padding: "8px 14px", borderRadius: "10px",
                      fontWeight: 800, fontSize: "0.8rem", cursor: loadingYt ? "not-allowed" : "pointer",
                      display: "flex", alignItems: "center", gap: "6px",
                    }}
                  >
                    <RefreshCw size={14} className={loadingYt ? "animate-spin" : ""} /> Atualizar
                  </button>
                </div>
              </div>

              {/* Chips de Categorias para Achadinhos do YouTube */}
              <div style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "10px", marginBottom: "0.75rem" }}>
                {YT_CATEGORIES.map((cat) => {
                  const selected = ytCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setYtCategory(cat.id);
                        setSearchQuery(cat.query);
                        fetchYouTubeAchadinhos({ query: cat.query });
                      }}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "100px",
                        border: selected ? "none" : "1px solid #e2e8f0",
                        background: selected ? "#FF0000" : "#fff",
                        color: selected ? "#fff" : "#334155",
                        fontWeight: 700,
                        fontSize: "0.76rem",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Filtro / Ordenação: Mais vendidos e Mais procurados */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "10px",
                  marginBottom: "0.85rem",
                  padding: "10px 14px",
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.76rem", fontWeight: 800, color: "#475569" }}>
                    Filtrar / Ordenar:
                  </span>
                  {YT_SORT_OPTIONS.map((opt) => {
                    const active = ytSort === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.title}
                        onClick={() => setYtSort(opt.id)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "100px",
                          border: active ? "none" : "1px solid #cbd5e1",
                          background: active ? "#0f172a" : "#fff",
                          color: active ? "#fff" : "#334155",
                          fontWeight: 800,
                          fontSize: "0.76rem",
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                          transition: "all 0.15s ease",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {ytSort !== "padrao" && (
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      color: "#b91c1c",
                      background: "#fee2e2",
                      padding: "3px 10px",
                      borderRadius: "999px",
                    }}
                  >
                    {ytSort === "mais_vendidos"
                      ? "Ordenado por vendas na Shopee"
                      : "Ordenado por visualizações no YouTube"}
                  </span>
                )}
              </div>

              <div style={{ fontSize: "0.78rem", color: "#64748b", marginBottom: "1rem" }}>
                💡 Use a busca acima para trocar o tema (ex: <em>achadinhos cozinha shopee</em>) ou cole o link de um vídeo do YouTube para analisar só ele.
              </div>

              {loadingYt ? (
                <div style={{ textAlign: "center", padding: "4rem", color: "#64748b" }}>
                  <RefreshCw size={28} className="animate-spin" style={{ margin: "0 auto 12px auto", color: "#FF0000" }} />
                  Analisando vídeos do YouTube e identificando os produtos na Shopee... (10-30s)
                </div>
              ) : ytError ? (
                <div style={{ textAlign: "center", padding: "2.5rem", background: "#fef2f2", color: "#b91c1c", borderRadius: "14px", fontWeight: 600 }}>
                  {ytError}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
                  {displayedYtVideos.map((v) => (
                    <div key={v.videoId} style={{ border: "1px solid #e2e8f0", borderRadius: "18px", padding: "1rem", background: "#fafafa" }}>
                      <div style={{ display: "flex", gap: "14px", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap" }}>
                        <a href={v.url} target="_blank" rel="noopener noreferrer" style={{ position: "relative", flexShrink: 0 }}>
                          <img src={v.thumbnail} alt="" style={{ width: "160px", height: "90px", objectFit: "cover", borderRadius: "10px", display: "block" }} />
                          <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ background: "rgba(255,0,0,0.9)", borderRadius: "8px", padding: "4px 10px", display: "flex" }}>
                              <Play size={14} fill="#fff" color="#fff" />
                            </span>
                          </span>
                          {v.isShort && (
                            <span style={{ position: "absolute", top: "6px", left: "6px", background: "#FF0000", color: "#fff", fontSize: "0.65rem", fontWeight: 900, padding: "1px 6px", borderRadius: "4px" }}>
                              SHORTS
                            </span>
                          )}
                        </a>
                        <div style={{ flex: 1, minWidth: "220px" }}>
                          <a href={v.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, fontSize: "0.95rem", color: "#0f172a", textDecoration: "none", lineHeight: 1.35, display: "block" }}>
                            {v.title}
                          </a>
                          <div style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "4px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                            {v.channel && <span>📺 {v.channel}</span>}
                            {v.publishedTime && <span>🕒 {v.publishedTime}</span>}
                            {v.views && <span>👁 {v.views}</span>}
                          </div>
                          <div style={{ marginTop: "6px", display: "inline-block", background: "#dcfce7", color: "#15803d", fontSize: "0.72rem", fontWeight: 800, padding: "2px 10px", borderRadius: "999px" }}>
                            ✅ {v.products.length} de {v.mentions} produtos identificados na Shopee
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1rem" }}>
                        {v.products.map((p, idx) => renderProductCard(p, `${v.videoId}-${p.itemId || idx}-${idx}`))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === "techzone" ? (
            <div>
              <div
                style={{
                  background: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #7c2d12 100%)",
                  borderRadius: "16px",
                  padding: "16px 20px",
                  marginBottom: "1.25rem",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    style={{
                      background: "linear-gradient(135deg, #ff5722, #f59e0b)",
                      width: "44px",
                      height: "44px",
                      borderRadius: "12px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "1.35rem",
                      flexShrink: 0,
                    }}
                  >
                    🤖
                  </div>
                  <div>
                    <div style={{ fontWeight: 900, fontSize: "1rem" }}>
                      Produtos TechZone (@techzone3887)
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "#cbd5e1" }}>
                      Analisa os vídeos reais de gadgets e invenções do canal TechZone e localiza os produtos equivalentes na Shopee com seu link de afiliado.
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <a
                    href={techzoneChannelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      background: "rgba(255,255,255,0.12)",
                      border: "1px solid rgba(255,255,255,0.22)",
                      color: "#fff",
                      padding: "8px 12px",
                      borderRadius: "10px",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    📺 Abrir Canal
                  </a>
                  <button
                    type="button"
                    onClick={() => fetchTechZoneProducts(true)}
                    disabled={loadingTechzone}
                    style={{
                      background: "#FF5722",
                      border: "none",
                      color: "#fff",
                      padding: "8px 14px",
                      borderRadius: "10px",
                      fontWeight: 800,
                      fontSize: "0.78rem",
                      cursor: loadingTechzone ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <RefreshCw size={14} className={loadingTechzone ? "animate-spin" : ""} />
                    {loadingTechzone ? "Analisando..." : "Atualizar Canal"}
                  </button>
                </div>
              </div>

              {loadingTechzone ? (
                <div style={{ textAlign: "center", padding: "3.5rem 1rem", color: "#64748b" }}>
                  <RefreshCw size={28} className="animate-spin" style={{ margin: "0 auto 12px auto", color: "#FF5722" }} />
                  Analisando vídeos do canal @techzone3887 e localizando os gadgets na Shopee...
                </div>
              ) : techzoneError ? (
                <div style={{ textAlign: "center", padding: "2.5rem 1rem", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "14px", color: "#991b1b", fontWeight: 700 }}>
                  {techzoneError}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  {techzoneVideos
                    .filter((v) => v.products.length > 0)
                    .map((v) => (
                      <div key={v.videoId} style={{ border: "1px solid #e2e8f0", borderRadius: "18px", padding: "1rem", background: "#fafafa" }}>
                        <div style={{ display: "flex", gap: "14px", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap" }}>
                          <a href={v.url} target="_blank" rel="noopener noreferrer" style={{ position: "relative", flexShrink: 0 }}>
                            <img src={v.thumbnail} alt="" style={{ width: "160px", height: "90px", objectFit: "cover", borderRadius: "10px", display: "block" }} />
                            <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                              <span style={{ background: "rgba(255,0,0,0.9)", borderRadius: "8px", padding: "4px 10px", display: "flex" }}>
                                <Play size={14} fill="#fff" color="#fff" />
                              </span>
                            </span>
                          </a>
                          <div style={{ flex: 1, minWidth: "220px" }}>
                            <a href={v.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 800, fontSize: "0.95rem", color: "#0f172a", textDecoration: "none", lineHeight: 1.35, display: "block" }}>
                              {v.title}
                            </a>
                            <div style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "4px" }}>
                              📺 TechZone (@techzone3887)
                            </div>
                            <div style={{ marginTop: "6px", display: "inline-block", background: "#dcfce7", color: "#15803d", fontSize: "0.72rem", fontWeight: 800, padding: "2px 10px", borderRadius: "999px" }}>
                              ✅ {v.products.length} produtos localizados na Shopee (de {v.mentions} gadgets citados)
                            </div>
                          </div>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1rem" }}>
                          {v.products.map((p, idx) => renderProductCard(p, `tz-${v.videoId}-${p.itemId || idx}-${idx}`))}
                        </div>
                      </div>
                    ))}

                  {techzoneNodes.filter((n) => n.techzoneVideoId === "curated").length > 0 && (
                    <div style={{ border: "1px solid #e2e8f0", borderRadius: "18px", padding: "1rem", background: "#fafafa" }}>
                      <div style={{ fontWeight: 900, fontSize: "0.92rem", color: "#0f172a", marginBottom: "0.85rem" }}>
                        ⚡ Outros Gadgets Estilo TechZone Localizados na Shopee
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "1rem" }}>
                        {techzoneNodes
                          .filter((n) => n.techzoneVideoId === "curated")
                          .map((p, idx) => renderProductCard(p, `tz-curated-${p.itemId || idx}-${idx}`))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : loadingProducts ? (
            <div style={{ textAlign: "center", padding: "4rem", color: "#64748b" }}>
              <RefreshCw size={28} className="animate-spin" style={{ margin: "0 auto 12px auto", color: "#FF5722" }} />
              Buscando produtos mais vendidos na Shopee...
            </div>
          ) : trendingProducts.length === 0 ? (
            <div style={{ textAlign: "center", padding: "3rem", background: "#f8fafc", borderRadius: "14px" }}>
              Nenhum produto encontrado. Tente outro termo de busca.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "1rem" }}>
              {trendingProducts.map((p, idx) => renderProductCard(p, `${p.itemId || p.productId || "prod"}-${idx}`))}
            </div>
          )}

          {/* Sentinel e Indicador para Rolagem Infinita Automática */}
          {activeTab !== "youtube" && activeTab !== "techzone" && !loadingProducts && trendingProducts.length > 0 && (
            <div
              ref={sentinelRef}
              style={{
                textAlign: "center",
                padding: "2rem 1rem",
                marginTop: "1.5rem",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
              }}
            >
              {loadingMore ? (
                <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "#FF5722", fontWeight: 800, fontSize: "0.9rem" }}>
                  <RefreshCw size={20} className="animate-spin" />
                  Carregando mais produtos da Shopee automaticamente...
                </div>
              ) : hasNextPage ? (
                <button
                  onClick={handleLoadMore}
                  style={{
                    background: "#0f172a",
                    color: "#fff",
                    border: "none",
                    padding: "10px 22px",
                    borderRadius: "10px",
                    fontWeight: 700,
                    fontSize: "0.82rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  ⚡ Role para baixo ou clique para carregar mais (Página {currentPage + 1})
                </button>
              ) : (
                <div style={{ color: "#94a3b8", fontSize: "0.82rem", fontWeight: 600 }}>
                  ✓ Todos os produtos disponíveis na Shopee para este nicho foram carregados.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── PASSO 2: VÍDEO DO PRODUTO (VENDEDOR SHOPEE) ── */}
      {currentStep === 2 && selectedProduct && (
        <div style={{ background: "#fff", borderRadius: "20px", border: "1px solid #e2e8f0", padding: "2rem", boxShadow: "0 4px 20px rgba(0,0,0,0.04)" }}>
          {/* Barra do Produto Selecionado com Link Mascarado Oficial */}
          <div style={{ background: "#f8fafc", padding: "14px 18px", borderRadius: "16px", marginBottom: "1.75rem", border: "1px solid #e2e8f0" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                <img src={selectedProduct.imageUrl} alt="" style={{ width: "52px", height: "52px", borderRadius: "12px", objectFit: "cover", flexShrink: 0, border: "1px solid #e2e8f0" }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "3px" }}>
                    <span style={{ fontSize: "0.72rem", color: "#FF5722", fontWeight: 800 }}>PRODUTO SELECIONADO</span>
                    {selectedProduct.isFlashDeal && (
                      <span style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fcd34d", fontSize: "0.68rem", fontWeight: 900, padding: "2px 8px", borderRadius: "999px" }}>
                        ⚡ OFERTA RELÂMPAGO · EXPIRA HOJE
                      </span>
                    )}
                    {selectedProduct.price && (
                      <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "#16a34a", background: "#dcfce7", padding: "1px 7px", borderRadius: "4px" }}>
                        R$ {Number(selectedProduct.price).toFixed(2).replace(".", ",")}
                      </span>
                    )}
                  </div>
                  <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: 700, color: "#0f172a", maxWidth: "580px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {selectedProduct.productName}
                  </h4>
                </div>
              </div>
              <button
                onClick={() => setCurrentStep(1)}
                style={{ background: "#fff", border: "1px solid #cbd5e1", padding: "7px 14px", borderRadius: "8px", fontSize: "0.8rem", fontWeight: 700, color: "#475569", cursor: "pointer" }}
              >
                Trocar Produto
              </button>
            </div>

            {/* Linha do Link Mascarado Oficial (/go/[slug]) */}
            <div style={{ marginTop: "12px", paddingTop: "10px", borderTop: "1px dashed #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#0f172a", display: "flex", alignItems: "center", gap: "4px", whiteSpace: "nowrap" }}>
                  🔗 Link Mascarado:
                </span>
                <code style={{ background: "#fff", border: "1px solid #cbd5e1", padding: "4px 10px", borderRadius: "8px", fontSize: "0.8rem", color: "#FF5722", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "480px" }}>
                  {loadingMaskedLink ? "Gerando link mascarado seguro..." : (maskedLink || "Carregando...")}
                </code>
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  onClick={() => {
                    if (maskedLink) {
                      navigator.clipboard.writeText(maskedLink);
                      setCopiedMaskedLink(true);
                      setTimeout(() => setCopiedMaskedLink(false), 2500);
                    }
                  }}
                  disabled={!maskedLink || loadingMaskedLink}
                  style={{
                    padding: "6px 12px", borderRadius: "8px",
                    background: copiedMaskedLink ? "#dcfce7" : "#0f172a",
                    color: copiedMaskedLink ? "#15803d" : "#fff",
                    border: "none", fontSize: "0.78rem", fontWeight: 800,
                    cursor: "pointer", display: "flex", alignItems: "center", gap: "5px"
                  }}
                >
                  {copiedMaskedLink ? <Check size={13} /> : <Copy size={13} />}
                  {copiedMaskedLink ? "Link Copiado!" : "Copiar Link Mascarado"}
                </button>
                {maskedLink && (
                  <a
                    href={maskedLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: "6px 12px", borderRadius: "8px",
                      background: "#fff", color: "#334155",
                      border: "1px solid #cbd5e1", fontSize: "0.78rem", fontWeight: 700,
                      textDecoration: "none", display: "flex", alignItems: "center", gap: "4px"
                    }}
                  >
                    <ExternalLink size={13} /> Testar Redirecionamento
                  </a>
                )}
              </div>
            </div>
          </div>

          <h2 style={{ fontSize: "1.35rem", fontWeight: 900, margin: "0 0 6px 0", color: "#0f172a" }}>
            Passo 2: Vídeo do Produto (Carregar Vídeo ou Criar Slides)
          </h2>
          <p style={{ margin: "0 0 1.5rem 0", color: "#64748b", fontSize: "0.88rem" }}>
            Envie um vídeo salvo no computador (ou puxe o último dos Downloads) ou gere um vídeo com slides das fotos do anúncio.
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "2rem", alignItems: "start" }}>
            {/* Visualizador de Vídeo */}
            <div style={{ background: "#090a0f", borderRadius: "18px", padding: "1.2rem", textAlign: "center", color: "#fff" }}>
              {sellerVideoUrl ? (
                <div>
                  <div style={{ width: "100%", maxHeight: "380px", borderRadius: "12px", overflow: "hidden", background: "#000", marginBottom: "12px" }}>
                    <video key={sellerVideoUrl} src={sellerVideoUrl} controls autoPlay loop playsInline style={{ width: "100%", maxHeight: "380px", objectFit: "contain" }} />
                  </div>
                  <div style={{ display: "inline-block", background: "#dcfce7", color: "#15803d", padding: "5px 12px", borderRadius: "8px", fontSize: "0.78rem", fontWeight: 800, marginBottom: "12px" }}>
                    ✅ VÍDEO SELECIONADO PARA O VÍDEO DARK (9:16)
                  </div>
                </div>
              ) : (
                <div style={{ padding: "2.5rem 1rem" }}>
                  <img src={selectedProduct.imageUrl} alt="" style={{ width: "120px", height: "120px", borderRadius: "12px", margin: "0 auto 12px auto", objectFit: "cover" }} />
                  <div style={{ fontWeight: 800, fontSize: "0.95rem", marginBottom: "6px" }}>Nenhum vídeo selecionado ainda</div>
                  <div style={{ fontSize: "0.78rem", color: "#94a3b8", maxWidth: "320px", margin: "0 auto 14px auto", lineHeight: 1.45 }}>
                    Envie um vídeo salvo no computador (ou puxe o último dos Downloads) ou crie um vídeo com slides das fotos ao lado.
                  </div>
                  {(desktopShopeeUrl || (/^\d{4,20}$/.test(String(selectedProduct.shopId || "")) && /^\d{5,20}$/.test(String(selectedProduct.itemId || "")))) && (
                    <a
                      href={desktopShopeeUrl || `https://shopee.com.br/product/${selectedProduct.shopId}/${selectedProduct.itemId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        background: "linear-gradient(135deg, #FF5722, #FF7A00)",
                        color: "#fff",
                        fontWeight: 800,
                        fontSize: "0.8rem",
                        textDecoration: "none",
                      }}
                    >
                      <ExternalLink size={14} /> Abrir Anúncio na Shopee (PC)
                    </a>
                  )}
                </div>
              )}

              {/* Lista de vídeos encontrados (Galeria vs Comentários) */}
              {availableVideos.length > 0 && (
                <div style={{ marginTop: "1rem", textAlign: "left", borderTop: "1px solid #1e293b", paddingTop: "1rem" }}>
                  <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "#f8fafc", marginBottom: "8px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span>Vídeos Disponíveis ({availableVideos.length}):</span>
                    <span style={{ fontSize: "0.72rem", color: "#94a3b8", fontWeight: 500 }}>Clique para alternar</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "180px", overflowY: "auto" }}>
                    {availableVideos.map((vid, idx) => {
                      const isSelected = sellerVideoUrl === vid.url;
                      const isReview = vid.type === "review" || vid.type === "comentario";
                      return (
                        <div
                          key={idx}
                          onClick={() => setSellerVideoUrl(vid.url)}
                          style={{
                            padding: "8px 10px",
                            borderRadius: "10px",
                            background: isSelected ? "#FF5722" : "#1e293b",
                            color: "#fff",
                            cursor: "pointer",
                            fontSize: "0.78rem",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            border: isSelected ? "1px solid #FF7A00" : "1px solid #334155",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", overflow: "hidden" }}>
                            <span>{isReview ? "💬" : "🌟"}</span>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: isSelected ? 800 : 500 }}>
                              {vid.title}
                            </span>
                          </div>
                          {isSelected && <span style={{ fontSize: "0.7rem", fontWeight: 800 }}>ATIVO</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Opções de Vídeo: Carregar do PC ou Criar Slides */}
            <div style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
              {/* Opção 1: Upload direto de arquivo de vídeo */}
              <div style={{ background: "#f8fafc", borderRadius: "16px", padding: "1.25rem", border: "1px solid #e2e8f0" }}>
                <h4 style={{ margin: "0 0 6px 0", fontSize: "0.95rem", fontWeight: 900, color: "#0f172a", display: "flex", alignItems: "center", gap: "6px" }}>
                  📁 Carregar Vídeo do Computador (MP4 / WebM / MOV)
                </h4>
                <p style={{ margin: "0 0 10px 0", fontSize: "0.8rem", color: "#64748b" }}>
                  Baixe o vídeo clicando em <strong>Transferir</strong> na Shopee e puxe automaticamente o último dos Downloads, ou escolha qualquer arquivo do PC:
                </p>
                <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleImportLatestDownload}
                    disabled={uploadingVideo}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: "6px",
                      padding: "9px 16px", borderRadius: "10px",
                      background: "linear-gradient(135deg, #16a34a 0%, #15803d 100%)",
                      color: "#fff", border: "none", fontWeight: 800, fontSize: "0.82rem",
                      cursor: uploadingVideo ? "not-allowed" : "pointer",
                      boxShadow: "0 3px 10px rgba(22,163,74,0.28)",
                    }}
                  >
                    {uploadingVideo ? "Importando..." : "📥 Puxar Último dos Downloads"}
                  </button>
                  <label style={{
                    display: "inline-flex", alignItems: "center", gap: "8px",
                    padding: "9px 16px", borderRadius: "10px", background: "#334155",
                    color: "#fff", fontWeight: 700, fontSize: "0.82rem", cursor: uploadingVideo ? "not-allowed" : "pointer"
                  }}>
                    <Video size={15} />
                    {uploadingVideo ? "Enviando arquivo..." : "Escolher Arquivo de Vídeo"}
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/*"
                      onChange={handleFileUpload}
                      disabled={uploadingVideo}
                      style={{ display: "none" }}
                    />
                  </label>
                </div>
              </div>

              {/* Opção 4: Criar vídeo com slides das fotos do anúncio usando invideo */}
              <InvideoSlidesCard
                productName={selectedProduct.productName}
                initialImageUrl={selectedProduct.imageUrl}
                shopeeUrl={
                  desktopShopeeUrl ||
                  (selectedProduct.shopId && selectedProduct.itemId
                    ? `https://shopee.com.br/product/${selectedProduct.shopId}/${selectedProduct.itemId}`
                    : selectedProduct.offerLink || selectedProduct.productLink)
                }
                productId={selectedProduct.productId}
                aspectRatio="9:16"
                onVideoGenerated={(videoUrl, meta) => {
                  setSellerVideoUrl(videoUrl);
                  setAvailableVideos((prev) => [
                    {
                      url: videoUrl,
                      title: `🎞️ Slideshow invideo (${meta?.slideCount || 3} fotos · ${meta?.durationSeconds || 8}s)`,
                      type: "invideo",
                    },
                    ...prev.filter((v) => v.url !== videoUrl),
                  ]);
                }}
              />

              {/* Botões de Navegação */}
              <div style={{ display: "flex", gap: "10px", marginTop: "0.5rem" }}>
                <button
                  onClick={() => setCurrentStep(1)}
                  style={{ padding: "12px 18px", borderRadius: "12px", border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontWeight: 800, fontSize: "0.9rem", cursor: "pointer" }}
                >
                  Voltar
                </button>
                <button
                  onClick={handleGoToStep3}
                  style={{
                    flex: 1, padding: "12px 20px", borderRadius: "12px", border: "none",
                    background: "linear-gradient(135deg, #FF5722 0%, #FF7A00 100%)",
                    color: "#fff", fontWeight: 800, fontSize: "0.95rem", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                    boxShadow: "0 4px 14px rgba(255,87,34,0.35)"
                  }}
                >
                  Avançar para Passo 3: Narrativa IA <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── PASSO 3: NARRATIVA DETALHADA COM GEMINI AI ── */}
      {currentStep === 3 && selectedProduct && (
        <div style={{ background: "#fff", borderRadius: "20px", border: "1px solid #e2e8f0", padding: "2rem", boxShadow: "0 4px 20px rgba(0,0,0,0.04)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "1.5rem" }}>
            <div>
              <h2 style={{ fontSize: "1.35rem", fontWeight: 900, margin: "0 0 4px 0", color: "#0f172a" }}>
                Passo 3: Narrativa Persuasiva com Google Gemini AI
              </h2>
              <p style={{ margin: 0, color: "#64748b", fontSize: "0.88rem" }}>
                O Gemini cria um gancho magnético nos primeiros 3s, destaca benefícios e adiciona uma chamada irresistível para bio e comentários.
              </p>
            </div>

            <button
              onClick={handleGenerateGeminiNarrative}
              disabled={generatingScript}
              style={{
                display: "flex", alignItems: "center", gap: "6px",
                background: "linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)",
                border: "none", color: "#fff", padding: "10px 18px", borderRadius: "10px",
                fontWeight: 800, fontSize: "0.85rem", cursor: generatingScript ? "not-allowed" : "pointer",
                boxShadow: "0 4px 12px rgba(59,130,246,0.3)"
              }}
            >
              <Sparkles size={16} className={generatingScript ? "animate-spin" : ""} />
              {generatingScript ? "Gemini Criando..." : "✨ Gerar Nova Versão"}
            </button>
          </div>

          {generatingScript ? (
            <div style={{ textAlign: "center", padding: "4rem", color: "#64748b" }}>
              <Sparkles size={32} className="animate-spin" style={{ margin: "0 auto 12px auto", color: "#8b5cf6" }} />
              A inteligência artificial está escrevendo a narrativa de alta retenção...
            </div>
          ) : (
            <div>
              {/* 3 Títulos Magnéticos de Alto CTR */}
              {viralTitles && viralTitles.length > 0 && (
                <div style={{ marginBottom: "1.5rem", background: "linear-gradient(135deg, #fef2f2 0%, #fff7ed 100%)", border: "1px solid #fed7aa", borderRadius: "14px", padding: "14px 18px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontSize: "1.1rem" }}>🔥</span>
                      <strong style={{ fontSize: "0.9rem", color: "#9a3412" }}>3 Títulos Magnéticos de Alto CTR (Clique para Copiar):</strong>
                    </div>
                    <span style={{ fontSize: "0.72rem", color: "#c2410c", background: "#ffedd5", padding: "3px 10px", borderRadius: "999px", fontWeight: 800 }}>
                      ⚡ Testados para Viralização no Shorts, TikTok e Reels
                    </span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {viralTitles.map((title, idx) => (
                      <div
                        key={idx}
                        onClick={() => handleCopyTitle(title, idx)}
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px",
                          background: "#fff", border: copiedTitleIndex === idx ? "2px solid #22c55e" : "1px solid #fed7aa",
                          borderRadius: "10px", padding: "10px 14px", cursor: "pointer",
                          transition: "all 0.2s ease", boxShadow: "0 2px 4px rgba(0,0,0,0.02)"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <span style={{ fontSize: "0.75rem", fontWeight: 900, background: copiedTitleIndex === idx ? "#22c55e" : "#ea580c", color: "#fff", width: "22px", height: "22px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            {copiedTitleIndex === idx ? "✓" : idx + 1}
                          </span>
                          <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "#1e293b" }}>{title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyTitle(title, idx);
                          }}
                          style={{
                            background: copiedTitleIndex === idx ? "#dcfce7" : "#fff7ed",
                            color: copiedTitleIndex === idx ? "#15803d" : "#ea580c",
                            border: "none", borderRadius: "6px", padding: "4px 10px", fontSize: "0.75rem",
                            fontWeight: 800, display: "flex", alignItems: "center", gap: "4px", cursor: "pointer"
                          }}
                        >
                          {copiedTitleIndex === idx ? <Check size={12} /> : <Copy size={12} />}
                          {copiedTitleIndex === idx ? "Copiado!" : "Copiar"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.5rem" }}>
                {/* Roteiro da Voz */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <label style={{ fontSize: "0.85rem", fontWeight: 800, color: "#1e293b" }}>
                      🎙️ Roteiro da Voz Narrada (Google Gemini TTS Oficial):
                    </label>
                    {narrationAudioUrl && (
                      <span style={{ fontSize: "0.75rem", background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: "6px", fontWeight: 700 }}>
                        ✅ Áudio Gerado
                      </span>
                    )}
                  </div>
                  <textarea
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    rows={8}
                    style={{
                      width: "100%", padding: "14px", borderRadius: "12px", border: "1px solid #cbd5e1",
                      fontSize: "0.9rem", lineHeight: 1.6, color: "#0f172a", boxSizing: "border-box",
                      fontFamily: "inherit", resize: "vertical"
                    }}
                  />
                  
                  {/* Controles de Voz Humana Brasileira + Regravar Prévia após edição */}
                  <div style={{ marginTop: "10px", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <select
                      value={voiceId}
                      onChange={(e) => setVoiceId(e.target.value)}
                      style={{ flex: "1 1 200px", padding: "8px 10px", borderRadius: "9px", border: "1px solid #cbd5e1", fontSize: "0.82rem", fontWeight: 700, color: "#0f172a", background: "#fff" }}
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>{v.label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleRegenerateAudio}
                      disabled={generatingAudio || !scriptText.trim()}
                      style={{
                        display: "inline-flex", alignItems: "center", gap: "6px",
                        padding: "8px 12px", borderRadius: "9px", border: "none",
                        background: generatingAudio ? "#94a3b8" : "#0f172a",
                        color: "#fff", fontWeight: 800, fontSize: "0.8rem",
                        cursor: generatingAudio ? "not-allowed" : "pointer",
                      }}
                    >
                      <RefreshCw size={13} className={generatingAudio ? "animate-spin" : ""} />
                      {generatingAudio ? "Regravando..." : "🎧 Regravar prévia com texto editado"}
                    </button>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.8rem", fontWeight: 700, color: "#334155", cursor: "pointer" }}>
                      <input type="checkbox" checked={withMusic} onChange={(e) => setWithMusic(e.target.checked)} style={{ accentColor: "#FF5722" }} />
                      🎵 Trilha Lo-Fi
                    </label>
                  </div>

                  {/* Player de Prévia da Narração Gemini 3.8 TTS */}
                  {narrationAudioUrl && (
                    <div style={{ marginTop: "10px", background: "#f1f5f9", padding: "10px 14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                      <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                        <span>🎧 Ouvir Narração Humana Brasileira (Gemini 3.8 TTS):</span>
                      </div>
                      <audio src={narrationAudioUrl} controls style={{ width: "100%", height: "36px" }} />
                    </div>
                  )}

                  <span style={{ fontSize: "0.75rem", color: "#64748b", display: "block", marginTop: "6px" }}>
                    💡 Você pode editar qualquer palavra diretamente para ajustar o tom da narração.
                  </span>
                </div>

                {/* Legenda Pronta */}
                <div>
                  {maskedLink && (
                    <div style={{ marginBottom: "8px", background: "#f8fafc", border: "1px solid #e2e8f0", padding: "6px 12px", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", overflow: "hidden" }}>
                        <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#475569" }}>🔗 Link Mascarado Oficial:</span>
                        <span style={{ fontSize: "0.78rem", color: "#FF5722", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{maskedLink}</span>
                      </div>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(maskedLink);
                          setCopiedMaskedLink(true);
                          setTimeout(() => setCopiedMaskedLink(false), 2000);
                        }}
                        style={{ background: "#fff", border: "1px solid #cbd5e1", borderRadius: "6px", padding: "2px 8px", color: "#0f172a", cursor: "pointer", fontSize: "0.72rem", fontWeight: 800, whiteSpace: "nowrap" }}
                      >
                        {copiedMaskedLink ? "✅ Copiado!" : "📋 Copiar"}
                      </button>
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <label style={{ fontSize: "0.85rem", fontWeight: 800, color: "#1e293b" }}>
                      📱 Legenda Pronta (TikTok, Kwai, Shorts & Reels):
                    </label>
                    <button
                      onClick={handleCopyCaption}
                      style={{
                        background: copiedCaption ? "#dcfce7" : "#f1f5f9",
                        border: "none", color: copiedCaption ? "#16a34a" : "#475569",
                        padding: "4px 10px", borderRadius: "6px", fontSize: "0.75rem",
                        fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "4px"
                      }}
                    >
                      {copiedCaption ? <Check size={12} /> : <Copy size={12} />}
                      {copiedCaption ? "Copiado!" : "Copiar"}
                    </button>
                  </div>
                  <textarea
                    value={captionText}
                    onChange={(e) => setCaptionText(e.target.value)}
                    rows={8}
                    style={{
                      width: "100%", padding: "14px", borderRadius: "12px", border: "1px solid #cbd5e1",
                      fontSize: "0.82rem", lineHeight: 1.5, color: "#334155", boxSizing: "border-box",
                      fontFamily: "inherit", resize: "vertical", background: "#f8fafc"
                    }}
                  />
                </div>
              </div>

              {/* Comentário Fixado de Alta Conversão */}
              {pinnedComment && (
                <div style={{ marginTop: "1.5rem", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "14px", padding: "14px 18px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontSize: "1.1rem" }}>📌</span>
                      <strong style={{ fontSize: "0.88rem", color: "#166534" }}>Comentário Fixado Oficial (Gera 85% das Vendas Imediatas):</strong>
                      <span style={{ fontSize: "0.72rem", background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: "999px", fontWeight: 700 }}>
                        Cole e Fixe no Topo do Vídeo
                      </span>
                    </div>
                    <button
                      onClick={handleCopyPinnedComment}
                      style={{
                        background: copiedPinnedComment ? "#15803d" : "#16a34a",
                        color: "#fff", border: "none", borderRadius: "8px", padding: "6px 14px",
                        fontSize: "0.75rem", fontWeight: 800, display: "flex", alignItems: "center", gap: "5px",
                        cursor: "pointer", boxShadow: "0 2px 6px rgba(22,163,74,0.3)"
                      }}
                    >
                      {copiedPinnedComment ? <Check size={13} /> : <Copy size={13} />}
                      {copiedPinnedComment ? "Copiado!" : "Copiar Comentário Fixado"}
                    </button>
                  </div>
                  <textarea
                    value={pinnedComment}
                    onChange={(e) => setPinnedComment(e.target.value)}
                    rows={4}
                    style={{
                      width: "100%", padding: "12px", borderRadius: "10px", border: "1px solid #86efac",
                      fontSize: "0.85rem", lineHeight: 1.5, color: "#14532d", background: "#ffffff",
                      fontFamily: "inherit", resize: "vertical", boxSizing: "border-box"
                    }}
                  />
                  <div style={{ fontSize: "0.75rem", color: "#15803d", marginTop: "6px" }}>
                    ⚡ <strong>Dica de Ouro de Monetização:</strong> No TikTok, Shorts e Kwai, responda o primeiro comentário ou fixe este no topo com o seu link mascarado!
                  </div>
                </div>
              )}

              {/* Tags SEO para YouTube Studio, TikTok e Kwai (Passo 3) */}
              {effectiveVideoTags.length > 0 && (
                <div style={{ marginTop: "1.25rem", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "14px", padding: "14px 18px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <Tag size={16} color="#ea580c" />
                      <strong style={{ fontSize: "0.88rem", color: "#9a3412" }}>
                        Tags de Busca do Vídeo ({effectiveVideoTags.length} • {tagsAsCommaString.length}/500 caracteres YouTube)
                      </strong>
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={handleCopyTags}
                        style={{
                          background: copiedTags ? "#16a34a" : "#FF5722",
                          color: "#fff", border: "none", borderRadius: "8px", padding: "6px 12px",
                          fontSize: "0.75rem", fontWeight: 800, display: "inline-flex", alignItems: "center", gap: "5px", cursor: "pointer"
                        }}
                      >
                        {copiedTags ? <Check size={13} /> : <Copy size={13} />}
                        {copiedTags ? "Tags Copiadas!" : "Copiar Tags (YouTube Studio)"}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyHashtags}
                        style={{
                          background: copiedHashtags ? "#dcfce7" : "#fff",
                          color: copiedHashtags ? "#166534" : "#9a3412", border: "1px solid #fdba74", borderRadius: "8px", padding: "6px 10px",
                          fontSize: "0.75rem", fontWeight: 800, display: "inline-flex", alignItems: "center", gap: "4px", cursor: "pointer"
                        }}
                      >
                        {copiedHashtags ? <Check size={13} /> : <Copy size={13} />}
                        {copiedHashtags ? "Copiadas!" : "Copiar #Hashtags"}
                      </button>
                    </div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {effectiveVideoTags.map((tag, idx) => (
                      <span
                        key={`${tag}-${idx}`}
                        style={{
                          display: "inline-flex", alignItems: "center", gap: "5px",
                          background: "#fff", color: "#c2410c", border: "1px solid #fdba74",
                          padding: "4px 10px", borderRadius: "999px", fontSize: "0.76rem", fontWeight: 700,
                        }}
                      >
                        {tag}
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          title="Remover tag"
                          style={{ background: "none", border: "none", color: "#ea580c", cursor: "pointer", padding: 0, fontWeight: 900, lineHeight: 1 }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Botões de Navegação */}
          <div style={{ display: "flex", gap: "10px", marginTop: "2rem" }}>
            <button
              onClick={() => setCurrentStep(2)}
              style={{ padding: "12px 18px", borderRadius: "12px", border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontWeight: 800, fontSize: "0.9rem", cursor: "pointer" }}
            >
              Voltar
            </button>
            <button
              onClick={() => setCurrentStep(4)}
              disabled={!scriptText.trim()}
              style={{
                flex: 1, padding: "12px 20px", borderRadius: "12px", border: "none",
                background: "linear-gradient(135deg, #FF5722 0%, #FF7A00 100%)",
                color: "#fff", fontWeight: 800, fontSize: "0.95rem", cursor: !scriptText.trim() ? "not-allowed" : "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                boxShadow: "0 4px 14px rgba(255,87,34,0.35)"
              }}
            >
              Avançar para Passo 4: Renderizar Vídeo Final <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ── PASSO 4: GERADOR DE VÍDEO (YOUTUBE SHORTS, TIKTOK E KWAI) ── */}
      {currentStep === 4 && selectedProduct && (
        <div style={{ background: "#fff", borderRadius: "20px", border: "1px solid #e2e8f0", padding: "2rem", boxShadow: "0 4px 20px rgba(0,0,0,0.04)" }}>
          <h2 style={{ fontSize: "1.35rem", fontWeight: 900, margin: "0 0 6px 0", color: "#0f172a" }}>
            Passo 4: Gerador de Vídeo para YouTube Shorts, TikTok e Kwai
          </h2>
          <p style={{ margin: "0 0 1.5rem 0", color: "#64748b", fontSize: "0.88rem" }}>
            Renderize o vídeo final em resolução vertical 9:16 (1080x1920) pronto para postar nas 3 redes sociais.
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "2rem", alignItems: "start" }}>
            {/* Player do Vídeo Final */}
            <div style={{ background: "#090a0f", borderRadius: "20px", padding: "1.25rem", textAlign: "center", color: "#fff" }}>
              {isRendering ? (
                <div style={{ padding: "5rem 1rem" }}>
                  <RefreshCw size={40} className="animate-spin" style={{ margin: "0 auto 16px auto", color: "#FF5722" }} />
                  <div style={{ fontWeight: 900, fontSize: "1.1rem", marginBottom: "6px" }}>Renderizando Vídeo 9:16...</div>
                  <div style={{ fontSize: "0.82rem", color: "#94a3b8" }}>Sintetizando voz neural e unificando elementos</div>
                </div>
              ) : finalVideoUrl ? (
                <div>
                  <div style={{ width: "240px", height: "426px", borderRadius: "14px", overflow: "hidden", background: "#000", margin: "0 auto 14px auto", boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>
                    <video src={finalVideoUrl} controls autoPlay loop playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  </div>
                  <div style={{ display: "inline-block", background: "#dcfce7", color: "#15803d", padding: "4px 12px", borderRadius: "6px", fontSize: "0.78rem", fontWeight: 800 }}>
                    🎉 VÍDEO PRONTO PARA POSTAR!
                  </div>
                  {finalCloudPublished && (
                    <div style={{ marginTop: "8px", background: "rgba(37,99,235,0.22)", border: "1px solid #60a5fa", color: "#bfdbfe", padding: "5px 10px", borderRadius: "8px", fontSize: "0.74rem", fontWeight: 800 }}>
                      ☁️ Já liberado na Biblioteca do Site Principal para baixar!
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ padding: "4rem 1rem" }}>
                  <Smartphone size={56} style={{ color: "#64748b", margin: "0 auto 16px auto" }} />
                  <div style={{ fontWeight: 800, fontSize: "1rem", marginBottom: "4px" }}>Clique no botão abaixo para renderizar</div>
                  <div style={{ fontSize: "0.8rem", color: "#94a3b8" }}>Formato 9:16 (1080x1920) em 30 FPS</div>
                </div>
              )}
            </div>

            {/* Ações e Downloads */}
            <div>
              <div style={{ background: "#f8fafc", borderRadius: "16px", padding: "1.25rem", border: "1px solid #e2e8f0", marginBottom: "1.5rem" }}>
                <h4 style={{ margin: "0 0 10px 0", fontSize: "0.95rem", fontWeight: 800, color: "#1e293b" }}>
                  📋 Resumo da Produção
                </h4>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "0.85rem", color: "#475569" }}>
                  <div><strong>Produto:</strong> {selectedProduct.productName}</div>
                  <div><strong>Texto no Vídeo:</strong> Confira o preço atualizado no link (discreto, sem valor fixo na tela)</div>
                  <div><strong>Trilha Musical:</strong> 🎵 Música instrumental suave de fundo (com redução automática na voz)</div>
                  {maskedLink && (
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <strong>Link Mascarado:</strong>
                      <code style={{ color: "#FF5722", fontWeight: 700, fontSize: "0.8rem", background: "#fff", padding: "2px 6px", borderRadius: "4px", border: "1px solid #e2e8f0" }}>
                        {maskedLink}
                      </code>
                    </div>
                  )}
                  <div><strong>Vídeo Demonstrativo:</strong> {sellerVideoUrl ? "✅ Vídeo Original do Vendedor Shopee" : "Foto Oficial HD"}</div>
                  <div><strong>Narração:</strong> {narrationAudioUrl ? "✅ Google Gemini Audio API (Pronta)" : "Google Gemini TTS Neural (pt-BR)"}</div>
                </div>
              </div>

              {!finalVideoUrl ? (
                <button
                  onClick={handleRenderFinalVideo}
                  disabled={isRendering}
                  style={{
                    width: "100%", padding: "16px", borderRadius: "14px", border: "none",
                    background: isRendering ? "#64748b" : "linear-gradient(135deg, #FF5722 0%, #FF7A00 100%)",
                    color: "#fff", fontWeight: 900, fontSize: "1.05rem", cursor: isRendering ? "not-allowed" : "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: "10px",
                    boxShadow: "0 6px 20px rgba(255,87,34,0.4)"
                  }}
                >
                  <Film size={20} className={isRendering ? "animate-spin" : ""} />
                  {isRendering ? "Renderizando Vídeo com FFmpeg..." : "🚀 Renderizar Vídeo 9:16 Agora"}
                </button>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {/* Kit de Publicação Imediata */}
                  <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "14px", padding: "14px", marginBottom: "6px" }}>
                    <div style={{ fontSize: "0.85rem", fontWeight: 800, color: "#166534", marginBottom: "8px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span>🚀 Kit de Publicação Imediata</span>
                      <span style={{ fontSize: "0.7rem", background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: "999px", fontWeight: 800 }}>Alta Conversão</span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {pinnedComment && (
                        <button
                          type="button"
                          onClick={handleCopyPinnedComment}
                          style={{
                            padding: "9px 12px", borderRadius: "8px", border: "1px solid #86efac",
                            background: copiedPinnedComment ? "#dcfce7" : "#fff", color: "#15803d",
                            fontWeight: 800, fontSize: "0.8rem", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px"
                          }}
                        >
                          <span>📌 Copiar Comentário Fixado (85% das Vendas)</span>
                          {copiedPinnedComment ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                      )}
                      {viralTitles && viralTitles.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleCopyTitle(viralTitles[0], 0)}
                          style={{
                            padding: "9px 12px", borderRadius: "8px", border: "1px solid #fed7aa",
                            background: copiedTitleIndex === 0 ? "#ffedd5" : "#fff", color: "#ea580c",
                            fontWeight: 800, fontSize: "0.8rem", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px"
                          }}
                        >
                          <span>🔥 Copiar Título Magnético #1</span>
                          {copiedTitleIndex === 0 ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                      )}
                      <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "10px", padding: "9px 11px", display: "flex", flexDirection: "column", gap: "6px" }}>
                        <div style={{ fontSize: "0.74rem", fontWeight: 800, color: "#1e3a8a" }}>
                          📣 Pronto para Promoções do YouTube Studio (Visitas ao Site):
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(effectivePromoCopy.promoAdTitle);
                            setCopiedPromoTitle(true);
                            setTimeout(() => setCopiedPromoTitle(false), 2200);
                          }}
                          style={{
                            padding: "7px 10px", borderRadius: "7px", border: "1px solid #93c5fd",
                            background: copiedPromoTitle ? "#dbeafe" : "#fff", color: "#1d4ed8",
                            fontWeight: 800, fontSize: "0.75rem", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", textAlign: "left"
                          }}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            🎯 Título Curto: {effectivePromoCopy.promoAdTitle}
                          </span>
                          {copiedPromoTitle ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(effectivePromoCopy.promoAdText);
                            setCopiedPromoText(true);
                            setTimeout(() => setCopiedPromoText(false), 2200);
                          }}
                          style={{
                            padding: "7px 10px", borderRadius: "7px", border: "1px solid #93c5fd",
                            background: copiedPromoText ? "#dbeafe" : "#fff", color: "#1e40af",
                            fontWeight: 700, fontSize: "0.73rem", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", textAlign: "left"
                          }}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            💬 Texto Anúncio: {effectivePromoCopy.promoAdText}
                          </span>
                          {copiedPromoText ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCaption}
                        style={{
                          padding: "9px 12px", borderRadius: "8px", border: "1px solid #cbd5e1",
                          background: copiedCaption ? "#dcfce7" : "#fff", color: "#334155",
                          fontWeight: 800, fontSize: "0.8rem", cursor: "pointer",
                          display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px"
                        }}
                      >
                        <span>📱 Copiar Legenda Completa c/ Hashtags</span>
                        {copiedCaption ? <Check size={14} /> : <Copy size={14} />}
                      </button>

                      {/* Tags do Vídeo prontas para YouTube Studio, TikTok e Kwai */}
                      {effectiveVideoTags.length > 0 && (
                        <div style={{ marginTop: "4px", background: "#fff", border: "1px solid #fed7aa", borderRadius: "10px", padding: "10px 12px" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
                            <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#9a3412", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                              <Tag size={13} /> Tags do Vídeo ({effectiveVideoTags.length} • {tagsAsCommaString.length}/500 chars)
                            </span>
                            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                              <button
                                type="button"
                                onClick={handleCopyTags}
                                style={{
                                  padding: "5px 10px", borderRadius: "7px", border: "none",
                                  background: copiedTags ? "#16a34a" : "#FF5722", color: "#fff",
                                  fontWeight: 800, fontSize: "0.74rem", cursor: "pointer",
                                  display: "inline-flex", alignItems: "center", gap: "4px"
                                }}
                              >
                                {copiedTags ? <Check size={12} /> : <Copy size={12} />}
                                {copiedTags ? "Tags Copiadas!" : "Copiar Tags (YouTube)"}
                              </button>
                              <button
                                type="button"
                                onClick={handleCopyHashtags}
                                style={{
                                  padding: "5px 9px", borderRadius: "7px", border: "1px solid #cbd5e1",
                                  background: copiedHashtags ? "#dcfce7" : "#f8fafc", color: copiedHashtags ? "#166534" : "#334155",
                                  fontWeight: 800, fontSize: "0.74rem", cursor: "pointer",
                                  display: "inline-flex", alignItems: "center", gap: "4px"
                                }}
                              >
                                {copiedHashtags ? <Check size={12} /> : <Copy size={12} />}
                                {copiedHashtags ? "Copiadas!" : "# Hashtags"}
                              </button>
                            </div>
                          </div>

                          <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", marginBottom: "8px" }}>
                            {effectiveVideoTags.map((tag, idx) => (
                              <span
                                key={`${tag}-${idx}`}
                                style={{
                                  display: "inline-flex", alignItems: "center", gap: "4px",
                                  background: "#fff7ed", color: "#c2410c", border: "1px solid #fdba74",
                                  padding: "3px 8px", borderRadius: "999px", fontSize: "0.72rem", fontWeight: 700,
                                }}
                              >
                                {tag}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTag(tag)}
                                  title="Remover tag"
                                  style={{ background: "none", border: "none", color: "#ea580c", cursor: "pointer", padding: 0, fontWeight: 900, lineHeight: 1 }}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>

                          <form onSubmit={handleAddCustomTag} style={{ display: "flex", gap: "6px" }}>
                            <input
                              type="text"
                              value={newTagInput}
                              onChange={(e) => setNewTagInput(e.target.value)}
                              placeholder="Adicionar tag extra (ex: presente criativo)..."
                              style={{ flex: 1, padding: "5px 9px", borderRadius: "7px", border: "1px solid #e2e8f0", fontSize: "0.74rem" }}
                            />
                            <button
                              type="submit"
                              style={{ padding: "5px 10px", borderRadius: "7px", border: "none", background: "#0f172a", color: "#fff", fontSize: "0.72rem", fontWeight: 800, cursor: "pointer" }}
                            >
                              + Tag
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  </div>

                  <a
                    href={finalVideoUrl}
                    download="video-shopee-shorts.mp4"
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                      padding: "14px", borderRadius: "12px", background: "#ef4444", color: "#fff",
                      fontWeight: 800, fontSize: "0.92rem", textDecoration: "none", boxShadow: "0 4px 14px rgba(239,68,68,0.3)"
                    }}
                  >
                    <Download size={18} /> Baixar para YouTube Shorts (MP4)
                  </a>

                  <a
                    href={finalVideoUrl}
                    download="video-shopee-tiktok.mp4"
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                      padding: "14px", borderRadius: "12px", background: "#0f172a", color: "#fff",
                      fontWeight: 800, fontSize: "0.92rem", textDecoration: "none"
                    }}
                  >
                    <Download size={18} /> Baixar para TikTok (MP4)
                  </a>

                  <a
                    href={finalVideoUrl}
                    download="video-shopee-kwai.mp4"
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                      padding: "14px", borderRadius: "12px", background: "#f97316", color: "#fff",
                      fontWeight: 800, fontSize: "0.92rem", textDecoration: "none"
                    }}
                  >
                    <Download size={18} /> Baixar para Kwai (MP4)
                  </a>

                  <button
                    onClick={handleResetWorkflow}
                    style={{
                      marginTop: "10px", padding: "12px", borderRadius: "12px", border: "none",
                      background: "#f1f5f9", color: "#475569", fontWeight: 800, fontSize: "0.85rem",
                      cursor: "pointer"
                    }}
                  >
                    🎉 Criar Outro Vídeo para Novo Produto
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── SEÇÃO HISTÓRICO DE VÍDEOS GERADOS ── */}
      {showHistory && (
        <div style={{ marginTop: "2.5rem", background: "#fff", borderRadius: "20px", border: "1px solid #e2e8f0", padding: "1.75rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <h3 style={{ fontSize: "1.2rem", fontWeight: 900, margin: 0, color: "#0f172a" }}>
              📁 Meus Vídeos Gerados ({savedVideos.length})
            </h3>
            <button
              onClick={() => setShowHistory(false)}
              style={{ background: "none", border: "none", color: "#64748b", fontWeight: 700, cursor: "pointer" }}
            >
              Fechar
            </button>
          </div>

          {savedVideos.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2rem", color: "#64748b" }}>
              Nenhum vídeo salvo ainda. Conclua as 4 etapas acima para renderizar o seu primeiro vídeo!
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "1rem" }}>
              {savedVideos.map((item) => (
                <div key={item.id} style={{ background: "#f8fafc", borderRadius: "14px", padding: "12px", border: "1px solid #e2e8f0" }}>
                  <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "10px" }}>
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt="" style={{ width: "48px", height: "48px", borderRadius: "8px", objectFit: "cover" }} />
                    ) : (
                      <div style={{ width: "48px", height: "48px", borderRadius: "8px", background: "#cbd5e1" }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h5 style={{ margin: "0 0 2px 0", fontSize: "0.85rem", fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {item.productName}
                      </h5>
                      <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#FF5722" }}>
                        {item.price ? `R$ ${item.price.toFixed(2).replace(".", ",")}` : ""}
                      </span>
                    </div>
                  </div>

                  {item.videoUrl && (
                    <a
                      href={item.videoUrl}
                      download={`shorts-${item.id}.mp4`}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "center", gap: "6px",
                        padding: "8px", borderRadius: "8px", background: "#0f172a", color: "#fff",
                        fontWeight: 700, fontSize: "0.8rem", textDecoration: "none"
                      }}
                    >
                      <Download size={14} /> Baixar Vídeo MP4
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
