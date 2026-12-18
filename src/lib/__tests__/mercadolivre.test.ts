import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  buildMercadoLivreAffiliateUrl,
  isSimilarProduct,
  isStrictSameProduct,
  MIN_EXACT_MATCH_SCORE,
  stripFreebieSuffixes,
} from "@/lib/mercadolivre";
import {
  buildMlCleanSearchUrl,
  clearAiMatchCache,
  resolveMercadoLivreWithAI,
  sanitizeQueryFallback,
} from "@/lib/mercadolivreAI";
import { isAllowedAffiliateUrl } from "@/lib/affiliateUrl";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("isStrictSameProduct — precisão de mesmo produto exato", () => {
  it("rejeita os 5 falsos positivos reais observados no banco", () => {
    // 1. Marca diferente (Jelplast vs Petspen), tipo diferente (Automático vs Lento) e volume diferente (1L vs 500mL)
    expect(
      isStrictSameProduct(
        "Comedouro e Bebedouro Automático para Gatos e Cães Premium 1L Jelplast",
        "Petspen Comedouro Lento - Comedouro Bebedouro Amarelo - 500 mL - 500 g"
      )
    ).toBe(false);

    // 2. Subtipo diferente (Nevada Branca Volumosa vs Slim Tradicional Fina) e galhos diferentes (320 vs 600)
    expect(
      isStrictSameProduct(
        "Árvore de Natal Nevada 1,80m com 320 Galhos Árvore de Natal 180cm Branca Volumosa",
        "Árvore Natal Slim 1,80m 600 Galhos Pinheiro Tradicional Fina Luxo Cheia Luvinco"
      )
    ).toBe(false);

    // 3. Quantidade de galhos divergente (600 vs 320)
    expect(
      isStrictSameProduct(
        "Árvore De Natal 1,80 Metros 600 Galhos Pinheiro Tradicional Bysl Cheia Luxuosa Modelo Premium",
        "Árvore Natal 1,80m Tradicional 320 Galhos Verde Encorpada"
      )
    ).toBe(false);

    // 4. Potência omitida (350W) + modelo específico ausente na Shopee (MESTRI M-140)
    expect(
      isStrictSameProduct(
        "Patinete Elétrico Adulto 350W – Alta Velocidade, Bateria Longa e Suporta Até 150kg",
        "Patinete Scooter Elétrico Dobrável Com Velocidade E Autonomia De 30 Km Bluetooth Cor Preto MESTRI M-140"
      )
    ).toBe(false);

    // 5. Marca Nakasaki ausente e voltagem da bateria 25V omitida
    expect(
      isStrictSameProduct(
        "Parafusadeira Furadeira 1X Bateria 25V Nakasaki Sem Fio Profissional Kit Completo com Maleta",
        "Parafusadeira Furadeira Parafusadeira furadeira bivolt parafusadeira furadeira Bateria - Azul - 127/220V"
      )
    ).toBe(false);

    // 6. Peças de roupa diferentes (Cropped + Short Saia vs Cropped Calça Pantalona ou omitindo short/saia)
    expect(
      isStrictSameProduct(
        "Conjunto Feminino Cropped + Short Saia Cintura Alta Texturizado com Fivela Dourada Elegante Moda Verão",
        "Conjunto Feminino Alfaiataria Cropped Calça Pantalona Casual Azul"
      )
    ).toBe(false);

    expect(
      isStrictSameProduct(
        "Conjunto Feminino Cropped + Short Saia Cintura Alta Texturizado com Fivela Dourada Elegante Moda Verão",
        "DIVINA GATA Conjunto Alfaiataria Cropped - Azul - M"
      )
    ).toBe(false);
  });

  it("stripFreebieSuffixes preserva conjuntos com '+' e remove apenas brindes secundários", () => {
    expect(
      stripFreebieSuffixes(
        "Conjunto Feminino Cropped + Short Saia Cintura Alta Texturizado com Fivela Dourada"
      )
    ).toBe("Conjunto Feminino Cropped + Short Saia Cintura Alta Texturizado com Fivela Dourada");

    expect(
      stripFreebieSuffixes(
        "Celular Moto G86 5G 256GB 8GB RAM NFC + Fone Bluetooth + Smartwatch + Power Bank"
      )
    ).toBe("Celular Moto G86 5G 256GB 8GB RAM NFC");
  });

  it("aceita matches exatos reais mesmo com brindes secundários no título da Shopee", () => {
    expect(
      isStrictSameProduct(
        "Celular Moto G86 5G 256GB 8GB RAM NFC + Fone Bluetooth + Smartwatch + Power Bank",
        "Motorola Moto G86 - Grafite - 256 GB - 8 GB"
      )
    ).toBe(true);

    expect(
      isStrictSameProduct(
        "Espremedor Elétrico Laranja Limão Frutas Recarregável USB",
        "Espremedor Elétrico Laranja Limão Frutas Portátil Recarregável USB"
      )
    ).toBe(true);
  });

  it("rejeita kits contra unidade avulsa e acessórios contra aparelho principal", () => {
    expect(
      isStrictSameProduct(
        "Capa de Almofada Decorativa 45x45 Natal",
        "Kit 4 Capas De Almofadas 45x45 Quadrada Sofá Natal"
      )
    ).toBe(false);

    expect(
      isSimilarProduct(
        "Smartphone Motorola Moto G86 5G 256GB",
        "Capinha Silicone Película Vidro para Moto G86"
      )
    ).toBe(false);

    expect(
      isSimilarProduct(
        "Console Nintendo Switch OLED 64GB",
        "Suporte Capa Case Organizadora para Nintendo Switch"
      )
    ).toBe(false);

    expect(
      isSimilarProduct(
        "Broca Tungstênio Manicure Unha Gel",
        "Motor Lixadeira Elétrica Profissional 30000 RPM Bivolt com Pedal"
      )
    ).toBe(false);
  });
});

describe("resolveMercadoLivreWithAI — somente match exato com preço real", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearAiMatchCache();
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.ML_CLIENT_ID = "test-ml-id";
    process.env.ML_CLIENT_SECRET = "test-ml-secret";
    delete process.env.ML_REFRESH_TOKEN;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("retorna clean_search quando candidato não possui preço real (nunca inventa preço estimado)", async () => {
    let geminiCalls = 0;

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/oauth/token")) {
        return jsonResponse({ access_token: "ml-tok", expires_in: 21600 });
      }
      if (url.includes("/sites/MLB/search")) {
        return jsonResponse({ message: "Forbidden" }, 403);
      }
      if (url.includes("/sites/MLB/domain_discovery/search")) {
        return jsonResponse([]);
      }
      if (url.includes("/products/search")) {
        return jsonResponse({ results: [{ id: "MLB24458394" }] });
      }
      if (url.includes("/products/MLB24458394/items")) {
        return jsonResponse({ results: [] });
      }
      if (url.includes("/products/MLB24458394")) {
        return jsonResponse({
          id: "MLB24458394",
          status: "active",
          quality_type: "COMPLETE",
          name: "Espremedor Elétrico Laranja Limão Frutas Portátil Recarregável USB",
          permalink: "https://www.mercadolivre.com.br/p/MLB24458394",
          buy_box_winner: null,
          pickers: [],
          pictures: [],
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCalls++;
        if (geminiCalls === 1) {
          return jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        cleanSearchQuery: "espremedor eletrico laranja usb",
                        searchTerms: ["espremedor eletrico usb"],
                        essentialKeywords: ["espremedor", "usb"],
                        category: "Cozinha",
                      }),
                    },
                  ],
                },
              },
            ],
          });
        }
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      bestId: "MLB24458394",
                      confidence: 0.92,
                      matchType: "exact",
                      reason: "Mesmo produto",
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await resolveMercadoLivreWithAI(
      "Espremedor Elétrico Laranja Limão Frutas Recarregável USB",
      61.69
    );

    expect(result.type).toBe("clean_search");
    expect(result.matchType).toBe("search");
    expect(result.matchedPrice).toBeUndefined();
    expect(result.priceSource).toBeNull();
  });

  it("retorna clean_search quando Gemini rejeita todos os candidatos (bestId: null), sem cair em candidates[0]", async () => {
    let geminiCalls = 0;

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/oauth/token")) {
        return jsonResponse({ access_token: "ml-tok", expires_in: 21600 });
      }
      if (url.includes("/sites/MLB/search")) {
        return jsonResponse({ message: "Forbidden" }, 403);
      }
      if (url.includes("/sites/MLB/domain_discovery/search")) {
        return jsonResponse([]);
      }
      if (url.includes("/products/search")) {
        return jsonResponse({ results: [{ id: "MLB24458394" }] });
      }
      if (url.includes("/products/MLB24458394")) {
        return jsonResponse({
          id: "MLB24458394",
          status: "active",
          quality_type: "COMPLETE",
          name: "Espremedor Elétrico Laranja Limão Frutas Portátil Recarregável USB",
          permalink: "https://www.mercadolivre.com.br/p/MLB24458394",
          buy_box_winner: { item_id: "MLB999999", price: 58.9 },
          pickers: [],
          pictures: [],
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCalls++;
        if (geminiCalls === 1) {
          return jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        cleanSearchQuery: "espremedor eletrico laranja usb",
                        searchTerms: ["espremedor eletrico usb"],
                        essentialKeywords: ["espremedor", "usb"],
                        category: "Cozinha",
                      }),
                    },
                  ],
                },
              },
            ],
          });
        }
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      bestId: null,
                      confidence: 0.4,
                      matchType: "similar",
                      reason: "Apenas similar, não confirmado como idêntico",
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await resolveMercadoLivreWithAI(
      "Espremedor Elétrico Laranja Limão Frutas Recarregável USB",
      61.69
    );

    expect(result.type).toBe("clean_search");
    expect(result.matchType).toBe("search");
    expect(result.matchedId).toBeUndefined();
    expect(result.url).toContain("https://lista.mercadolivre.com.br/");
  });

  it("retorna match exato com preço real recuperado de /products/{id}/items quando buy_box_winner é null", async () => {
    let geminiCalls = 0;

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/oauth/token")) {
        return jsonResponse({ access_token: "ml-tok", expires_in: 21600 });
      }
      if (url.includes("/sites/MLB/search")) {
        return jsonResponse({ message: "Forbidden" }, 403);
      }
      if (url.includes("/sites/MLB/domain_discovery/search")) {
        return jsonResponse([]);
      }
      if (url.includes("/products/search")) {
        return jsonResponse({ results: [{ id: "MLB51533757" }] });
      }
      if (url.includes("/products/MLB51533757/items")) {
        return jsonResponse({
          results: [
            { item_id: "MLB111", price: 2299.0 },
            { item_id: "MLB222", price: 2149.9 },
          ],
        });
      }
      if (url.includes("/products/MLB51533757")) {
        return jsonResponse({
          id: "MLB51533757",
          status: "active",
          quality_type: "COMPLETE",
          name: "Motorola Moto G86 - Grafite - 256 GB - 8 GB",
          permalink: "https://www.mercadolivre.com.br/p/MLB51533757",
          buy_box_winner: null,
          pickers: [],
          pictures: [],
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCalls++;
        if (geminiCalls === 1) {
          return jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        cleanSearchQuery: "motorola moto g86 256gb",
                        searchTerms: ["motorola moto g86 256gb"],
                        essentialKeywords: ["motorola", "g86", "256gb"],
                        category: "Celulares",
                      }),
                    },
                  ],
                },
              },
            ],
          });
        }
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      bestId: "MLB51533757",
                      confidence: 0.95,
                      matchType: "exact",
                      reason: "Mesmo smartphone Motorola Moto G86 256GB 8GB",
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await resolveMercadoLivreWithAI(
      "Celular Moto G86 5G 256GB 8GB RAM NFC + Fone Bluetooth + Smartwatch",
      2330
    );

    expect(result.type).toBe("direct_product");
    expect(result.matchType).toBe("exact");
    expect(result.priceSource).toBe("api");
    expect(result.matchedPrice).toBe(2149.9);
    expect(result.matchScore).toBeGreaterThanOrEqual(MIN_EXACT_MATCH_SCORE);
    expect(result.url).toBe("https://www.mercadolivre.com.br/p/MLB51533757");
  });

  it("rejeita preço real fora da faixa de sanidade em relação ao shopeePrice", async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/oauth/token")) {
        return jsonResponse({ access_token: "ml-tok", expires_in: 21600 });
      }
      if (url.includes("/sites/MLB/search")) {
        return jsonResponse({ message: "Forbidden" }, 403);
      }
      if (url.includes("/sites/MLB/domain_discovery/search")) {
        return jsonResponse([]);
      }
      if (url.includes("/products/search")) {
        return jsonResponse({ results: [{ id: "MLB55555555" }] });
      }
      if (url.includes("/products/MLB55555555")) {
        return jsonResponse({
          id: "MLB55555555",
          status: "active",
          quality_type: "COMPLETE",
          name: "Garrafa Térmica Inox 500ml Preta",
          permalink: "https://www.mercadolivre.com.br/p/MLB55555555",
          buy_box_winner: { item_id: "MLB999", price: 999.9 },
          pickers: [],
          pictures: [],
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      cleanSearchQuery: "garrafa termica inox 500ml",
                      searchTerms: ["garrafa termica inox 500ml"],
                      essentialKeywords: ["garrafa", "termica"],
                      category: "Casa",
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await resolveMercadoLivreWithAI("Garrafa Térmica Inox 500ml", 40);

    expect(result.type).toBe("clean_search");
    expect(result.matchedPrice).toBeUndefined();
    expect(result.priceSource).toBeNull();
  });

  it("rejeita candidato na auditoria visual quando Gemini Vision retorna visualMatch: false", async () => {
    let geminiCalls = 0;
    let sawInlineImages = false;

    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.includes("/oauth/token")) {
        return jsonResponse({ access_token: "ml-tok", expires_in: 21600 });
      }
      if (url.includes("/sites/MLB/search")) {
        return jsonResponse({ message: "Forbidden" }, 403);
      }
      if (url.includes("/sites/MLB/domain_discovery/search")) {
        return jsonResponse([]);
      }
      if (url.includes("/products/search")) {
        return jsonResponse({ results: [{ id: "MLB90001111" }] });
      }
      if (url.includes("/products/MLB90001111")) {
        return jsonResponse({
          id: "MLB90001111",
          status: "active",
          quality_type: "COMPLETE",
          name: "Espremedor Elétrico Laranja Limão Frutas Portátil Recarregável USB",
          permalink: "https://www.mercadolivre.com.br/p/MLB90001111",
          buy_box_winner: { item_id: "MLB888", price: 59.9 },
          pickers: [],
          pictures: [{ url: "https://http2.mlstatic.com/D_NQ_NP_999.jpg" }],
        });
      }
      if (url.includes("cf.shopee.com.br") || url.includes("http2.mlstatic.com")) {
        return new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCalls++;
        if (geminiCalls === 1) {
          return jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        cleanSearchQuery: "espremedor eletrico laranja usb",
                        searchTerms: ["espremedor eletrico usb"],
                        essentialKeywords: ["espremedor", "usb"],
                        category: "Cozinha",
                      }),
                    },
                  ],
                },
              },
            ],
          });
        }
        const bodyStr = String(init?.body || "");
        if (bodyStr.includes("inlineData")) sawInlineImages = true;
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      bestId: "MLB90001111",
                      confidence: 0.9,
                      matchType: "exact",
                      visualMatch: false,
                      reason: "Design visual diferente nas fotos",
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await resolveMercadoLivreWithAI(
      "Espremedor Elétrico Laranja Limão Frutas Recarregável USB",
      61.69,
      "https://cf.shopee.com.br/file/espremedor.jpg"
    );

    expect(sawInlineImages).toBe(true);
    expect(result.type).toBe("clean_search");
    expect(result.visualVerified).toBe(false);
  });

  it("aprova match exato com visualVerified: true quando Gemini Vision confirma visualMatch: true", async () => {
    let geminiCalls = 0;

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/oauth/token")) {
        return jsonResponse({ access_token: "ml-tok", expires_in: 21600 });
      }
      if (url.includes("/sites/MLB/search")) {
        return jsonResponse({ message: "Forbidden" }, 403);
      }
      if (url.includes("/sites/MLB/domain_discovery/search")) {
        return jsonResponse([]);
      }
      if (url.includes("/products/search")) {
        return jsonResponse({ results: [{ id: "MLB90002222" }] });
      }
      if (url.includes("/products/MLB90002222")) {
        return jsonResponse({
          id: "MLB90002222",
          status: "active",
          quality_type: "COMPLETE",
          name: "Espremedor Elétrico Laranja Limão Frutas Portátil Recarregável USB",
          permalink: "https://www.mercadolivre.com.br/p/MLB90002222",
          buy_box_winner: { item_id: "MLB777", price: 57.5 },
          pickers: [],
          pictures: [{ url: "https://http2.mlstatic.com/D_NQ_NP_777.jpg" }],
        });
      }
      if (url.includes("cf.shopee.com.br") || url.includes("http2.mlstatic.com")) {
        return new Response(new Uint8Array([255, 216, 255, 224]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCalls++;
        if (geminiCalls === 1) {
          return jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        cleanSearchQuery: "espremedor eletrico laranja usb",
                        searchTerms: ["espremedor eletrico usb"],
                        essentialKeywords: ["espremedor", "usb"],
                        category: "Cozinha",
                      }),
                    },
                  ],
                },
              },
            ],
          });
        }
        return jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      bestId: "MLB90002222",
                      confidence: 0.94,
                      matchType: "exact",
                      visualMatch: true,
                      reason: "Mesmo produto confirmado visualmente nas duas fotos",
                    }),
                  },
                ],
              },
            },
          ],
        });
      }

      return jsonResponse({}, 404);
    }) as unknown as typeof fetch;

    const result = await resolveMercadoLivreWithAI(
      "Espremedor Elétrico Laranja Limão Frutas Recarregável USB",
      61.69,
      "https://cf.shopee.com.br/file/espremedor-igual.jpg"
    );

    expect(result.type).toBe("direct_product");
    expect(result.matchType).toBe("exact");
    expect(result.visualVerified).toBe(true);
    expect(result.matchedPrice).toBe(57.5);
  });
});

describe("similar products search URL with affiliate params", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("builds a valid lista.mercadolivre.com.br affiliate search URL for Shopee product names", () => {
    process.env.ML_AFFILIATE_TAG = "achadinhos_tag";
    process.env.ML_AFFILIATE_TOOL = "123456";

    const cleanQuery = sanitizeQueryFallback(
      "Cascata 400 Led's 10 Metros Fixo ou 8 Funções 110v/220v Decoração"
    );
    const searchUrl = buildMlCleanSearchUrl(cleanQuery);
    const affiliateUrl = buildMercadoLivreAffiliateUrl(searchUrl, null);

    expect(isAllowedAffiliateUrl(affiliateUrl)).toBe(true);
    const parsed = new URL(affiliateUrl);
    expect(parsed.origin).toBe("https://lista.mercadolivre.com.br");
    expect(parsed.pathname).toMatch(/^\/cascata-400-led/);
    expect(parsed.searchParams.get("matt_word")).toBe("achadinhos_tag");
    expect(parsed.searchParams.get("matt_tool")).toBe("123456");
  });

  it("returns a valid clean search URL even without affiliate env vars", () => {
    delete process.env.ML_AFFILIATE_TAG;
    delete process.env.ML_AFFILIATE_TOOL;

    const searchUrl = buildMlCleanSearchUrl(
      sanitizeQueryFallback("Árvore de Natal Nevada 1,80m com 320 Galhos")
    );
    const finalUrl = buildMercadoLivreAffiliateUrl(searchUrl, null);

    expect(isAllowedAffiliateUrl(finalUrl)).toBe(true);
    expect(finalUrl).toBe("https://lista.mercadolivre.com.br/arvore-de-natal-nevada-1-80m");
  });
});
