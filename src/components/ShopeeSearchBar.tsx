"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";

export function ShopeeSearchBar({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const router = useRouter();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    router.push(`/busca?q=${encodeURIComponent(clean)}`);
  };

  return (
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
          placeholder="Buscar ofertas na Shopee e Mercado Livre... (ex: fone, air fryer, smartwatch)"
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
  );
}
