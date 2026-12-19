import { describe, expect, it } from "vitest";
import {
  deduplicateProductsByTitle,
  filterProductsForCategory,
  filterProductsForSearchQuery,
  getExpandedSearchQueriesForTerm,
  inferCategoryFromQuery,
  isProductRelevantToCategory,
  isSpammyTranslatedTitle,
} from "../categoryRelevance";

describe("isSpammyTranslatedTitle", () => {
  it("rejeita repeticao consecutiva de 3 ou mais palavras iguais", () => {
    expect(
      isSpammyTranslatedTitle(
        "Bebê bebê bebê macacão verão sem mangas bonito Super bonito colete do bebê"
      )
    ).toBe(true);
  });

  it("rejeita keyword stuffing com 4+ ocorrencias da mesma palavra", () => {
    expect(
      isSpammyTranslatedTitle(
        "Roupas de bebê Roupas de bebê Roupas de bebê Roupas de bebê Recém-nascidos"
      )
    ).toBe(true);
    expect(
      isSpammyTranslatedTitle(
        "Body Bebê Infantil Não Me Deixe Nervoso Bebé Bravo Bebé Manhoso Bebé Chorão Bebé Verde Personalizado"
      )
    ).toBe(true);
  });

  it("aceita titulos naturais de produtos reais", () => {
    expect(
      isSpammyTranslatedTitle(
        "Pisca Pisca Natal 100 LEDs 10 Metros 8 Funções Fio Transparente 110V ou 220V Árvore Decoração"
      )
    ).toBe(false);
    expect(
      isSpammyTranslatedTitle(
        "Ralador de Queijos e Legumes 4 Faces em Aço Inox Premium Utensílio de Cozinha Durável Multifunc"
      )
    ).toBe(false);
  });
});

describe("isProductRelevantToCategory", () => {
  it("cozinha: aceita utensilios reais e rejeita chaveiros e meias infantis dos prints", () => {
    expect(
      isProductRelevantToCategory(
        "cozinha",
        "Ralador de Queijos e Legumes 4 Faces em Aço Inox Premium Utensílio de Cozinha"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory("cozinha", "Balança Digital de Cozinha 10KG SF-400B")
    ).toBe(true);
    expect(
      isProductRelevantToCategory(
        "cozinha",
        "Kit 3 Espátula Inox 15cm Raspador de Massa com Cabo Tubular Cozinha Profissional"
      )
    ).toBe(true);

    // Falsos positivos reais encontrados nos prints
    expect(
      isProductRelevantToCategory(
        "cozinha",
        'Chaveiro Personalizado com SEU NOME | Abridor de garrafa e lata em metal formato "pé de galinha"'
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "cozinha",
        "CHAVEIRO PERSONALIZADO DO CORINTHIANS ( FAZEMOS TODOS OS TIMES)"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "cozinha",
        "CHAVEIRO ABRIDOR COM NOME E TIME DO CORAÇÃO BRINDE PRESENTE PERSONALIZADO"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory("cozinha", "Kit 3 Pares Meias Infantil feminino")
    ).toBe(false);
  });

  it("infantil (Brinquedos & Infantil): aceita brinquedos e rejeita roupas/enxoval de bebe", () => {
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Brinquedo Educativo Blocos de Montar 100 Peças Criativo Infantil"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Carrinho Controle Remoto Recarregável Brinquedo Menino 4x4"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Lousa Mágica Tablet LCD 8.5 Polegadas Desenho Infantil Educativo"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory("infantil", "Boneca Reborn Realista Silicone Brinquedo Infantil")
    ).toBe(true);

    // Falsos positivos reais encontrados nos prints
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Body Bebê Infantil Não Me Deixe Nervoso Personalizado"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Kit Mosqueteiro para ninho Rosa Bebe + Ninho Redutor + Almofada amamentação + Trocador de fralda"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Bebê bebê bebê macacão verão sem mangas bonito Super bonito colete do bebê"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Bebê primeiro submetralhador carro infantil"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Sapateira 4 ou 5 Andares Multiuso Desmontável Organizadora Multiuso Sapatos Livros Brinquedos"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Brinquedo Inteligente Recarregável para Gatos com Bola Automática e Rabo Falso Elétrico"
      )
    ).toBe(false);
    expect(
      isProductRelevantToCategory(
        "infantil",
        "Cesto De Roupa Grande 40x70/30x50CM Caixa Cesto Dobrável Para Roupas E Brinquedos"
      )
    ).toBe(false);
  });

  it("fitness: aceita itens de treino e rejeita calcinha/lingerie com spam de academia", () => {
    expect(
      isProductRelevantToCategory(
        "fitness",
        "Bicicleta Bike Ergometrica Spinning Academia Fitness Profissional 120kg"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory(
        "fitness",
        "Elástico Extensor de Exercícios Pull Reducer Multi Função Academia Em Casa"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory(
        "fitness",
        "Colchonete Academia EVA 100x50cm Tapete Yoga Pilates Fitness"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory(
        "fitness",
        "Froog Calça Legging Feminina Roupa de Academia com Bolso +Zero Transparência"
      )
    ).toBe(true);

    // Falso positivo real encontrado nos prints
    expect(
      isProductRelevantToCategory(
        "fitness",
        "Kit Calcinhas Sem costura Tanga corte a Laser Não Marca na Roupa Invisível Academia Justo Conforto"
      )
    ).toBe(false);
  });

  it("natal: aceita itens natalinos e rejeita itens sem relacao", () => {
    expect(
      isProductRelevantToCategory(
        "natal",
        "Cordão LED Strobo 10m 100 LEDs Conexão Macho Fêmea Natal Arvore pisca pisca"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory(
        "natal",
        "Arvore de Natal Decorada 120cm 120 Galhos + 50 Enfeites Completa"
      )
    ).toBe(true);
    expect(
      isProductRelevantToCategory("natal", "Parafusadeira Furadeira Sem Fio 48V 2 Baterias")
    ).toBe(false);
  });
});

describe("deduplicateProductsByTitle e filterProductsForCategory", () => {
  it("remove produtos duplicados por titulo mantendo o primeiro e sem mutar a entrada", () => {
    const input = [
      { itemId: "1", productName: "Elástico Extensor de Exercícios Pull Reducer Multi Função Academia" },
      { itemId: "2", productName: "Colchonete Academia EVA 100x50cm Tapete Yoga Pilates Fitness" },
      { itemId: "3", productName: "Elástico Extensor de Exercícios Pull Reducer Multi Função Academia" },
      { itemId: "4", productName: "Kit Calcinhas Sem costura Tanga corte a Laser Academia" },
    ];
    const snapshot = [...input];

    const deduped = deduplicateProductsByTitle(input);
    expect(deduped).toHaveLength(3);
    expect(deduped[0].itemId).toBe("1");
    expect(input).toEqual(snapshot);

    const filtered = filterProductsForCategory("fitness", input);
    expect(filtered).toHaveLength(2);
    expect(filtered.map((i) => i.itemId)).toEqual(["1", "2"]);
  });
});

describe("inferCategoryFromQuery, getExpandedSearchQueriesForTerm e filterProductsForSearchQuery", () => {
  it("infere 'ferramentas' para 'kit de ferramentas' e expande para furadeira, esmerilhadeira e maletas", () => {
    expect(inferCategoryFromQuery("kit de ferramentas")).toBe("ferramentas");
    expect(inferCategoryFromQuery("furadeira parafusadeira")).toBe("ferramentas");

    const expanded = getExpandedSearchQueriesForTerm("kit de ferramentas");
    expect(expanded[0]).toBe("kit de ferramentas");
    expect(expanded).toContain("furadeira parafusadeira");
    expect(expanded).toContain("esmerilhadeira");
    expect(expanded).toContain("maleta kit ferramentas");
  });

  it("filtra busca 'kit de ferramentas' aceitando ferramentas reais e rejeitando manicure, costura, brinquedo e cozinha", () => {
    const items = [
      { itemId: "1", name: "Parafusadeira Furadeira Sem Fio 48V 2 Baterias Maleta Completa" },
      { itemId: "2", name: "Esmerilhadeira Angular 4.1/2 850W Profissional Corte Desbaste" },
      { itemId: "3", name: "Maleta Kit de Ferramentas 129 Peças Chave Catraca Martelo Alicate" },
      { itemId: "4", name: "Jogo de Chaves Catraca Reversível Soquetes 46 Peças Maleta" },
      { itemId: "5", name: "Kit de Ferramentas Manicure Pedicure Unha Cortador Inox 12 Peças" },
      { itemId: "6", name: "Kit Ferramentas de Costura Agulhas Linhas Tesoura Portátil" },
      { itemId: "7", name: "Kit Ferramentas Infantil Brinquedo Bancada Martelo Plástico Criança" },
      { itemId: "8", name: "Ralador de Queijos e Legumes Utensílio de Cozinha Inox" },
      { itemId: "9", name: "Kit 10 Pcs Pentes e Ferramentas para Penteados, Escovas + Clipe Bico de Pato + Ferramenta de Trança" },
    ];

    const filtered = filterProductsForSearchQuery("kit de ferramentas", items);
    expect(filtered.map((i) => i.itemId)).toEqual(["1", "2", "3", "4"]);
  });

  it("filtra busca publica 'ferramentas' rejeitando lixa de pe e fita dupla face do print", () => {
    const items = [
      { itemId: "1", name: "40 Peças / 46 Peças Jogo De Chave Catraca Caixa De Ferramentas" },
      { itemId: "2", name: "Dupla Face Pé Rasp Duro Arquivo De Pele Morta Calos Removedor" },
      { itemId: "3", name: "Fita Dupla Face Extra Forte Transparente NanoGel Silicone 5M" },
      { itemId: "4", name: "Mini Compressor de Ar Portatil Recarregavel Digital USB" },
      { itemId: "5", name: "Alicate de Cutícula Mundial 522C: Precisão e Durabilidade" },
      { itemId: "6", name: "10/20/30/50 Pçs Pasta De Nariz De Limpeza Profunda Carvão De Bambu Cravo Ponto Nasal Tira Ferramentas" },
    ];

    const filtered = filterProductsForSearchQuery("ferramentas", items);
    expect(filtered.map((i) => i.itemId)).toEqual(["1", "4"]);
  });

  it("infere 'iluminacao' e 'pets' e expande buscas compostas/de nicho sem diluir produto especifico", () => {
    expect(inferCategoryFromQuery("luminaria led")).toBe("iluminacao");
    expect(inferCategoryFromQuery("acessorios pet")).toBe("pets");
    expect(inferCategoryFromQuery("acessorios gamer")).toBe("tecnologia");

    // Iluminação aceita luminárias e rejeita tapete/lençol de casa
    expect(
      isProductRelevantToCategory("iluminacao", "Luminária Sensor de Presença LED USB Recarregável")
    ).toBe(true);
    expect(isProductRelevantToCategory("iluminacao", "Tapete Felpudo Sala Antiderrapante")).toBe(false);

    // Pets aceita itens de pet e rejeita ferramentas/roupas
    expect(isProductRelevantToCategory("pets", "Bebedouro Fonte Automático para Gatos e Cachorros")).toBe(true);
    expect(isProductRelevantToCategory("pets", "Parafusadeira 21V Sem Fio")).toBe(false);

    // Termos compostos de 3+ palavras priorizam queries limpas expandidas
    const elec = getExpandedSearchQueriesForTerm("eletronicos fone carregador");
    expect(elec.slice(0, 4)).toEqual(["fone bluetooth", "carregador turbo", "power bank", "smartwatch"]);

    const casa = getExpandedSearchQueriesForTerm("organizador casa limpeza");
    expect(casa.slice(0, 4)).toEqual(["organizador casa", "mop spray", "aspirador portatil", "cesto organizador"]);

    const beleza = getExpandedSearchQueriesForTerm("beleza skincare escova");
    expect(beleza.slice(0, 4)).toEqual(["escova secadora", "skincare", "maquiagem", "chapinha secador"]);

    const lum = getExpandedSearchQueriesForTerm("luminaria led");
    expect(lum[0]).toBe("luminaria led");
    expect(lum).toContain("luminaria sensor");
    expect(lum).toContain("abajur led");

    // Produto específico NÃO deve ser diluído
    expect(getExpandedSearchQueriesForTerm("air fryer")).toEqual(["air fryer"]);
    expect(getExpandedSearchQueriesForTerm("mop spray")).toEqual(["mop spray"]);
    expect(getExpandedSearchQueriesForTerm("creatina")).toEqual(["creatina"]);
  });
});
