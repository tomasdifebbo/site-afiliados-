"use client";

import { useEffect, useState } from "react";
import { Flame, Search } from "lucide-react";
import { useRouter } from "next/navigation";

let clientTrendingTermsCache: string[] | null = null;

interface ShopeeSearchBarProps {
  initialQuery?: string;
  trendingTerms?: string[];
  showTrendingChips?: boolean;
}

export function ShopeeSearchBar({
  initialQuery = "",
  trendingTerms,
  showTrendingChips = true,
}: ShopeeSearchBarProps) {
  const [query, setQuery] = useState(initialQuery);
  const [chips, setChips] = useState<string[]>(
    trendingTerms && trendingTerms.length > 0
      ? trendingTerms.slice(0, 7)
      : clientTrendingTermsCache?.slice(0, 7) || []
  );
  const router = useRouter();

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (trendingTerms && trendingTerms.length > 0) {
      const top = trendingTerms.slice(0, 7);
      clientTrendingTermsCache = top;
      setChips(top);
      return;
    }
    if (!showTrendingChips) return;
    if (clientTrendingTermsCache && clientTrendingTermsCache.length > 0) {
      setChips(clientTrendingTermsCache.slice(0, 7));
      return;
    }

    let active = true;
    fetch("/api/shopee/trending-searches?limit=8")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.success || !Array.isArray(data.terms)) return;
        const list = data.terms
          .map((t: { term?: string }) => t?.term)
          .filter((t: unknown): t is string => typeof t === "string" && t.length > 0)
          .slice(0, 7);
        if (list.length > 0) {
          clientTrendingTermsCache = list;
          setChips(list);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [trendingTerms, showTrendingChips]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    router.push(`/busca?q=${encodeURIComponent(clean)}`);
  };

  const handleChipClick = (term: string) => {
    setQuery(term);
    router.push(`/busca?q=${encodeURIComponent(term)}`);
  };

  return (
    <div style={{ maxWidth: "780px", width: "100%", margin: "0 auto" }}>
      <form
        onSubmit={handleSearch}
        style={{
          position: "relative",
          maxWidth: "720px",
          width: "100%",
          margin: "0 auto",
        }}
      >
        <div className="search-shell">
          <Search size={19} color="#ff5a1f" style={{ marginRight: "10px", flexShrink: 0 }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ofertas na Shopee e Mercado Livre... (ex: parafusadeira, air fryer, fone)"
            style={{
              flex: 1,
              border: "none",
              outline: "none",
              fontSize: "0.94rem",
              color: "#0f172a",
              background: "transparent",
              padding: "8px 0",
              minWidth: 0,
            }}
          />
          <button type="submit" className="search-submit-btn">
            Buscar
          </button>
        </div>
      </form>

      {showTrendingChips && chips.length > 0 && (
        <div
          aria-label="Buscas em alta hoje na Shopee"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            marginTop: "10px",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "0.75rem",
              fontWeight: 800,
              color: "#ee4d2d",
              marginRight: "2px",
            }}
          >
            <Flame size={13} color="#ff5a1f" />
            Em alta hoje:
          </span>
          {chips.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => handleChipClick(term)}
              style={{
                border: "1px solid rgba(255, 90, 31, 0.22)",
                background: "#fff",
                color: "#334155",
                fontSize: "0.75rem",
                fontWeight: 700,
                padding: "4px 11px",
                borderRadius: "999px",
                cursor: "pointer",
                transition: "all 0.15s ease",
                boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
              }}
            >
              {term}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
