import { describe, it, expect } from "vitest";
import {
  detectStoreFromText,
  extractCouponsHeuristic,
  stripTrackingParams,
} from "../couponExtractor";

describe("couponExtractor", () => {
  it("detects Shopee vs Mercado Livre from WhatsApp channel text", () => {
    expect(
      detectStoreFromText("Criadores e Afiliados Shopee Brasil\n🎟️ F1MD012\nhttps://shopee.com.br/m/cupom")
    ).toBe("shopee");
    expect(
      detectStoreFromText("Afiliados e Criadores Mercado Livre\nCupom MELI20\nhttps://www.mercadolivre.com.br/ofertas")
    ).toBe("mercadolivre");
  });

  it("extracts multiple coupon codes, discount labels, min spend, and links heuristically", () => {
    const sample = `
Para fechar os cupons com chave de ouro 👇
🎟️ F1MD012 - R$ 20 OFF em compras acima de R$ 99
Válido só hoje até 23:59
👉 https://shopee.com.br/m/cupom-de-desconto

🔥 Outro cupom liberado:
Cupom: NATAL15
15% OFF acima de R$ 79 no app
    `;

    const extracted = extractCouponsHeuristic(sample, "auto");
    expect(extracted.length).toBe(2);
    expect(extracted.map((c) => c.code)).toEqual(["F1MD012", "NATAL15"]);
    expect(extracted[0].store).toBe("shopee");
    expect(extracted[0].discountLabel).toContain("R$ 20 OFF");
    expect(extracted[0].minSpend).toContain("99");
    expect(extracted[0].originalUrl).toBe("https://shopee.com.br/m/cupom-de-desconto");
    expect(extracted[1].discountLabel).toContain("15% OFF");
  });

  it("extracts Mercado Livre coupons with explicit code markers", () => {
    const sample = `
Afiliados e Criadores Mercado Livre 🇧🇷
O 12.12 ainda tem cupom ativo:
🏷️ Código: MELI12OFF
R$ 30 OFF acima de R$ 150
https://www.mercadolivre.com.br/ofertas?matt_word=terceiro&utm_source=wa
    `;

    const extracted = extractCouponsHeuristic(sample, "auto");
    expect(extracted.length).toBe(1);
    expect(extracted[0].code).toBe("MELI12OFF");
    expect(extracted[0].store).toBe("mercadolivre");
    expect(extracted[0].discountLabel).toContain("R$ 30 OFF");
  });

  it("strips third-party affiliate tracking parameters before converting URLs", () => {
    const cleanedShopee = stripTrackingParams(
      "https://shopee.com.br/m/cupom-de-desconto?mmp_pid=an_other&utm_source=outro&aff_sid=999&tab=1"
    );
    expect(cleanedShopee).toBe("https://shopee.com.br/m/cupom-de-desconto?tab=1");

    const cleanedMl = stripTrackingParams(
      "https://www.mercadolivre.com.br/ofertas?matt_word=outro&matt_tool=12345&deal=abc"
    );
    expect(cleanedMl).toBe("https://www.mercadolivre.com.br/ofertas?deal=abc");
  });
});
