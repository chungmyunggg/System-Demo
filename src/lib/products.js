// Whether the shop still stocks an item, and so whether it can be picked for a sale, a
// purchase or a damage write-off. Returns and voids are not the picker's business.
//
// Absent counts as stocked, not switched off. The service worker keeps a saved copy of
// /api/products on the device (see sw.js) and that cache outlives a deploy: a till that
// upgrades while offline would serve a list recorded before this column existed. Reading
// the missing field as `false` would empty every picker and the shop could not sell
// anything until the signal came back. Only an explicit false switches an item off.
export const isStocked = (product) => product.is_active !== false;

// When the shop last handled an item, as a number for sorting. `last_recorded_at` is its
// most recent sale, purchase, return or damage entry; a product that has never appeared in
// a record falls back to the day it was added, because an item the admin entered this
// morning is the one most likely to be rung up next and must not sink below the catalogue.
//
// Undated sorts last rather than first: the same saved copy of /api/products described
// above can predate both fields, and a till reading it should fall back to the name order
// it had before, not float a random item to the top of every picker.
const handledAt = (product) => {
  const when = product.last_recorded_at ?? product.created_at;
  const parsed = when ? Date.parse(when) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
};

// Most recently handled first. Name breaks a tie, which is not an edge case: every line on
// one receipt shares a date, so a busy afternoon's items all arrive level.
export const byRecency = (a, b) => handledAt(b) - handledAt(a) || a.name.localeCompare(b.name);
