import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  generateProductScriptWithGemini,
  resolveScriptFormat,
  resolveScriptStyle,
} from "../geminiScriptGenerator";

describe("geminiScriptGenerator (6 blocos, 5 formatos, 3 estilos e dados reais)", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalKey) process.env.GEMINI_API_KEY = originalKey;
    vi.restoreAllMocks();
  });

  it("retorna os 6 blocos estruturados e não inventa números quando não informados", async () => {
    const res = await generateProductScriptWithGemini({
      name: "Mini Processador Elétrico USB",
      categoryName: "Cozinha",
      formatType: "shorts_30",
      style: "curiosidade",
    });

    expect(res.provider).toBe("fallback");
    expect(res.formatType).toBe("shorts_30");
    expect(res.style).toBe("curiosidade");
    expect(res.targetDurationSeconds).toBe(30);
    expect(res.blocks.hook.length).toBeGreaterThan(10);
    expect(res.blocks.problem.length).toBeGreaterThan(10);
    expect(res.blocks.demonstration.length).toBeGreaterThan(10);
    expect(res.blocks.benefits.length).toBeGreaterThan(10);
    expect(res.blocks.cta.length).toBeGreaterThan(10);
    expect(res.blocks.closing.length).toBeGreaterThan(10);
    expect(res.script.toLowerCase()).not.toContain("milhares de avaliações");
  });

  it("injeta dados reais verificados quando ratingStar e sales são informados", async () => {
    const res = await generateProductScriptWithGemini({
      name: "Mop Spray Limpador 360",
      categoryName: "Casa",
      formatType: "shorts_45",
      style: "oferta",
      ratingStar: 4.9,
      reviewCount: 320,
      sales: 1400,
      discountRate: 30,
    });

    expect(res.targetDurationSeconds).toBe(45);
    expect(res.blocks.benefits).toContain("4.9");
    expect(res.blocks.benefits).toContain("320 avaliações");
    expect(res.blocks.benefits).toContain("1400 unidades vendidas");
    expect(res.blocks.benefits).toContain("30% de desconto");
  });

  it("suporta todos os 5 formatos e 3 estilos com fallback seguro", () => {
    expect(resolveScriptFormat("shorts_15")).toBe("shorts_15");
    expect(resolveScriptFormat("video_longo")).toBe("video_longo");
    expect(resolveScriptFormat("invalido")).toBe("shorts_30");

    expect(resolveScriptStyle("curiosidade")).toBe("curiosidade");
    expect(resolveScriptStyle("oferta")).toBe("oferta");
    expect(resolveScriptStyle("qualquer")).toBe("demonstracao");
  });

  it("usa gancho imediato sem intro lenta e inclui CTA natural de inscricao em shorts_30 e shorts_15", async () => {
    const res30 = await generateProductScriptWithGemini({
      name: "Seca Tênis Elétrico Portátil Elimina Odores",
      categoryName: "Casa",
      formatType: "shorts_30",
      style: "demonstracao",
    });
    const res15 = await generateProductScriptWithGemini({
      name: "Seca Tênis Elétrico Portátil Elimina Odores",
      categoryName: "Casa",
      formatType: "shorts_15",
      style: "oferta",
    });

    for (const res of [res30, res15]) {
      expect(res.blocks.hook.toLowerCase()).not.toMatch(/^(fala pessoal|oi gente|se você acompanha|hoje eu vou)/);
      expect(res.blocks.closing.toLowerCase()).toContain("inscreve");
      expect(res.caption.toLowerCase()).toContain("inscreve");
    }
  });
});
