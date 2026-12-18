import { describe, it, expect } from "vitest";
import {
  encodeWhatsAppImportPayload,
  decodeWhatsAppImportHash,
  getWhatsAppCouponBookmarkletCode,
} from "../whatsappCouponBookmarklet";

describe("whatsappCouponBookmarklet", () => {
  it("encodes and decodes UTF-8 WhatsApp messages with emojis safely", () => {
    const payload = {
      store: "shopee" as const,
      channelName: "Criadores e Afiliados Shopee Brasil",
      rawText: "Para fechar os cupons com chave de ouro 👇\n🎟️ F1MD012 - R$ 20 OFF\nhttps://shopee.com.br/m/cupom-de-desconto",
    };

    const encoded = encodeWhatsAppImportPayload(payload);
    const decoded = decodeWhatsAppImportHash(`#wa=${encoded}`);
    expect(decoded).toEqual(payload);
  });

  it("returns null for invalid or empty hashes", () => {
    expect(decodeWhatsAppImportHash("")).toBeNull();
    expect(decodeWhatsAppImportHash("#other=123")).toBeNull();
    expect(decodeWhatsAppImportHash("#wa=!!!invalid!!!")).toBeNull();
  });

  it("generates a valid javascript: bookmarklet targeting production and localhost", () => {
    const code = getWhatsAppCouponBookmarkletCode("https://achadinhos-do-dia-seven.vercel.app");
    expect(code.startsWith("javascript:")).toBe(true);
    const decoded = decodeURIComponent(code.slice("javascript:".length));
    expect(decoded).toContain("whatsapp");
    expect(decoded).toContain("https://achadinhos-do-dia-seven.vercel.app/admin/cupons");
    expect(decoded).toContain("http://localhost:3000/admin/cupons");
  });
});
