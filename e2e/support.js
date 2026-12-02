// Shared by the browser tests: a signed-in session and a stubbed API.

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

// The app only reads { sub, role, exp } out of the token (src/lib/jwt.js) and the server checks the
// real one on every request, so a token with no valid signature is enough to get past the login.
export function tokenFor(role) {
  const exp = Math.floor(Date.now() / 1000) + 8 * 60 * 60;
  return `${b64({ alg: "none" })}.${b64({ sub: "1", role, exp })}.x`;
}

const supplier = (id, name, extra = {}) => ({
  id,
  name,
  contact_person: "Ana Reyes",
  phone: "0917-555-0100",
  address: "12 Mabini St, Quezon City",
  created_at: "2026-10-01T08:00:00",
  is_active: true,
  ...extra
});

const product = (id, name, category, unit, stock_qty, price) => ({
  id,
  name,
  category,
  unit,
  stock_qty,
  cost_per_unit: String((price * 0.7).toFixed(2)),
  selling_price: price.toFixed(2),
  reorder_point: 5,
  supplier_id: null,
  created_at: "2026-10-01T08:00:00"
});

// Long names and near-twins on purpose: "Common Nail 2in" and "Common Nail 3in" are the pair a
// truncated name made indistinguishable.
export const products = [
  product(1, "Portland Cement 40kg", "Cement", "bag", 108, 318.5),
  product(2, "Common Nail 2in", "Fasteners", "kg", 200, 98.15),
  product(3, "Common Nail 3in", "Fasteners", "kg", 150, 98.15),
  product(4, "Galvanized Wire #16", "Hardware", "kg", 55, 119.6),
  product(5, "Latex Paint White 4L", "Paint", "gallon", 34, 832),
  product(6, "Plywood 1/2in 4x8", "Wood", "sheet", 60, 676)
];

export const suppliers = [
  supplier(1, "CDO Builders Co."),
  supplier(2, "Konztrak Building Supplies"),
  supplier(3, "Steelworks Trading", { is_active: false })
];

const page_ = (items) => ({ items, total: items.length });

const answers = {
  "GET /api/products": () => products,
  "GET /api/suppliers": () => suppliers,
  "GET /api/sales": () => page_([]),
  "GET /api/purchases": () => page_([]),
  "GET /api/returns": () => page_([]),
  "GET /api/damaged-items": () => page_([]),
  "GET /api/settings/receipt-number": () => ({ next_receipt_no: 101 })
};

// Signs in as `role` and answers every /api call from the table above. Anything else is recorded
// and refused with a 404, so a screen that starts asking for something new fails loudly instead of
// quietly rendering against nothing. Returns the list of such calls.
export async function openAs(page, role = "admin") {
  await page.addInitScript((token) => localStorage.setItem("capitalock_token", token), tokenFor(role));
  const unexpected = [];
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    const answer = answers[key];
    if (!answer) {
      unexpected.push(key);
      return route.fulfill({ status: 404, json: { detail: `not stubbed: ${key}` } });
    }
    return route.fulfill({ json: answer() });
  });
  return unexpected;
}

// How far the page scrolls sideways beyond the window, in px; 0 is how it should be.
export const sidewaysOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
