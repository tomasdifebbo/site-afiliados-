import { describe, expect, it } from "vitest";
import {
  buildLiveProductSlug,
  buildSearchProductDetailHref,
  extractKeywordFromLiveSlug,
  extractShopeeItemIdFromSlug,
} from "../liveProductSlug";

describe("liveProductSlug", () => {
  it("gera slug limpo com sufixo -i<itemId> para produtos ao vivo da Shopee", () => {
    const slug = buildLiveProductSlug(
      "Máquina de Cortar Cabelo Dragão Profissional",
      "23498765432"
    );
    expect(slug).toBe("maquina-de-cortar-cabelo-dragao-profissional-i23498765432");
    expect(buildLiveProductSlug("!!!", "987654321")).toBe("shopee-987654321");
  });

  it("extrai itemId de slugs ao vivo e retorna null para slugs normais", () => {
    expect(
      extractShopeeItemIdFromSlug("maquina-de-cortar-cabelo-dragao-i23498765432")
    ).toBe("23498765432");
    expect(extractShopeeItemIdFromSlug("shopee-123456789")).toBe("123456789");
    expect(extractShopeeItemIdFromSlug("123456789")).toBe("123456789");
    expect(extractShopeeItemIdFromSlug("maquina-de-cortar-cabelo-dragao")).toBeNull();
    expect(extractShopeeItemIdFromSlug("kit-48-carrinhos-2026")).toBeNull();
  });

  it("monta href de detalhe priorizando slug do banco e preservando termo de busca", () => {
    const dbHref = buildSearchProductDetailHref(
      {
        slug: "maquina-dragao-pro",
        itemId: "23498765432",
        name: "Máquina Dragão Pro",
      },
      "maquina de cortar cabelo dragao"
    );
    expect(dbHref).toBe(
      "/produto/maquina-dragao-pro?q=maquina%20de%20cortar%20cabelo%20dragao"
    );

    const liveHref = buildSearchProductDetailHref(
      {
        itemId: "23498765432",
        name: "Máquina de Cortar Cabelo Dragão",
      },
      "maquina dragao"
    );
    expect(liveHref).toBe(
      "/produto/maquina-de-cortar-cabelo-dragao-i23498765432?q=maquina%20dragao"
    );

    const noQueryHref = buildSearchProductDetailHref({
      itemId: "99887766",
      name: "Barbeador Elétrico",
    });
    expect(noQueryHref).toBe("/produto/barbeador-eletrico-i99887766");
  });

  it("extrai palavras-chave limpas do slug removendo sufixo -i e fragmentos truncados", () => {
    expect(
      extractKeywordFromLiveSlug("maquina-de-cortar-cabelo-dragao-ap-i58203357350")
    ).toBe("maquina de cortar cabelo dragao");
    expect(extractKeywordFromLiveSlug("shopee-58203357350")).toBe("");
  });
});
