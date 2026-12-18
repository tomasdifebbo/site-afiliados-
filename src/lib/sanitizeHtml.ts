import sanitizeHtml from "sanitize-html";

const ALLOWED_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "br",
  "hr",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "s",
  "blockquote",
  "ul",
  "ol",
  "li",
  "a",
  "img",
  "figure",
  "figcaption",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "pre",
  "code",
  "div",
  "span",
];

const ALLOWED_ATTRIBUTES: sanitizeHtml.IOptions["allowedAttributes"] = {
  a: ["href", "target", "rel", "title", "class"],
  img: ["src", "alt", "title", "width", "height", "class"],
  "*": ["class", "title"],
};

/**
 * Sanitiza HTML de artigos do blog antes de renderizar com dangerouslySetInnerHTML,
 * bloqueando scripts, iframes, handlers inline e esquemas inseguros (javascript:, data:).
 */
export function sanitizeBlogHtml(dirtyHtml: string | null | undefined): string {
  if (!dirtyHtml) return "";

  return sanitizeHtml(dirtyHtml, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: {
      img: ["http", "https"],
      a: ["http", "https", "mailto"],
    },
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => {
        const nextAttribs = { ...attribs };
        if (nextAttribs.target === "_blank") {
          const existingRel = (nextAttribs.rel || "").split(/\s+/).filter(Boolean);
          for (const token of ["noopener", "noreferrer"]) {
            if (!existingRel.includes(token)) existingRel.push(token);
          }
          nextAttribs.rel = existingRel.join(" ");
        }
        return { tagName, attribs: nextAttribs };
      },
    },
  });
}
