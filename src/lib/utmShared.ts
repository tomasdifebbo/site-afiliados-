export const UTM_COOKIE_NAME = "achadinhos_utm";

export type UtmBucket =
  | "yt_promo"
  | "yt_community"
  | "yt_bio"
  | "yt_video"
  | "yt_short"
  | "youtube_organic"
  | "social_other"
  | "direct";

export interface UtmSourceCounters {
  visits: number;
  productClicks: number;
  storeClicks: number;
  lastSeenAt: string;
}

export interface UtmRecentEvent {
  at: string;
  source: UtmBucket;
  type: "visit" | "product_click" | "store_click";
  label?: string;
}

export interface UtmStatsSnapshot {
  version: 1;
  updatedAt: string;
  buckets: Partial<Record<UtmBucket, UtmSourceCounters>>;
  recent: UtmRecentEvent[];
}

export const UTM_LABELS: Record<UtmBucket, { label: string; isPaid: boolean; color: string }> = {
  yt_promo: { label: "YouTube Promoções (Pago)", isPaid: true, color: "#dc2626" },
  yt_community: { label: "YouTube Comunidade (Orgânico)", isPaid: false, color: "#16a34a" },
  yt_bio: { label: "YouTube Perfil / Links Bio", isPaid: false, color: "#2563eb" },
  yt_video: { label: "YouTube Vídeos Longos", isPaid: false, color: "#ea580c" },
  yt_short: { label: "YouTube Shorts", isPaid: false, color: "#9333ea" },
  youtube_organic: { label: "YouTube (Outros / Referer)", isPaid: false, color: "#0284c7" },
  social_other: { label: "Instagram / TikTok / WhatsApp", isPaid: false, color: "#db2777" },
  direct: { label: "Direto / Busca Google", isPaid: false, color: "#64748b" },
};

export function normalizeUtmBucket(raw?: string | null, referer?: string | null): UtmBucket {
  const val = (raw || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (val === "yt_promo" || val === "youtube_promo" || val === "yt_ads" || val === "promo") {
    return "yt_promo";
  }
  if (val === "yt_community" || val === "youtube_community" || val === "yt_post") {
    return "yt_community";
  }
  if (val === "yt_bio" || val === "youtube_bio" || val === "yt_profile") {
    return "yt_bio";
  }
  if (val === "yt_video" || val === "youtube_video") {
    return "yt_video";
  }
  if (val === "yt_short" || val === "yt_shorts" || val === "youtube_short") {
    return "yt_short";
  }
  if (val.includes("youtube") || val.startsWith("yt")) {
    return "youtube_organic";
  }
  if (/(instagram|tiktok|kwai|whatsapp|facebook|pinterest|telegram)/.test(val)) {
    return "social_other";
  }

  const ref = (referer || "").toLowerCase();
  if (ref.includes("youtube.com") || ref.includes("youtu.be")) {
    return "youtube_organic";
  }
  if (/(instagram\.com|tiktok\.com|whatsapp\.com|facebook\.com|t\.me)/.test(ref)) {
    return "social_other";
  }

  return "direct";
}
