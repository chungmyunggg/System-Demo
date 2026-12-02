import { describe, expect, it } from "vitest";
import { priceInfo } from "./pricing";

// The server refuses a sale line at any price other than products.selling_price, and
// refuses to sell a product with no price at all. "none" is what stops the Sales screen
// offering an item it knows the server will reject.
describe("priceInfo", () => {
  it("reports no price when the field is empty", () => {
    expect(priceInfo({ selling_price: null }).mode).toBe("none");
    expect(priceInfo({ selling_price: undefined }).mode).toBe("none");
    expect(priceInfo({ selling_price: "" }).mode).toBe("none");
    expect(priceInfo({}).mode).toBe("none");
  });

  it("reports the price as a string when one is set", () => {
    expect(priceInfo({ selling_price: "318.50" })).toEqual({ mode: "auto", value: "318.50" });
  });

  it("keeps money as given rather than through a number", () => {
    // The API sends NUMERIC(10,2) as a string so nothing is lost. Going via Number would
    // turn "318.50" into 318.5 and the line would no longer match the server's price.
    expect(priceInfo({ selling_price: "318.50" }).value).toBe("318.50");
    expect(priceInfo({ selling_price: "1200.00" }).value).toBe("1200.00");
  });

  it("treats a free item as priced, not unpriced", () => {
    // 0 is falsy; an item really priced at zero must not read as "no price set".
    expect(priceInfo({ selling_price: "0.00" }).mode).toBe("auto");
    expect(priceInfo({ selling_price: 0 }).mode).toBe("auto");
  });
});
