import { getDailyTrendingSearches } from "@/lib/trendingSearches";

/**
 * Bloco de SEO no rodapé com as 24 "Buscas em alta hoje na Shopee",
 * atualizado diariamente e renderizado em HTML para indexação orgânica.
 */
export async function FooterTrendingSearches() {
  const data = await getDailyTrendingSearches(24).catch(() => ({
    terms: [],
    updatedDate: "",
    source: "curated",
  }));

  if (!data.terms || data.terms.length === 0) return null;

  return (
    <div
      style={{
        borderTop: "1px solid rgba(148, 163, 184, 0.16)",
        paddingTop: "1.5rem",
        paddingBottom: "1.6rem",
      }}
    >
      <div
        style={{
          fontSize: "0.78rem",
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          color: "#fbbf24",
          marginBottom: "0.75rem",
        }}
      >
        Buscas em alta hoje na Shopee
      </div>
      <ul
        style={{
          listStyle: "none",
          margin: 0,
          padding: 0,
          display: "flex",
          flexWrap: "wrap",
          gap: "6px 10px",
          fontSize: "0.8rem",
          lineHeight: 1.55,
        }}
      >
        {data.terms.map((item, idx) => (
          <li
            key={item.slug || item.term}
            style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}
          >
            <a
              href={`/busca?q=${encodeURIComponent(item.term)}`}
              style={{
                color: "#cbd5e1",
                textDecoration: "none",
                fontWeight: 500,
              }}
            >
              {item.term}
            </a>
            {idx < data.terms.length - 1 && (
              <span aria-hidden="true" style={{ color: "rgba(148, 163, 184, 0.35)" }}>
                |
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
