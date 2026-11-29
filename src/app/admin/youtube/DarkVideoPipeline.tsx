"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { getShopeeBookmarkletCode } from "@/lib/shopeeBookmarklet";
import { safeResponseJson } from "@/lib/safeJson";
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
  itemId: string | number;
  shopId: string | number;
  productName: string;
  price: string | number;
  imageUrl: string;
  sales?: number;
  priceDiscountRate?: number;
  discountRate?: number;
  productLink?: string;
  offerLink?: string;
  videoUrl?: string | null;
  slug?: string;
  maskedUrl?: string;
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
  { id: "youtube", label: "▶️ Achadinhos do YouTube", keyword: "" },
  { id: "top_geral", label: "🔥 Top Mais Vendidos Shopee", keyword: "" },
  { id: "tecnologia", label: "📱 Tecnologia & Eletrônicos", keyword: "celular" },
  { id: "fone_smart", label: "🎧 Fone Bluetooth & Smartwatch", keyword: "smartwatch" },
  { id: "casa", label: "🏠 Casa & Organização", keyword: "organizador" },
  { id: "cozinha", label: "🍳 Cozinha & Utensílios", keyword: "cozinha" },
  { id: "beleza", label: "💄 Beleza & Skincare", keyword: "maquiagem" },
  { id: "moda", label: "👟 Moda & Acessórios", keyword: "tenis" },
  { id: "infantil", label: "🧸 Brinquedos & Infantil", keyword: "brinquedo infantil" },
  { id: "ferramentas", label: "🛠️ Ferramentas & Auto", keyword: "furadeira" },
  { id: "fitness", label: "💪 Fitness & Saúde", keyword: "academia" },
];

const YT_CATEGORIES = [
  { id: "todos", label: "🔥 Todos", query: "achadinhos da shopee" },
  { id: "casa", label: "🏠 Casa & Organização", query: "achadinhos da shopee casa organizacao" },
  { id: "cozinha", label: "🍳 Cozinha", query: "achadinhos da shopee cozinha" },
  { id: "tecnologia", label: "📱 Tecnologia & Gadgets", query: "achadinhos da shopee tecnologia gadgets" },
  { id: "beleza", label: "💄 Beleza & Skincare", query: "achadinhos da shopee beleza maquiagem" },
  { id: "moda", label: "👟 Moda & Calçados", query: "achadinhos da shopee moda roupas" },
  { id: "infantil", label: "🧸 Brinquedos & Infantil", query: "achadinhos da shopee brinquedos bebe" },
  { id: "ferramentas", label: "🛠️ Ferramentas & Auto", query: "achadinhos da shopee ferramentas carro" },
  { id: "fitness", label: "💪 Fitness & Academia", query: "achadinhos da shopee fitness academia" },
];

export function DarkVideoPipeline() {
  // Controle do Passo Ativo (1 a 4)
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

  // ── PASSO 1: Busca e Seleção de Mais Vendidos ──
  const [activeTab, setActiveTab] = useState("top_geral");
  const [searchQuery, setSearchQuery] = useState("");
  const [trendingProducts, setTrendingProducts] = useState<ProductItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);

  // ── Achadinhos do YouTube ──
  const [ytVideos, setYtVideos] = useState<YouTubeAchadinhoVideo[]>([]);
  const [loadingYt, setLoadingYt] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytOnlyRecent, setYtOnlyRecent] = useState(true);
  const [ytCategory, setYtCategory] = useState("todos");

  // Sentinel ref para IntersectionObserver (Rolagem Infinita)
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  loadingMoreRef.current = loadingMore;
  const hasNextPageRef = useRef(true);
  hasNextPageRef.current = hasNextPage;
  const currentPageRef = useRef(1);
  currentPageRef.current = currentPage;
  const fetchReqIdRef = useRef(0);

  // ── PASSO 2: Vídeo do Vendedor Shopee ──
  const [extractingVideo, setExtractingVideo] = useState(false);
  const [sellerVideoUrl, setSellerVideoUrl] = useState<string | null>(null);
  const [availableVideos, setAvailableVideos] = useState<Array<{ url: string; title: string; type: string; rating?: number }>>([]);
  const [customVideoUrlInput, setCustomVideoUrlInput] = useState("");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  // Link do Produto Mascarado (/go/[slug])
  const [maskedLink, setMaskedLink] = useState<string>("");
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
  const [narrationAudioUrl, setNarrationAudioUrl] = useState<string | null>(null);
  const [generatingAudio, setGeneratingAudio] = useState(false);

  // ── PASSO 4: Gerador de Vídeo Final ──
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState("");
  const [finalVideoUrl, setFinalVideoUrl] = useState<string | null>(null);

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

  const handleLoadMore = useCallback(() => {
    if (loadingMoreRef.current || !hasNextPageRef.current) return;
    if (activeTab === "youtube") return;
    const currentKeyword = searchQuery.trim() || TRENDING_TABS.find(t => t.id === activeTab)?.keyword || "";
    fetchTrendingProducts(currentKeyword, currentPageRef.current + 1, true, activeTab);
  }, [searchQuery, activeTab]);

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
    fetchTrendingProducts();
    fetchSavedVideos();

    // Se a página foi aberta com parâmetros de vídeo da Shopee (via Bookmarklet)
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlVideo = params.get("videoUrl");
      const pName = params.get("productName");
      const pPrice = params.get("price");
      const pImg = params.get("imageUrl");
      const pLink = params.get("affiliateLink");

      if (urlVideo) {
        setSellerVideoUrl(urlVideo);
        setAvailableVideos([
          { url: urlVideo, title: "Vídeo Puxado da Shopee (Galeria/Comentário)", type: "shopee" }
        ]);
        if (pName) {
          const item: ProductItem = {
            productName: pName,
            price: pPrice || "0",
            imageUrl: pImg || "",
            productLink: pLink || "",
            itemId: "puxado-" + Date.now(),
            shopId: "shopee",
          };
          setSelectedProduct(item);
          ensureMaskedLink(item);
          setCurrentStep(2);
        }
      }
    }
  }, []);

  // Assegura link mascarado oficial no banco (/go/[slug])
  const ensureMaskedLink = async (prod: ProductItem): Promise<string> => {
    setLoadingMaskedLink(true);
    const origin = typeof window !== "undefined" && window.location.origin.includes("localhost")
      ? window.location.origin
      : "https://achadinhosdodia.com.br";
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
    fetchTrendingProducts(tab.keyword, 1, false, tab.id);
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
    setCurrentStep(2);
    ensureMaskedLink(prod);

    // Se já não tiver vídeo, tenta extrair imediatamente
    if (!prod.videoUrl) {
      extractSellerVideoForProduct(prod);
    }
  };

  // ── Extrair Vídeo do Vendedor (Passo 2) ──
  const extractSellerVideoForProduct = async (prod: ProductItem) => {
    setExtractingVideo(true);
    setSellerVideoUrl(null);
    setAvailableVideos([]);
    try {
      const targetUrl = prod.offerLink || prod.productLink || `https://shopee.com.br/product/${prod.shopId}/${prod.itemId}`;
      const res = await fetch("/api/admin/shopee/extract-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });
      const data = await safeResponseJson(res);
      if (data.success && data.videoUrl) {
        setSellerVideoUrl(data.videoUrl);
        if (data.allVideos && data.allVideos.length > 0) {
          setAvailableVideos(data.allVideos);
        } else {
          setAvailableVideos([{ url: data.videoUrl, title: "Vídeo Principal da Shopee", type: "gallery" }]);
        }
      }
    } catch (e: any) {
      console.warn("Vídeo não encontrado na Shopee:", e.message);
    } finally {
      setExtractingVideo(false);
    }
  };

  // Extrair vídeo a partir de URL manual colada
  const handleExtractManualUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customVideoUrlInput.trim()) return;
    setExtractingVideo(true);
    try {
      const res = await fetch("/api/admin/shopee/extract-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: customVideoUrlInput.trim() }),
      });
      const data = await safeResponseJson(res);
      if (data.success && data.videoUrl) {
        setSellerVideoUrl(data.videoUrl);
        if (data.allVideos && data.allVideos.length > 0) {
          setAvailableVideos(data.allVideos);
        } else {
          setAvailableVideos([{ url: data.videoUrl, title: "Vídeo Principal da Shopee", type: "gallery" }]);
        }
      } else {
        alert("Nenhum vídeo do vendedor ou de comentário encontrado para este link.");
      }
    } catch (e: any) {
      alert("Erro ao extrair vídeo: " + e.message);
    } finally {
      setExtractingVideo(false);
    }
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
      const data = await safeResponseJson(res);
      if (data.success && data.videoUrl) {
        setSellerVideoUrl(data.videoUrl);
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
          categoryName: "Achadinhos Shopee",
          maskedUrl: maskedLink,
          withAudio: true,
        }),
      });
      const data = await safeResponseJson(res);
      if (data.success) {
        setScriptText(data.script || "");
        setCaptionText(data.caption || "");
        setPinnedComment(data.pinnedComment || "");
        setViralTitles(Array.isArray(data.viralTitles) ? data.viralTitles : []);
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

  // Gerar ou regravar apenas o áudio para o texto editado
  const handleRegenerateAudio = async () => {
    if (!scriptText.trim()) return;
    setGeneratingAudio(true);
    try {
      const res = await fetch("/api/admin/dark-video/generate-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: selectedProduct?.productName || "Achadinho",
          withAudio: true,
        }),
      });
      const data = await safeResponseJson(res);
      if (data.audioUrl) {
        setNarrationAudioUrl(data.audioUrl);
      }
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
        }),
      });
      const data = await safeResponseJson(res);
      if (data.success && data.videoUrl) {
        setFinalVideoUrl(data.videoUrl);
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

  const handleResetWorkflow = () => {
    setSelectedProduct(null);
    setSellerVideoUrl(null);
    setScriptText("");
    setCaptionText("");
    setPinnedComment("");
    setViralTitles([]);
    setFinalVideoUrl(null);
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

        <div style={{ padding: "12px", borderTop: "1px solid #f1f5f9" }}>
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
            👉 Criar Vídeo Deste Produto
          </button>
        </div>
      </div>
    );
  };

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
                  {ytVideos.map((v) => (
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
                        {v.products.map((p) => renderProductCard(p, `${v.videoId}-${p.itemId}`))}
                      </div>
                    </div>
                  ))}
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
              {trendingProducts.map((p) => renderProductCard(p, String(p.itemId)))}
            </div>
          )}

          {/* Sentinel e Indicador para Rolagem Infinita Automática */}
          {activeTab !== "youtube" && !loadingProducts && trendingProducts.length > 0 && (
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
            Passo 2: Vídeos da Galeria e Comentários do Produto (Shopee)
          </h2>
          <p style={{ margin: "0 0 1.5rem 0", color: "#64748b", fontSize: "0.88rem" }}>
            Vídeos reais da galeria do vendedor ou das avaliações dos clientes aumentam em até 5x a retenção nos Shorts, TikTok e Kwai.
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "2rem", alignItems: "start" }}>
            {/* Visualizador de Vídeo */}
            <div style={{ background: "#090a0f", borderRadius: "18px", padding: "1.2rem", textAlign: "center", color: "#fff" }}>
              {extractingVideo ? (
                <div style={{ padding: "4rem 1rem" }}>
                  <RefreshCw size={36} className="animate-spin" style={{ margin: "0 auto 14px auto", color: "#FF5722" }} />
                  <div style={{ fontWeight: 800, fontSize: "1rem", marginBottom: "4px" }}>Buscando Vídeos na Shopee...</div>
                  <div style={{ fontSize: "0.8rem", color: "#94a3b8" }}>Varrendo galeria oficial e vídeos de avaliações dos clientes</div>
                </div>
              ) : sellerVideoUrl ? (
                <div>
                  <div style={{ width: "100%", maxHeight: "380px", borderRadius: "12px", overflow: "hidden", background: "#000", marginBottom: "12px" }}>
                    <video key={sellerVideoUrl} src={sellerVideoUrl} controls autoPlay loop playsInline style={{ width: "100%", maxHeight: "380px", objectFit: "contain" }} />
                  </div>
                  <div style={{ display: "inline-block", background: "#dcfce7", color: "#15803d", padding: "5px 12px", borderRadius: "8px", fontSize: "0.78rem", fontWeight: 800, marginBottom: "12px" }}>
                    ✅ VÍDEO SELECIONADO PARA O VÍDEO DARK (9:16)
                  </div>
                </div>
              ) : (
                <div style={{ padding: "3rem 1rem" }}>
                  <img src={selectedProduct.imageUrl} alt="" style={{ width: "120px", height: "120px", borderRadius: "12px", margin: "0 auto 12px auto", objectFit: "cover" }} />
                  <div style={{ fontWeight: 800, fontSize: "0.95rem", marginBottom: "4px" }}>Nenhum vídeo selecionado ainda</div>
                  <div style={{ fontSize: "0.78rem", color: "#94a3b8", maxWidth: "280px", margin: "0 auto" }}>
                    Você pode colar o link do vídeo de um comentário, enviar um arquivo do seu computador ou usar o Extrator 1-Clique ao lado!
                  </div>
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

            {/* Opções e Ferramentas de Extração de Vídeo */}
            <div style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
              {/* Opção 1: Extrator 1-Clique na Shopee (Bookmarklet) */}
              <div style={{ background: "linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)", borderRadius: "16px", padding: "1.25rem", border: "1px solid #bfdbfe" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                  <span style={{ fontSize: "1.2rem" }}>⚡</span>
                  <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: 900, color: "#1e3a8a" }}>
                    Extrator 1-Clique Shopee (Galeria + Comentários)
                  </h4>
                </div>
                <p style={{ margin: "0 0 10px 0", fontSize: "0.82rem", color: "#334155", lineHeight: 1.4 }}>
                  Arraste o botão abaixo para a <strong>barra de favoritos</strong> do seu navegador. Quando estiver na Shopee vendo a galeria ou os comentários do produto, clique nele para puxar todos os vídeos na hora!
                </p>
                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                  <a
                    href={getShopeeBookmarkletCode()}
                    onClick={(e) => {
                      // Se for apenas clicado na própria página
                      e.preventDefault();
                      alert("👉 Arraste este botão para a sua Barra de Favoritos do Chrome/Edge (Ctrl+Shift+B para exibir a barra)!");
                    }}
                    draggable
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 16px",
                      background: "linear-gradient(135deg, #FF5722 0%, #FF7A00 100%)",
                      color: "#fff",
                      borderRadius: "10px",
                      fontWeight: 800,
                      fontSize: "0.82rem",
                      textDecoration: "none",
                      boxShadow: "0 3px 10px rgba(255,87,34,0.3)",
                      cursor: "grab",
                    }}
                    title="Arraste para sua barra de favoritos"
                  >
                    🎬 Puxar Vídeos Shopee
                  </a>

                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(getShopeeBookmarkletCode());
                      setCopiedBookmarklet(true);
                      setTimeout(() => setCopiedBookmarklet(false), 2500);
                    }}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "10px",
                      background: "#fff",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      color: "#1e293b",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                    }}
                  >
                    {copiedBookmarklet ? <Check size={14} color="#15803d" /> : <Copy size={14} />}
                    {copiedBookmarklet ? "Código Copiado!" : "Copiar Código Favorito"}
                  </button>
                </div>
              </div>

              {/* Opção 2: Colar Link Direto do Vídeo ou do Produto */}
              <div style={{ background: "#f8fafc", borderRadius: "16px", padding: "1.25rem", border: "1px solid #e2e8f0" }}>
                <h4 style={{ margin: "0 0 6px 0", fontSize: "0.92rem", fontWeight: 800, color: "#1e293b", display: "flex", alignItems: "center", gap: "6px" }}>
                  🔗 Colar Link Direto do Vídeo ou da Shopee
                </h4>
                <p style={{ margin: "0 0 10px 0", fontSize: "0.8rem", color: "#64748b", lineHeight: 1.4 }}>
                  <strong>Dica de ouro:</strong> No site da Shopee, clique com o <em>botão direito</em> em cima de qualquer vídeo (da galeria ou de uma avaliação de comprador) e selecione <strong>&quot;Copiar endereço do vídeo&quot;</strong>, depois cole aqui:
                </p>
                <form onSubmit={handleExtractManualUrl} style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="text"
                    value={customVideoUrlInput}
                    onChange={(e) => setCustomVideoUrlInput(e.target.value)}
                    placeholder="Cole o link do vídeo (.mp4 / vod.susercontent.com) ou link do produto..."
                    style={{ flex: 1, padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "0.82rem" }}
                  />
                  <button
                    type="submit"
                    disabled={extractingVideo}
                    style={{ background: "#0f172a", color: "#fff", border: "none", padding: "10px 16px", borderRadius: "10px", fontWeight: 800, fontSize: "0.82rem", cursor: "pointer", whiteSpace: "nowrap" }}
                  >
                    {extractingVideo ? "Extraindo..." : "Usar Vídeo"}
                  </button>
                </form>
              </div>

              {/* Opção 3: Upload direto de arquivo de vídeo */}
              <div style={{ background: "#f8fafc", borderRadius: "16px", padding: "1.25rem", border: "1px solid #e2e8f0" }}>
                <h4 style={{ margin: "0 0 6px 0", fontSize: "0.92rem", fontWeight: 800, color: "#0f172a", display: "flex", alignItems: "center", gap: "6px" }}>
                  📁 Ou Enviar Vídeo Salvo no Computador (MP4 / WebM / MOV)
                </h4>
                <p style={{ margin: "0 0 10px 0", fontSize: "0.8rem", color: "#64748b" }}>
                  Se você baixou um vídeo de review ou gravou no celular, suba diretamente:
                </p>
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
                  
                  {/* Player de Prévia da Narração Gemini */}
                  {narrationAudioUrl && (
                    <div style={{ marginTop: "10px", background: "#f1f5f9", padding: "10px 14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                      <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                        <span>🎧 Ouvir Narração Sintetizada pela API do Gemini:</span>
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
