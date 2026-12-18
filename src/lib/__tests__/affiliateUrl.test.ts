import { describe, it, expect } from "vitest";
import {
  AFFILIATE_ID,
  isAllowedAffiliateUrl,
  resolveProductAffiliateUrl,
} from "@/lib/affiliateUrl";

describe("affiliateUrl", () => {
  it("allows valid HTTPS affiliate domains and subdomains", () => {
    expect(isAllowedAffiliateUrl("https://shopee.com.br/product/123/456")).toBe(true);
    expect(isAllowedAffiliateUrl("https://s.shopee.com.br/abc123")).toBe(true);
    expect(isAllowedAffiliateUrl("https://www.mercadolivre.com.br/p/MLB1234567")).toBe(true);
    expect(isAllowedAffiliateUrl("https://produto.mercadolivre.com.br/MLB-123")).toBe(true);
    expect(isAllowedAffiliateUrl("https://meli.la/123abc")).toBe(true);
    expect(isAllowedAffiliateUrl("https://www.amazon.com.br/dp/B000123")).toBe(true);
  });

  it("blocks non-HTTPS, javascript:, and untrusted domains (Open Redirect protection)", () => {
    expect(isAllowedAffiliateUrl("http://shopee.com.br/product/1")).toBe(false);
    expect(isAllowedAffiliateUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedAffiliateUrl("https://evil.com/phishing")).toBe(false);
    expect(isAllowedAffiliateUrl("https://shopee.com.br.evil.com/x")).toBe(false);
    expect(isAllowedAffiliateUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isAllowedAffiliateUrl("")).toBe(false);
  });

  it("attaches affiliate tracking params to direct shopee.com.br links", () => {
    const resolved = resolveProductAffiliateUrl(
      "Fone Bluetooth",
      "https://shopee.com.br/Fone-Bluetooth-i.123.456",
      null
    );
    const parsed = new URL(resolved);
    expect(parsed.hostname).toBe("shopee.com.br");
    expect(parsed.searchParams.get("mmp_pid")).toBe(AFFILIATE_ID);
    expect(parsed.searchParams.get("utm_source")).toBe(AFFILIATE_ID);
    expect(parsed.searchParams.get("utm_medium")).toBe("affiliates");
  });

  it("preserves short s.shopee.com.br affiliate links without mutating them", () => {
    const shortLink = "https://s.shopee.com.br/9XyZ12345";
    expect(resolveProductAffiliateUrl("Garrafa Térmica", shortLink, null)).toBe(shortLink);
  });

  it("falls back to Shopee affiliate search for generic category links or untrusted URLs", () => {
    const fromGeneric = resolveProductAffiliateUrl(
      "Air Fryer 4L",
      "https://s.shopee.com.br/1BGX4gLZZ",
      null
    );
    expect(fromGeneric).toContain("https://shopee.com.br/search?keyword=Air%20Fryer%204L");
    expect(fromGeneric).toContain(`mmp_pid=${AFFILIATE_ID}`);

    const fromUntrusted = resolveProductAffiliateUrl(
      "Air Fryer 4L",
      "https://evil.example.com/steal",
      null
    );
    expect(fromUntrusted).toContain("https://shopee.com.br/search?keyword=Air%20Fryer%204L");
  });
});
