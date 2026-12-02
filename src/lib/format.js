// Peso display: ₱ with thousands separators and two decimals (design.md §9).
// Money arrives from the API as a string; this is display only, never arithmetic.
export function formatPeso(value) {
  return `₱${Number(value).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

// "Oct 12, 2026"
export function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// "Oct 12, 2026, 1:23 AM"
export function formatDateTime(iso) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

// Quantities come in quarter steps, so show them the way the shop says them: 1½, not
// 1.5. Display only — entry stays decimal, because a number box cannot take "½".
const FRACTIONS = { 0.25: "¼", 0.5: "½", 0.75: "¾" };

export function formatQty(value) {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  const whole = Math.trunc(n);
  const fraction = FRACTIONS[Math.abs(n - whole)];
  if (!fraction) return String(n);
  return whole === 0 ? fraction : `${whole}${fraction}`;
}

// A product's own code: the number it was given, padded to three digits for display.
// Padded rather than stored that way, so a shop that passes a thousand products gets
// 1000 rather than a renumbering. Display only — the server allocates the number.
export function formatProductCode(value) {
  if (value === null || value === undefined || value === "") return "";
  return String(value).padStart(3, "0");
}
