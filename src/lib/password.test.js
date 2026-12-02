import { describe, expect, it } from "vitest";
import { MAX_PASSWORD_BYTES, MIN_PASSWORD, passwordProblem } from "./password";

describe("passwordProblem", () => {
  it("accepts a password that meets both rules", () => {
    expect(passwordProblem("correct-horse", "correct-horse")).toBe("");
  });

  it("rejects one that is too short", () => {
    expect(passwordProblem("short", "short")).toMatch(/at least 8/);
    expect(passwordProblem("a".repeat(MIN_PASSWORD - 1), "a".repeat(MIN_PASSWORD - 1))).not.toBe("");
    expect(passwordProblem("a".repeat(MIN_PASSWORD), "a".repeat(MIN_PASSWORD))).toBe("");
  });

  it("measures the length limit in bytes, as bcrypt does", () => {
    // 72 bcrypt bytes, and "é" is two of them — so 36 of them is the limit, not 72.
    const justInside = "é".repeat(MAX_PASSWORD_BYTES / 2);
    const justOver = "é".repeat(MAX_PASSWORD_BYTES / 2 + 1);
    expect(passwordProblem(justInside, justInside)).toBe("");
    expect(passwordProblem(justOver, justOver)).toMatch(/too long/);
  });

  it("reports the length problem before the mismatch", () => {
    // Both are wrong here; telling someone their passwords differ is useless when the
    // real problem is that neither is long enough.
    expect(passwordProblem("abc", "xyz")).toMatch(/at least 8/);
  });

  it("rejects a confirmation that does not match", () => {
    expect(passwordProblem("correct-horse", "correct-horsf")).toMatch(/don't match/);
  });
});
