// Quantities come in quarter steps, the same rule the server enforces. One copy here so
// the cart, the box and the line validation cannot drift apart.
//
// `% QUARTER` is exact: a quarter is a power of two, so 0.75 % 0.25 is truly 0 while
// 1.3 % 0.25 is not. That holds for quarters and would not for, say, thirds.
export const QUARTER = 0.25;

export function isQuarterStep(value) {
  if (value === null || value === undefined || value === "") return false;
  const n = Number(value);
  return Number.isFinite(n) && n % QUARTER === 0;
}
