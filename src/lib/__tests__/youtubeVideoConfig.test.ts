import { describe, expect, it } from "vitest";
import { generateHighCtrTitles } from "../youtubeVideoConfig";

describe("generateHighCtrTitles", () => {
  it("nao trunca palavras pela metade em temas longos", () => {
    const titles = generateHighCtrTitles({
      theme: "Tecnologia Inovadora & Gadgets Inteligentes",
      products: Array.from({ length: 10 }, (_, i) => ({ name: `Prod ${i}`, price: 19.9 })),
    });

    for (const title of titles) {
      expect(title).not.toContain("Intelig ");
      expect(title).not.toMatch(/Intelig\b/);
      expect(title).toContain("Tecnologia Inovadora & Gadgets");
    }
  });

  it("evita repeticao de 'Achadinhos Virais' e trata singular quando ha 1 produto", () => {
    const titles = generateHighCtrTitles({
      theme: "Achadinhos Virais",
      products: [{ name: "Produto Teste", price: 29.9 }],
    });

    expect(titles[0]).not.toMatch(/Achadinhos de Achadinhos/i);
    expect(titles[2]).not.toMatch(/Achadinhos Virais de Achadinhos Virais/i);
    expect(titles[0]).toContain("1 Achadinho na Shopee Que Parece Caro");
    expect(titles[2]).toContain("1 Achadinho Viral na Shopee Que Facilita");
  });
});
