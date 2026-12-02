import { describe, expect, it } from "vitest";
import { formatProductCode, formatQty } from "./format";

describe("formatQty", () => {
  it("leaves a whole number alone", () => {
    expect(formatQty(12)).toBe("12");
    expect(formatQty("12")).toBe("12");
  });

  it("writes a bare fraction without a leading zero", () => {
    expect(formatQty(0.25)).toBe("¼");
    expect(formatQty(0.5)).toBe("½");
    expect(formatQty(0.75)).toBe("¾");
  });

  it("joins a whole part to its fraction", () => {
    expect(formatQty(1.5)).toBe("1½");
    expect(formatQty(2.75)).toBe("2¾");
  });

  it("falls back to the number when it is not a quarter", () => {
    // The server refuses these, but a stale cache should not render "NaN".
    expect(formatQty(1.3)).toBe("1.3");
  });

  it("renders nothing for a missing value", () => {
    expect(formatQty(null)).toBe("");
    expect(formatQty(undefined)).toBe("");
  });
});

describe("formatProductCode", () => {
  it("pads the first products to three digits", () => {
    expect(formatProductCode(1)).toBe("001");
    expect(formatProductCode(46)).toBe("046");
  });

  it("leaves a three-digit code alone", () => {
    expect(formatProductCode(999)).toBe("999");
  });

  it("lets the code grow past three digits rather than truncating it", () => {
    expect(formatProductCode(1000)).toBe("1000");
    expect(formatProductCode(12345)).toBe("12345");
  });

  it("is blank for a product with no code rather than showing NaN", () => {
    expect(formatProductCode(null)).toBe("");
    expect(formatProductCode(undefined)).toBe("");
  });
});
