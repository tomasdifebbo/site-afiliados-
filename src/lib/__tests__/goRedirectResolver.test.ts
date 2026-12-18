import { describe, it, expect } from "vitest";
import {
  extractShopeeIdsFromSlugOrParams,
  cleanSlugForProductSearch,
  buildDirectMaskedProductUrl,
} from "../goRedirectResolver";

describe("goRedirectResolver", () => {
  it("extracts itemId from slug suffix -i<digits> and query params", () => {
    expect(
      extractShopeeIdsFromSlugOrParams("copo-termico-473ml-gta-vi-i49368850144", new URLSearchParams())
    ).toEqual({ itemId: "49368850144", shopId: null });

    expect(
      extractShopeeIdsFromSlugOrParams(
        "8l-7l-sensor-inteligente-eletronico-tzoo",
        new URLSearchParams("i=23313510142&s=585124287")
      )
    ).toEqual({ itemId: "23313510142", shopId: "585124287" });

    expect(
      extractShopeeIdsFromSlugOrParams("produto-antigo-sem-id-npoy", new URLSearchParams())
    ).toEqual({ itemId: null, shopId: null });
  });

  it("strips random 4-char suffix and -i<id> from slug when building clean search keyword", () => {
    expect(cleanSlugForProductSearch("8l-7l-sensor-inteligente-eletronico-tzoo")).toBe(
      "8l 7l sensor inteligente eletronico"
    );
    expect(cleanSlugForProductSearch("copo-termico-473ml-gta-vi-i49368850144")).toBe(
      "copo termico 473ml gta vi"
    );
    expect(cleanSlugForProductSearch("kit-com-1-mop-rodo-spray-8owd")).toBe(
      "com 1 mop rodo spray"
    );
  });

  it("builds self-resolving masked product URLs with itemId embedded or attached", () => {
    expect(
      buildDirectMaskedProductUrl({
        siteUrl: "https://achadinhos-do-dia-seven.vercel.app",
        slug: "copo-termico-473ml-gta-vi-i49368850144",
        itemId: "49368850144",
        shopId: "345113675",
      })
    ).toBe("https://achadinhos-do-dia-seven.vercel.app/go/copo-termico-473ml-gta-vi-i49368850144");

    expect(
      buildDirectMaskedProductUrl({
        siteUrl: "https://achadinhos-do-dia-seven.vercel.app",
        slug: "8l-7l-sensor-inteligente-eletronico-tzoo",
        itemId: "23313510142",
        shopId: "585124287",
      })
    ).toBe(
      "https://achadinhos-do-dia-seven.vercel.app/go/8l-7l-sensor-inteligente-eletronico-tzoo?i=23313510142&s=585124287"
    );
  });
});
