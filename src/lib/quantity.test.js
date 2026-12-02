import { describe, expect, it } from "vitest";
import { isQuarterStep } from "./quantity";

describe("isQuarterStep", () => {
  it("accepts a quarter step", () => {
    for (const n of [0.25, 0.5, 0.75, 1, 1.75, 12]) expect(isQuarterStep(n)).toBe(true);
  });

  it("refuses anything between the quarters", () => {
    for (const n of [0.1, 1.3, 1.333]) expect(isQuarterStep(n)).toBe(false);
  });

  it("refuses what is not a number at all", () => {
    for (const n of [NaN, "", null, undefined, "abc"]) expect(isQuarterStep(n)).toBe(false);
  });
});
