import { DEFAULT_SITE_URL } from "./youtubeVideoConfig";

export type CommunityPostMode = "poll_products" | "stores_showcase" | "flash_deals";

export interface CommunityProductCandidate {
  id: string;
  name: string;
  slug: string;
  price?: number | null;
  imageUrl: string;
  discountRate?: number | null;
}

export interface CommunityShopCandidate {
  shopId: string;
  shopName: string;
  category: string;
  voucherSummary: string;
  imageUrl: string;
  featuredProductImage?: string | null;
}

export interface GeneratedCommunityPost {
  mode: CommunityPostMode;
  headline: string;
  postText: string;
  pollOptions: string[];
  targetUrl: string;
  images: Array<{ label: string; imageUrl: string }>;
  tip: string;
}

const MAX_YT_POLL_OPTION_LEN = 65;

export function buildTrackedSiteUrl(
  path: string,
  utm: { source: string; medium?: string; campaign?: string },
  siteUrl: string = DEFAULT_SITE_URL
): string {
  const base = siteUrl.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${base}${cleanPath}`);
  url.searchParams.set("utm_source", utm.source);
  if (utm.medium) url.searchParams.set("utm_medium", utm.medium);
  if (utm.campaign) url.searchParams.set("utm_campaign", utm.campaign);
  return url.toString();
}

function truncatePollOption(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_YT_POLL_OPTION_LEN) return clean;
  return `${clean.slice(0, MAX_YT_POLL_OPTION_LEN - 1).trim()}…`;
}

function shortProductName(name: string): string {
  return name
    .replace(/\[[^\]]+\]/g, "")
    .replace(/\([^)]+\)/g, "")
    .split(/[-|]/)[0]
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 42);
}

function formatPriceShort(price?: number | null): string {
  if (!price || price <= 0) return "";
  return `R$ ${price.toFixed(2).replace(".", ",")}`;
}

export function generateCommunityPost(params: {
  mode: CommunityPostMode;
  products?: readonly CommunityProductCandidate[];
  shops?: readonly CommunityShopCandidate[];
  siteUrl?: string;
}): GeneratedCommunityPost {
  const siteUrl = params.siteUrl || DEFAULT_SITE_URL;
  const storesUrl = buildTrackedSiteUrl(
    "/lojas-com-cupom",
    { source: "yt_community", medium: "post", campaign: params.mode },
    siteUrl
  );
  const flashUrl = buildTrackedSiteUrl(
    "/ofertas-relampago",
    { source: "yt_community", medium: "post", campaign: "flash_deals" },
    siteUrl
  );

  if (params.mode === "stores_showcase") {
    const picked = (params.shops || []).slice(0, 4);
    const pollOptions =
      picked.length >= 2
        ? picked.map((s) => truncatePollOption(`🏪 ${s.shopName} (${s.category})`))
        : [
            "🏪 Funko Oficial (Colecionáveis)",
            "🏪 Diadora Brasil Oficial (Moda)",
            "🏪 Mobly (Casa & Móveis)",
            "🏪 Desinchá Oficial (Saúde)",
          ];

    const lines = picked.map((s, idx) => {
      const link = buildTrackedSiteUrl(
        `/loja/${encodeURIComponent(s.shopId)}`,
        { source: "yt_community", medium: "post", campaign: "stores_showcase" },
        siteUrl
      );
      return `${idx + 1}️⃣ ${s.shopName} — ${s.category}\n👉 ${link}`;
    });

    const postText = `🏪 QUAL LOJA OFICIAL DA SHOPEE VOCÊ QUER COM CUPOM HOJE? 👇

Vote na enquete acima e confira os produtos + cupons ativos direto na vitrine de cada loja oficial:

${lines.join("\n\n")}

🔥 Ver TODAS as lojas oficiais com cupom:
👉 ${storesUrl}

💬 Comenta qual marca você quer ver na próxima lista!`;

    return {
      mode: "stores_showcase",
      headline: "Enquete de Lojas Oficiais Shopee com Cupom",
      postText,
      pollOptions,
      targetUrl: storesUrl,
      images: picked
        .map((s) => ({
          label: s.shopName,
          imageUrl: s.featuredProductImage || s.imageUrl,
        }))
        .filter((i) => Boolean(i.imageUrl)),
      tip: "No YouTube Studio, escolha 'Enquete com imagens' e suba as fotos dos produtos destaque ao lado — enquetes com imagem têm até 3x mais alcance!",
    };
  }

  if (params.mode === "flash_deals") {
    const picked = (params.products || []).slice(0, 4);
    const pollOptions = [
      "⚡ Casa & Cozinha (até 60% OFF)",
      "📱 Eletrônicos & Gadgets",
      "👟 Moda & Calçados Oficiais",
      "🎁 Presentes Baratos (até R$ 50)",
    ];

    const itemsText = picked
      .map((p, idx) => {
        const short = shortProductName(p.name);
        const price = formatPriceShort(p.price);
        const off = p.discountRate && p.discountRate > 0 ? ` (-${p.discountRate}% OFF)` : "";
        const link = buildTrackedSiteUrl(
          `/produto/${encodeURIComponent(p.slug)}`,
          { source: "yt_community", medium: "post", campaign: "flash_deals" },
          siteUrl
        );
        return `${idx + 1}️⃣ ${short}${price ? ` · ${price}` : ""}${off}\n👉 ${link}`;
      })
      .join("\n\n");

    const postText = `⚡ OFERTAS RELÂMPAGO SHOPEE LIBERADAS AGORA!

Qual categoria você quer que eu garimpe hoje? Vote na enquete 👇

${itemsText ? `${itemsText}\n\n` : ""}🔥 Ver TODAS as Ofertas Relâmpago de hoje:
👉 ${flashUrl}

🏪 Lojas Oficiais Shopee com Cupom:
👉 ${storesUrl}`;

    return {
      mode: "flash_deals",
      headline: "Post + Enquete de Ofertas Relâmpago do Dia",
      postText,
      pollOptions,
      targetUrl: flashUrl,
      images: picked
        .filter((p) => Boolean(p.imageUrl))
        .map((p) => ({ label: shortProductName(p.name), imageUrl: p.imageUrl })),
      tip: "Poste entre 11h30–13h ou 18h30–20h30 (horários de pico no feed mobile do YouTube).",
    };
  }

  // Padrão: poll_products (Enquete de Produtos Mais Clicados)
  const picked = (params.products || []).slice(0, 4);
  const pollOptions =
    picked.length >= 2
      ? picked.map((p) => {
          const short = shortProductName(p.name);
          const price = formatPriceShort(p.price);
          return truncatePollOption(price ? `${short} (${price})` : short);
        })
      : [
          "Escorredor Suspenso 85cm",
          "Mop Rodo Spray Fit Mágico",
          "Seca Tênis Elétrico Portátil",
          "Jogo de Chave Catraca 46 peças",
        ];

  const linksBlock = picked
    .map((p, idx) => {
      const short = shortProductName(p.name);
      const link = buildTrackedSiteUrl(
        `/go/${encodeURIComponent(p.slug)}`,
        { source: "yt_community", medium: "post", campaign: "poll_products" },
        siteUrl
      );
      return `${idx + 1}️⃣ ${short}\n👉 ${link}`;
    })
    .join("\n\n");

  const postText = `🔥 QUAL DESSES ACHADINHOS DA SHOPEE VOCÊ COMPRARIA HOJE? 👇

Vote na enquete acima! Os mais votados vão ganhar teste completo em vídeo aqui no canal 🎬

${linksBlock ? `🔗 Links oficiais com desconto:\n\n${linksBlock}\n\n` : ""}🏪 Veja também nossas Lojas Oficiais Shopee com Cupom:
👉 ${storesUrl}`;

  return {
    mode: "poll_products",
    headline: "Enquete dos Achadinhos Mais Clicados",
    postText,
    pollOptions,
    targetUrl: storesUrl,
    images: picked
      .filter((p) => Boolean(p.imageUrl))
      .map((p) => ({ label: shortProductName(p.name), imageUrl: p.imageUrl })),
    tip: "Posts da Comunidade têm LINKS 100% CLICÁVEIS (ao contrário dos comentários de Shorts) e o YouTube entrega enquetes até para quem ainda não é inscrito!",
  };
}
