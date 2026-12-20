import { describe, expect, it } from "vitest";
import {
  buildCleanYouTubeTitle,
  buildSafeVideoSlug,
  generateHighCtrTitles,
} from "../youtubeVideoConfig";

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

describe("buildCleanYouTubeTitle", () => {
  it("gera titulos completos <= 60 chars para buscas que antes eram cortadas", () => {
    const ferramentas = buildCleanYouTubeTitle({
      count: 10,
      theme: "ferramentas",
      variant: "search",
    });
    const miniEletro = buildCleanYouTubeTitle({
      count: 10,
      theme: "mini eletrodomesticos",
      variant: "search",
    });
    const temaGigante = buildCleanYouTubeTitle({
      count: 10,
      theme: "mini eletrodomesticos inteligentes para cozinha compacta moderna",
      variant: "search",
    });

    for (const title of [ferramentas, miniEletro, temaGigante]) {
      expect(title.length).toBeLessThanOrEqual(60);
      expect(title.toLowerCase()).not.toMatch(/que valem a$/);
      expect(title.toLowerCase()).not.toMatch(/da shopee qu$/);
      expect(title).toMatch(/Shopee/i);
    }
    expect(ferramentas).toContain("Ferramentas");
    expect(miniEletro).toContain("Mini Eletrodomesticos");
  });

  it("suporta variantes flash e most_clicked sempre dentro do limite sem cortes", () => {
    const flash = buildCleanYouTubeTitle({
      count: 10,
      theme: "Casa & Cozinha Prática",
      variant: "flash",
    });
    const clicked = buildCleanYouTubeTitle({
      count: 10,
      variant: "most_clicked",
      periodLabel: "dos Últimos 7 Dias",
    });

    expect(flash.length).toBeLessThanOrEqual(60);
    expect(flash).toMatch(/Ofertas/i);
    expect(clicked.length).toBeLessThanOrEqual(60);
    expect(clicked).toMatch(/Mais Clicados/i);
  });
});

describe("buildSafeVideoSlug", () => {
  it("corta na fronteira de palavras e remove conectivos soltos no fim", () => {
    const slugFerramentas = buildSafeVideoSlug(
      "10 Melhores Achadinhos de Ferramentas da Shopee que Valem a Pena",
      60
    );
    const slugEletro = buildSafeVideoSlug(
      "10 Melhores Achadinhos de Mini Eletrodomesticos da Shopee que Valem a Pena",
      60
    );

    expect(slugFerramentas.length).toBeLessThanOrEqual(60);
    expect(slugFerramentas).not.toMatch(/-a$/);
    expect(slugFerramentas).not.toMatch(/-valem-a$/);

    expect(slugEletro.length).toBeLessThanOrEqual(60);
    expect(slugEletro).not.toMatch(/-qu$/);
    expect(slugEletro).not.toMatch(/-(de|da|do|que|a|o)$/);
  });
});
