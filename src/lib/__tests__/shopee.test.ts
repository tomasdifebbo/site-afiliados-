import { describe, it, expect } from "vitest";
import { buildProductOfferQuery } from "../shopee";

describe("buildProductOfferQuery", () => {
  it("declares only provided variables so Shopee never receives null for non-null listType", () => {
    const { query, variables } = buildProductOfferQuery({
      itemId: "58268212449",
      page: 1,
      limit: 1,
    });

    expect(query).toContain("$itemId: Int64");
    expect(query).toContain("itemId: $itemId");
    expect(query).not.toContain("$listType");
    expect(query).not.toContain("listType:");
    expect(query).not.toContain("$keyword");
    expect(variables).toEqual({
      itemId: "58268212449",
      page: 1,
      limit: 1,
    });
  });

  it("includes keyword, sortType and listType only when explicitly provided", () => {
    const { query, variables } = buildProductOfferQuery({
      keyword: "achadinhos",
      sortType: 2,
      listType: 2,
      page: 1,
      limit: 10,
    });

    expect(query).toContain("$keyword: String");
    expect(query).toContain("$sortType: Int");
    expect(query).toContain("$listType: Int");
    expect(query).not.toContain("$itemId");
    expect(variables).toEqual({
      keyword: "achadinhos",
      sortType: 2,
      listType: 2,
      page: 1,
      limit: 10,
    });
  });
});
