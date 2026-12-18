import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateProductScriptWithGemini } from "../geminiScriptGenerator";

describe("flashDealNarrative (apenas Ofertas Relâmpago)", () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (prevGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = prevGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
    vi.restoreAllMocks();
  });

  it("gera narrativa com expiração hoje e preço atualizado no comentário fixado quando isFlashDeal=true", async () => {
    const res = await generateProductScriptWithGemini({
      name: "Mini Triturador Elétrico USB Portátil",
      price: 29.9,
      categoryName: "Ofertas Relâmpago Shopee",
      maskedUrl: "https://achadinhos-do-dia-seven.vercel.app/go/mini-triturador",
      isFlashDeal: true,
    });

    expect(res.script.toLowerCase()).toContain("oferta relâmpago");
    expect(res.script.toLowerCase()).toContain("final do dia");
    expect(res.script.toLowerCase()).toContain("chegou tarde");
    expect(res.script.toLowerCase()).toContain("preço atualizado");
    expect(res.script.toLowerCase()).toContain("comentário fixado");
    expect(res.hookLabel).toContain("RELÂMPAGO");
    expect(res.pinnedComment.toLowerCase()).toContain("preço atualizado");
  });

  it("NÃO aplica narrativa de expiração até o fim do dia em produtos normais (isFlashDeal=false/omitido)", async () => {
    const res = await generateProductScriptWithGemini({
      name: "Mini Triturador Elétrico USB Portátil",
      price: 29.9,
      categoryName: "Cozinha",
      maskedUrl: "https://achadinhos-do-dia-seven.vercel.app/go/mini-triturador",
      isFlashDeal: false,
    });

    expect(res.script.toLowerCase()).not.toContain("final do dia");
    expect(res.script.toLowerCase()).not.toContain("chegou tarde");
    expect(res.script.toLowerCase()).not.toContain("oferta relâmpago");
    expect(res.hookLabel).toBe("VEJA EM AÇÃO AGORA!");
  });

  it("envia a regra exclusiva de Oferta Relâmpago no prompt do Gemini apenas quando isFlashDeal=true", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    script: "Olha essa oferta relâmpago que acaba hoje! Mas se chegou tarde tem preço atualizado no comentário fixado.",
                    caption: "Legenda relâmpago",
                    shortName: "Mini Triturador",
                    hookLabel: "EXPIRA HOJE!",
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await generateProductScriptWithGemini({
      name: "Mini Triturador Elétrico",
      apiKey: "fake-key",
      isFlashDeal: true,
    });

    const flashBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    const flashPrompt: string = flashBody.contents[0].parts[0].text;
    expect(flashPrompt).toContain("REGRA EXCLUSIVA DE OFERTA RELÂMPAGO");
    expect(flashPrompt).toContain("final do dia");
    expect(flashPrompt).toContain("preço atualizado");

    fetchMock.mockClear();

    await generateProductScriptWithGemini({
      name: "Mini Triturador Elétrico",
      apiKey: "fake-key",
      isFlashDeal: false,
    });

    const regularBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    const regularPrompt: string = regularBody.contents[0].parts[0].text;
    expect(regularPrompt).not.toContain("REGRA EXCLUSIVA DE OFERTA RELÂMPAGO");
  });
});
