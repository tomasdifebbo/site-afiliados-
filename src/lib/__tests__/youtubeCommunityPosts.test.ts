import { describe, it, expect } from "vitest";
import { buildTrackedSiteUrl, generateCommunityPost } from "../youtubeCommunityPosts";

describe("youtubeCommunityPosts", () => {
  it("builds clean tracked site URLs with UTM parameters", () => {
    const url = buildTrackedSiteUrl(
      "/lojas-com-cupom",
      { source: "yt_promo", medium: "video", campaign: "top10" },
      "https://achadinhos-do-dia-seven.vercel.app"
    );
    expect(url).toBe(
      "https://achadinhos-do-dia-seven.vercel.app/lojas-com-cupom?utm_source=yt_promo&utm_medium=video&utm_campaign=top10"
    );
  });

  it("generates product poll with <= 65-char options and clickable tracked links", () => {
    const post = generateCommunityPost({
      mode: "poll_products",
      products: [
        {
          id: "1",
          name: "Escorredor de Louça Suspenso 85cm Inox Preto Premium Para Pia Cozinha Moderna",
          slug: "escorredor-85cm",
          price: 129.9,
          imageUrl: "https://example.com/1.jpg",
          discountRate: 40,
        },
        {
          id: "2",
          name: "Seca Tênis Elétrico Portátil",
          slug: "seca-tenis",
          price: 49.9,
          imageUrl: "https://example.com/2.jpg",
          discountRate: 30,
        },
      ],
    });

    expect(post.pollOptions).toHaveLength(2);
    for (const opt of post.pollOptions) {
      expect(opt.length).toBeLessThanOrEqual(65);
    }
    expect(post.postText).toContain("utm_source=yt_community");
    expect(post.postText).toContain("/lojas-com-cupom");
    expect(post.images).toHaveLength(2);
  });

  it("generates stores showcase post linking directly to /loja/[shopId] and /lojas-com-cupom", () => {
    const post = generateCommunityPost({
      mode: "stores_showcase",
      shops: [
        {
          shopId: "1289869635",
          shopName: "Funko Oficial",
          category: "Lojas Oficiais",
          voucherSummary: "Cupons de Loja + Seguidor",
          imageUrl: "https://example.com/logo.jpg",
          featuredProductImage: "https://example.com/funko.jpg",
        },
        {
          shopId: "1226120317",
          shopName: "Mobly",
          category: "Casa & Cozinha",
          voucherSummary: "Cupons de Loja + Seguidor",
          imageUrl: "https://example.com/mobly.jpg",
          featuredProductImage: "https://example.com/sofa.jpg",
        },
      ],
    });

    expect(post.postText).toContain("/loja/1289869635");
    expect(post.postText).toContain("/loja/1226120317");
    expect(post.images[0].imageUrl).toBe("https://example.com/funko.jpg");
  });
});
