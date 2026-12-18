"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  Copy,
  RefreshCw,
  Trash2,
  PlayCircle,
} from "lucide-react";
import {
  UTM_LABELS,
  type UtmBucket,
  type UtmStatsSnapshot,
} from "@/lib/utmShared";
import { DEFAULT_SITE_URL } from "@/lib/youtubeVideoConfig";
import { safeResponseJson } from "@/lib/safeJson";

const READY_LINKS = [
  {
    key: "bio_home",
    place: "Perfil do Canal (Link #1)",
    title: "🔥 Todos os Achadinhos dos Vídeos",
    url: `${DEFAULT_SITE_URL}/?utm_source=yt_bio&utm_medium=profile`,
  },
  {
    key: "bio_lojas",
    place: "Perfil do Canal (Link #2)",
    title: "🏪 Lojas Oficiais Shopee com Cupom",
    url: `${DEFAULT_SITE_URL}/lojas-com-cupom?utm_source=yt_bio&utm_medium=profile`,
  },
  {
    key: "bio_flash",
    place: "Perfil do Canal (Link #3)",
    title: "⚡ Ofertas Relâmpago de Hoje",
    url: `${DEFAULT_SITE_URL}/ofertas-relampago?utm_source=yt_bio&utm_medium=profile`,
  },
  {
    key: "promo_lojas",
    place: "YouTube Promoções (Pago · Alta Comissão)",
    title: "Destino recomendado p/ Visitas ao site",
    url: `${DEFAULT_SITE_URL}/lojas-com-cupom?utm_source=yt_promo&utm_medium=paid`,
  },
  {
    key: "promo_home",
    place: "YouTube Promoções (Pago · Home)",
    title: "Destino Home c/ rastreio de anúncio",
    url: `${DEFAULT_SITE_URL}/?utm_source=yt_promo&utm_medium=paid`,
  },
];

const ORDERED_BUCKETS: UtmBucket[] = [
  "yt_promo",
  "yt_community",
  "yt_bio",
  "yt_video",
  "yt_short",
  "youtube_organic",
  "social_other",
  "direct",
];

export function YouTubeTrafficCard() {
  const [stats, setStats] = useState<UtmStatsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/utm-stats", { cache: "no-store" });
      const data = await safeResponseJson(res);
      if (res.ok && data?.success && data.stats) {
        setStats(data.stats);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReset = async () => {
    if (!confirm("Zerar o contador de origens UTM?")) return;
    const res = await fetch("/api/admin/utm-stats", { method: "DELETE" });
    const data = await safeResponseJson(res);
    if (res.ok && data?.success) {
      setStats(data.stats);
    }
  };

  const copy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const rows = ORDERED_BUCKETS.map((bucket) => {
    const c = stats?.buckets?.[bucket] || {
      visits: 0,
      productClicks: 0,
      storeClicks: 0,
      lastSeenAt: "",
    };
    const totalClicks = c.productClicks + c.storeClicks;
    return {
      bucket,
      meta: UTM_LABELS[bucket],
      visits: c.visits,
      productClicks: c.productClicks,
      storeClicks: c.storeClicks,
      totalClicks,
    };
  });

  const paidStats = rows.find((r) => r.bucket === "yt_promo");
  const organicYtTotal = rows
    .filter((r) =>
      ["yt_community", "yt_bio", "yt_video", "yt_short", "youtube_organic"].includes(r.bucket)
    )
    .reduce(
      (acc, r) => ({
        visits: acc.visits + r.visits,
        clicks: acc.clicks + r.totalClicks,
      }),
      { visits: 0, clicks: 0 }
    );

  return (
    <section
      style={{
        background: "#ffffff",
        borderRadius: "24px",
        padding: "1.5rem",
        marginBottom: "2.25rem",
        border: "1px solid rgba(15, 23, 42, 0.08)",
        boxShadow: "0 8px 28px -12px rgba(15, 23, 42, 0.08)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "1.1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "12px",
              background: "#fee2e2",
              color: "#dc2626",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <PlayCircle size={20} />
          </span>
          <div>
            <h2 style={{ fontFamily: "var(--font-outfit)", fontSize: "1.2rem", fontWeight: 900, color: "#0f172a", margin: 0 }}>
              Rastreio YouTube: Promoções (Pago) vs Orgânico
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "#64748b" }}>
              Acompanhe visitas e cliques na Shopee por origem (`utm_source`) e copie os links prontos para colar no YouTube Studio.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "7px 12px",
              borderRadius: "9px",
              border: "1px solid #e2e8f0",
              background: "#f8fafc",
              fontSize: "0.78rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={13} /> Atualizar
          </button>
          <button
            type="button"
            onClick={handleReset}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "7px 10px",
              borderRadius: "9px",
              border: "1px solid #fecaca",
              background: "#fef2f2",
              color: "#b91c1c",
              fontSize: "0.76rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Trash2 size={13} /> Zerar
          </button>
        </div>
      </div>

      {/* Resumo Pago vs Orgânico */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "12px",
          marginBottom: "1.2rem",
        }}
      >
        <div style={{ padding: "1rem", borderRadius: "14px", background: "#fef2f2", border: "1px solid #fecaca" }}>
          <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#991b1b" }}>
            💰 YouTube Promoções (Pago · yt_promo)
          </div>
          <div style={{ fontFamily: "var(--font-outfit)", fontSize: "1.45rem", fontWeight: 900, color: "#dc2626", marginTop: "4px" }}>
            {paidStats?.visits || 0} visitas · {paidStats?.totalClicks || 0} cliques Shopee
          </div>
        </div>

        <div style={{ padding: "1rem", borderRadius: "14px", background: "#ecfdf5", border: "1px solid #a7f3d0" }}>
          <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#065f46" }}>
            🌱 YouTube Orgânico (Comunidade + Bio + Vídeos)
          </div>
          <div style={{ fontFamily: "var(--font-outfit)", fontSize: "1.45rem", fontWeight: 900, color: "#16a34a", marginTop: "4px" }}>
            {organicYtTotal.visits} visitas · {organicYtTotal.clicks} cliques Shopee
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.25rem" }}>
        {/* Tabela por origem */}
        <div style={{ background: "#f8fafc", borderRadius: "16px", padding: "1rem", border: "1px solid #e2e8f0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 800, fontSize: "0.86rem", color: "#0f172a", marginBottom: "0.75rem" }}>
            <BarChart3 size={15} color="#ff5a1f" /> Detalhamento por Origem
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
            {rows.map((r) => (
              <div
                key={r.bucket}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  padding: "8px 10px",
                  borderRadius: "10px",
                  background: "#fff",
                  border: "1px solid #e2e8f0",
                  fontSize: "0.78rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "7px", minWidth: 0 }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: r.meta.color, flexShrink: 0 }} />
                  <span style={{ fontWeight: 700, color: "#1e293b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.meta.label}
                  </span>
                </div>
                <div style={{ display: "flex", gap: "10px", flexShrink: 0, fontWeight: 700, color: "#475569" }}>
                  <span>{r.visits} vis.</span>
                  <span style={{ color: "#ee4d2d" }}>{r.productClicks} prod.</span>
                  <span style={{ color: "#047857" }}>{r.storeClicks} lojas</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Links prontos para colar no YouTube Studio */}
        <div style={{ background: "#f8fafc", borderRadius: "16px", padding: "1rem", border: "1px solid #e2e8f0" }}>
          <div style={{ fontWeight: 800, fontSize: "0.86rem", color: "#0f172a", marginBottom: "0.75rem" }}>
            🔗 Links Rastreados Prontos p/ Colar no YouTube Studio
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {READY_LINKS.map((item) => (
              <div
                key={item.key}
                style={{
                  background: "#fff",
                  borderRadius: "10px",
                  padding: "8px 10px",
                  border: "1px solid #e2e8f0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#ff5a1f", textTransform: "uppercase" }}>
                    {item.place}
                  </div>
                  <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#0f172a" }}>{item.title}</div>
                  <div style={{ fontSize: "0.7rem", color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.url}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copy(item.key, item.url)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    padding: "6px 10px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    background: copiedKey === item.key ? "#16a34a" : "#0f172a",
                    color: "#fff",
                    fontSize: "0.72rem",
                    fontWeight: 800,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  {copiedKey === item.key ? <Check size={12} /> : <Copy size={12} />}
                  {copiedKey === item.key ? "Copiado" : "Copiar"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
