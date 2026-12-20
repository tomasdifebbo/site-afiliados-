import { describe, it, expect, afterEach, vi } from "vitest";
import { detectProductFeatureAngle, generateTechZoneScriptWithGemini } from "../geminiTechZoneScript";

const TEN_LED_LAMPS = [
  { name: "Luminária LED com Sensor de Presença para Corredor", price: 19.9, sales: 4200, ratingStar: 4.9 },
  { name: "Barra de LED Magnética para Armário e Closet", price: 24.5, sales: 3100, ratingStar: 4.8 },
  { name: "Luminária Solar Externa para Jardim e Muro", price: 32.0, sales: 2800, ratingStar: 4.7 },
  { name: "Fita LED RGB Gamer Colorida para TV e Setup", price: 29.9, sales: 5100, ratingStar: 4.9 },
  { name: "Luminária de Mesa Articulada para Leitura e Escritório", price: 45.0, sales: 1900, ratingStar: 4.8 },
  { name: "Projetor Luminária Pôr do Sol Sunset Decorativa", price: 27.9, sales: 3600, ratingStar: 4.8 },
  { name: "Luminária LED com Controle Remoto e 3 Cores", price: 38.9, sales: 1400, ratingStar: 4.7 },
  { name: "Cordão Fio de Fada LED 3 Metros para Cabeceira", price: 12.9, sales: 6500, ratingStar: 4.9 },
  { name: "Abajur LED Touch de Toque Compacto", price: 34.0, sales: 950, ratingStar: 4.8 },
  { name: "Lanterna Luminária LED Recarregável USB Portátil", price: 22.0, sales: 2300, ratingStar: 4.8 },
];

describe("geminiTechZoneScript anti-repetition", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("generates 10 unique, varied narrations without spamming link-in-description", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");

    const res = await generateTechZoneScriptWithGemini({
      products: TEN_LED_LAMPS,
      theme: "Luminária LED",
      apiKey: "",
    });

    expect(res.items).toHaveLength(10);

    const narrations = res.items.map((it) => it.narration.trim());
    expect(new Set(narrations).size).toBe(10);

    // Primeiras 3 palavras (abertura) distintas em todos os 10 itens
    const openings = narrations.map((text) =>
      text
        .toLowerCase()
        .replace(/[^a-zà-ú0-9\s]/g, "")
        .split(/\s+/)
        .slice(0, 3)
        .join(" ")
    );
    expect(new Set(openings).size).toBe(10);

    // Não repetir "descrição" em todos os 10 itens (máximo 4 marcos estratégicos)
    const descMentions = narrations.filter((text) => /descrição/i.test(text)).length;
    expect(descMentions).toBeGreaterThanOrEqual(2);
    expect(descMentions).toBeLessThanOrEqual(4);

    // Diferenciais concretos das luminárias presentes nas narrações
    const combined = narrations.join(" ").toLowerCase();
    expect(combined).toMatch(/sensor|movimento/);
    expect(combined).toMatch(/solar/);
    expect(combined).toMatch(/rgb/);
    expect(combined).toMatch(/usb|bateria/);

    // Chamada natural para inscrição presente no mid-roll (item 5 de 10) e no encerramento
    expect(res.items[4].narration.toLowerCase()).toContain("inscreve");
    expect(res.outroNarration.toLowerCase()).toContain("inscreve");
  });

  it("detectProductFeatureAngle differentiates subtypes inside the same niche", () => {
    const sensor = detectProductFeatureAngle("Luminária LED Sensor de Presença", 0);
    const solar = detectProductFeatureAngle("Luminária LED Solar Jardim", 1);
    const rgb = detectProductFeatureAngle("Barra LED RGB Gamer", 2);

    expect(sensor.detail).not.toBe(solar.detail);
    expect(solar.detail).not.toBe(rgb.detail);
    expect(sensor.hook).not.toBe(rgb.hook);
  });
});
