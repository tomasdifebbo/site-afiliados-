import { describe, it, expect } from "vitest";
import { sanitizeBlogHtml } from "@/lib/sanitizeHtml";

describe("sanitizeBlogHtml", () => {
  it("strips script tags, iframes, and inline event handlers", () => {
    const dirty =
      '<h2>Título</h2><script>alert("xss")</script><img src="https://example.com/a.jpg" onerror="alert(1)" alt="foto" /><iframe src="https://evil.com"></iframe>';
    const clean = sanitizeBlogHtml(dirty);

    expect(clean).toContain("<h2>Título</h2>");
    expect(clean).toContain('src="https://example.com/a.jpg"');
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("<iframe");
  });

  it("strips javascript: links while keeping safe https links with rel protection", () => {
    const dirty =
      '<p><a href="javascript:alert(1)">Malicioso</a> <a href="https://shopee.com.br/oferta" target="_blank">Oferta</a></p>';
    const clean = sanitizeBlogHtml(dirty);

    expect(clean).not.toContain("javascript:");
    expect(clean).toContain('href="https://shopee.com.br/oferta"');
    expect(clean).toContain("noopener");
    expect(clean).toContain("noreferrer");
  });

  it("handles null and empty strings safely", () => {
    expect(sanitizeBlogHtml(null)).toBe("");
    expect(sanitizeBlogHtml(undefined)).toBe("");
    expect(sanitizeBlogHtml("")).toBe("");
  });
});
