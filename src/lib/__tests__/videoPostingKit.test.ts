import { describe, it, expect } from "vitest";
import {
  sanitizePublicAffiliateUrl,
  formatHashtagsFromTags,
  buildPromoAdCopy,
  buildShortsPostingKit,
  buildLongVideoPostingKit,
  normalizePostingKit,
  buildCloudVideoKey,
} from "../videoPostingKit";

describe("videoPostingKit", () => {
  it("rewrites localhost URLs to the official public site URL so links work on mobile", () => {
    expect(sanitizePublicAffiliateUrl("http://localhost:3000/go/copo-gta")).toBe(
      "https://achadinhos-do-dia-seven.vercel.app/go/copo-gta"
    );
    expect(sanitizePublicAffiliateUrl("https://s.shopee.com.br/abc")).toBe(
      "https://s.shopee.com.br/abc"
    );
    expect(sanitizePublicAffiliateUrl("")).toBe("https://achadinhos-do-dia-seven.vercel.app");
  });

  it("formats clean hashtags from SEO tags without accents or spaces", () => {
    const hashtags = formatHashtagsFromTags([
      "copo térmico gta",
      "achadinhos da shopee",
      "#shopee",
      "copo termico gta", // duplicata sem acento
    ]);
    expect(hashtags).toEqual(["#copotermicogta", "#achadinhosdashopee", "#shopee"]);
  });

  it("builds a complete Shorts 9:16 posting kit with working public link and YouTube tags", () => {
    const kit = buildShortsPostingKit({
      productName: "Copo Térmico 473ml GTA VI",
      categoryName: "Cozinha",
      affiliateLink: "http://localhost:3000/go/copo-gta-vi",
      captionText: "🔥 Copo incrível! Confira em http://localhost:3000/go/copo-gta-vi",
      scriptText: "Olha esse copo térmico...",
    });

    expect(kit.title.length).toBeGreaterThan(10);
    expect(kit.viralTitles).toHaveLength(3);
    expect(kit.maskedLink).toBe("https://achadinhos-do-dia-seven.vercel.app/go/copo-gta-vi");
    expect(kit.pinnedComment).toContain("https://achadinhos-do-dia-seven.vercel.app/go/copo-gta-vi");
    expect(kit.description).not.toContain("localhost:3000");
    expect(kit.tags.length).toBeGreaterThanOrEqual(8);
    expect(kit.tags.join(", ").length).toBeLessThanOrEqual(500);
    expect(kit.hashtags.every((h) => h.startsWith("#"))).toBe(true);
    expect(kit.promoAdTitle).toBeTruthy();
    expect((kit.promoAdTitle || "").length).toBeLessThanOrEqual(45);
    expect(kit.promoAdText).toContain("achadinhos-do-dia-seven.vercel.app");
  });

  it("generates concise YouTube Promoções ad copy without hashtags or emojis", () => {
    const promo = buildPromoAdCopy({
      titleOrProduct: "🔥 Escorredor Suspenso 85cm Cozinha #shopee #achadinhos",
      benefitHint: "Organiza sua pia sem ocupar espaço",
      siteUrl: "https://achadinhosdodia.com.br",
    });
    expect(promo.promoAdTitle).not.toContain("#");
    expect(promo.promoAdTitle.length).toBeLessThanOrEqual(45);
    expect(promo.promoAdText).toContain("achadinhosdodia.com.br");
  });

  it("builds a complete Long 16:9 posting kit with chapters injected into description", () => {
    const kit = buildLongVideoPostingKit({
      title: "20 Achadinhos de Natal na Shopee",
      products: [
        { name: "Cortina 300 LEDs", price: 25.15, link: "https://s.shopee.com.br/a" },
        { name: "Projetor Astronauta", price: 39.9, link: "https://s.shopee.com.br/b" },
      ],
      chapters: [
        { timestamp: "00:00", label: "Introdução" },
        { timestamp: "00:19", label: "#1 Cortina 300 LEDs" },
      ],
    });

    expect(kit.title).toBe("20 Achadinhos de Natal na Shopee");
    expect(kit.viralTitles.length).toBeGreaterThanOrEqual(3);
    expect(kit.description).toContain("⏱️ CAPÍTULOS DO VÍDEO:");
    expect(kit.description).toContain("00:19 #1 Cortina 300 LEDs");
    expect(kit.pinnedComment).toContain("https://achadinhos-do-dia-seven.vercel.app");
    expect(kit.tags.length).toBeGreaterThanOrEqual(8);
  });

  it("merges partial saved kit cleanly with fallback without mutating input", () => {
    const fallback = buildShortsPostingKit({ productName: "Mini Liquidificador Portátil" });
    const raw = {
      title: "Título Customizado",
      tags: ["mini liquidificador", "shopee"],
    };
    const merged = normalizePostingKit(raw, fallback);
    expect(merged.title).toBe("Título Customizado");
    expect(merged.tags).toEqual(["mini liquidificador", "shopee"]);
    expect(merged.pinnedComment).toBe(fallback.pinnedComment);
    expect(merged.hashtags).toEqual(["#miniliquidificador", "#shopee"]);
  });

  it("builds safe deterministic cloud keys and rejects traversal attempts", () => {
    expect(buildCloudVideoKey("root:top-20-natal.mp4")).toBe("root__top-20-natal");
    expect(buildCloudVideoKey("dark:studio-copo-123.mp4")).toBe("dark__studio-copo-123");
    expect(buildCloudVideoKey("root:../evil.mp4")).toBeNull();
    expect(buildCloudVideoKey("invalid:file.mp4")).toBeNull();
  });
});
