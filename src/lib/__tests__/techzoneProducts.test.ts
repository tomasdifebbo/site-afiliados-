import { describe, expect, it } from "vitest";
import {
  mapTechZoneItemToShopeeQuery,
  parseTechZoneTimestampProducts,
} from "../techzoneProducts";
import {
  getExpandedSearchQueriesForTerm,
  inferCategoryFromQuery,
  isProductRelevantToCategory,
} from "../categoryRelevance";

describe("techzoneProducts (@techzone3887 parser e tradutor Shopee)", () => {
  it("extrai corretamente produtos com timestamp das descrições reais do canal TechZone", () => {
    const sampleDesc = `
00:00 - THE CUBE  https://cubeairtent.com/products/?v=59fd721d00ec
01:11 - FLEXTAIL TINY PUMP 3X https://www.kickstarter.com/projects/flextail/tiny-pump-3x
02:44 - GRILTI   https://www.kickstarter.com/projects/septemstudio/grilti-the-titanium-grill-built-for-real-outdoor-cooking
04:05 - OEL   https://www.kickstarter.com/projects/164781641/emergency-light-green-energy-saltwater-diy-lamp
`;
    const items = parseTechZoneTimestampProducts(sampleDesc, "INVENÇÕES INTELIGENTES PARA ACAMPAMENTO");
    expect(items).toHaveLength(4);
    expect(items[0].timestamp).toBe("00:00");
    expect(items[0].productName).toBe("THE CUBE");
    expect(items[0].shopeeQuery).toBe("barraca camping automatica");

    expect(items[1].timestamp).toBe("01:11");
    expect(items[1].productName).toBe("FLEXTAIL TINY PUMP 3X");
    expect(items[1].shopeeQuery).toBe("mini bomba de ar portatil");

    expect(items[2].shopeeQuery).toBe("churrasqueira portatil camping");
    expect(items[3].shopeeQuery).toBe("lanterna led camping solar");
  });

  it("traduz gadgets reais do @techzone3887 para buscas calibradas em português na Shopee", () => {
    expect(
      mapTechZoneItemToShopeeQuery(
        "RANVOO AICE LITE PLUS",
        "https://www.amazon.com/RANVOO-AICE-LITE-Plus-Rechargeable/dp/B0123"
      )
    ).toBe("ventilador pescoco portatil");

    expect(
      mapTechZoneItemToShopeeQuery(
        "Boelon Faucet",
        "https://www.boelon.com/collections/bathroom-faucets?page=1"
      )
    ).toBe("torneira articulada giratoria");

    expect(
      mapTechZoneItemToShopeeQuery(
        "Dolphin Nautilus Pool Vacuum Cleaner",
        "https://www.amazon.com/dp/B01N78IVWJ"
      )
    ).toBe("aspirador de piscina");

    expect(
      mapTechZoneItemToShopeeQuery(
        "GrillSpark",
        "https://www.kickstarter.com/projects/grillspark/grillspark-the-worlds-first-reciprocating-grill-brush"
      )
    ).toBe("escova limpeza churrasqueira");

    expect(mapTechZoneItemToShopeeQuery("LOCKBB", "https://www.lockbb.com/")).toBe(
      "fechadura digital biometrica"
    );
  });

  it("reconhece categoria 'techzone' no categoryRelevance e expande buscas corretamente", () => {
    expect(inferCategoryFromQuery("produtos techzone")).toBe("techzone");
    const expanded = getExpandedSearchQueriesForTerm("produtos techzone");
    expect(expanded).toContain("mini bomba de ar portatil");
    expect(expanded).toContain("ventilador pescoco portatil");
    expect(isProductRelevantToCategory("techzone", "Mini Bomba de Ar Portátil Recarregável Camping")).toBe(true);
    expect(isProductRelevantToCategory("techzone", "Kit Calcinha Tanga Sem Costura")).toBe(false);
  });
});
