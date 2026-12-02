// Demo mode: stands in for the backend. Reads come from the fake data below; every
// change is refused, so visitors can click around but nothing is ever saved.

const DAY = 86400000;
const ago = (days, hours = 0) => new Date(Date.now() - days * DAY - hours * 3600000).toISOString();

const SUPPLIERS = [
  { id: 1, name: "Metro Cement Trading", contact_person: "Ramon Cruz", phone: "09171234567", address: "Quezon City", created_at: ago(300), is_active: true },
  { id: 2, name: "Bagong Hardware Wholesale", contact_person: "Liza Santos", phone: "09281234567", address: "Caloocan City", created_at: ago(280), is_active: true },
  { id: 3, name: "Prime Paint & Tools", contact_person: "Joel Reyes", phone: "09391234567", address: "Marikina City", created_at: ago(250), is_active: true },
  { id: 4, name: "Old Steel Depot", contact_person: "Ben Tan", phone: "09451234567", address: "Valenzuela City", created_at: ago(400), is_active: false }
];

// id, name, category, unit, stock, cost, price, reorder, supplier, daysSinceLastSale
const P = [
  [1, "Portland Cement 40kg", "Cement", "bag", 120, 240, 275, 40, 1, 0],
  [2, "Deformed Bar 10mm x 6m", "Steel", "pc", 85, 190, 225, 30, 4, 1],
  [3, "Plywood 1/2 x 4 x 8", "Lumber", "sheet", 32.5, 520, 610, 15, 2, 2],
  [4, "Common Wire Nail 3in", "Fasteners", "kg", 48, 62, 80, 20, 2, 0],
  [5, "Latex Paint White 4L", "Paint", "can", 18, 480, 575, 10, 3, 3],
  [6, "GI Sheet #26 8ft", "Roofing", "pc", 40, 330, 395, 15, 2, 5],
  [7, "PVC Pipe 1/2in x 3m", "Plumbing", "pc", 6, 55, 75, 25, 2, 1],
  [8, "Claw Hammer 16oz", "Tools", "pc", 14, 185, 245, 6, 3, 12],
  [9, "Electrical Wire #12 (roll)", "Electrical", "roll", 9, 1650, 1950, 5, 2, 7],
  [10, "Hollow Blocks 4in", "Masonry", "pc", 420, 11, 15, 150, 1, 4],
  [11, "Marine Plywood 3/4", "Lumber", "sheet", 22, 980, 1150, 8, 2, 140],
  [12, "Concrete Hardener 1L", "Chemicals", "can", 30, 210, 260, 10, 3, 210],
  [13, "Padlock 50mm", "Hardware", "pc", 26, 130, 175, 8, 2, 165],
  [14, "Tile Adhesive 20kg", "Masonry", "bag", 35, 310, 380, 10, 1, 120]
].map(([id, name, category, unit, stock_qty, cost, price, reorder_point, supplier_id, idle]) => ({
  id,
  product_code: id,
  name,
  category,
  unit,
  stock_qty,
  cost_per_unit: cost.toFixed(2),
  selling_price: price.toFixed(2),
  reorder_point,
  supplier_id,
  created_at: ago(260),
  is_active: true,
  is_removable: false,
  last_recorded_at: ago(idle),
  _idle: idle
}));
const PRODUCTS = P.map(({ _idle, ...p }) => p);
const nameOf = (id) => PRODUCTS.find((p) => p.id === id)?.name ?? "Item";
const priceOf = (id) => PRODUCTS.find((p) => p.id === id)?.selling_price ?? "0.00";
const costOf = (id) => PRODUCTS.find((p) => p.id === id)?.cost_per_unit ?? "0.00";

const money = (n) => n.toFixed(2);

const USERS = [
  { id: 1, account_number: "admin", role: "admin", is_active: true, created_at: ago(300) },
  { id: 2, account_number: "staff", role: "staff", is_active: true, created_at: ago(290) },
  { id: 3, account_number: "staff2", role: "staff", is_active: false, created_at: ago(200) }
];
const by = (userId) => {
  const u = USERS.find((x) => x.id === userId);
  return { user_id: u.id, recorded_by: u.account_number, recorded_by_role: u.role };
};

function sale(id, days, userId, customer, lines, voided = false) {
  const items = lines.map(([pid, qty], i) => ({
    id: id * 10 + i,
    product_id: pid,
    product_name: nameOf(pid),
    qty_sold: qty,
    selling_price: priceOf(pid)
  }));
  return {
    id,
    receipt_no: String(10000 + id),
    customer_name: customer,
    ...by(userId),
    created_at: ago(days, id),
    voided_at: voided ? ago(days, id - 1) : null,
    total: money(items.reduce((s, i) => s + i.qty_sold * Number(i.selling_price), 0)),
    items
  };
}
const SALES = [
  sale(8, 0, 2, null, [[1, 10], [4, 3]]),
  sale(7, 1, 2, "J. Dela Cruz", [[2, 12], [6, 4]]),
  sale(6, 1, 1, null, [[3, 2], [5, 1]]),
  sale(5, 2, 2, "Santos Builders", [[10, 100], [1, 20]]),
  sale(4, 3, 2, null, [[9, 1], [7, 5]]),
  sale(3, 5, 2, null, [[8, 1]], true),
  sale(2, 7, 1, "Reyes Residence", [[3, 4], [4, 6]]),
  sale(1, 12, 2, null, [[1, 5.5], [6, 2]])
];

function purchase(id, days, supplierId, userId, lines, voided = false) {
  const items = lines.map(([pid, qty], i) => ({
    id: id * 10 + i,
    product_id: pid,
    product_name: nameOf(pid),
    qty_purchased: qty,
    price_per_unit: costOf(pid)
  }));
  return {
    id,
    supplier_id: supplierId,
    supplier_name: SUPPLIERS.find((s) => s.id === supplierId).name,
    ...by(userId),
    date_purchased: ago(days),
    voided_at: voided ? ago(days - 1) : null,
    total: money(items.reduce((s, i) => s + i.qty_purchased * Number(i.price_per_unit), 0)),
    items
  };
}
const PURCHASES = [
  purchase(4, 2, 1, 1, [[1, 100], [10, 300]]),
  purchase(3, 6, 2, 1, [[3, 20], [4, 40], [6, 30]]),
  purchase(2, 15, 3, 1, [[5, 12], [8, 10]]),
  purchase(1, 30, 2, 1, [[9, 5]], true)
];

const DAMAGED = [
  { id: 3, product_id: 3, product_name: nameOf(3), ...by(2), qty_damaged: 1, reason: "Water damage in storage", created_at: ago(4), voided_at: null },
  { id: 2, product_id: 10, product_name: nameOf(10), ...by(2), qty_damaged: 8, reason: "Cracked during unloading", created_at: ago(9), voided_at: null },
  { id: 1, product_id: 5, product_name: nameOf(5), ...by(1), qty_damaged: 1, reason: "Dented can, leaking", created_at: ago(20), voided_at: ago(19) }
];

const RETURNS = [
  { id: 3, return_type: "customer", customer_name: "J. Dela Cruz", reference_id: 7, ...by(2), reason: "Ordered the wrong size", created_at: ago(1), voided_at: null, items: [{ id: 31, product_id: 6, product_name: nameOf(6), qty_returned: 1 }] },
  { id: 2, return_type: "supplier", customer_name: null, reference_id: 3, ...by(1), reason: "Defective batch", created_at: ago(5), voided_at: null, items: [{ id: 21, product_id: 4, product_name: nameOf(4), qty_returned: 2 }] },
  { id: 1, return_type: "customer", customer_name: null, reference_id: null, ...by(2), reason: "Changed mind, unopened", created_at: ago(10), voided_at: null, items: [{ id: 11, product_id: 5, product_name: nameOf(5), qty_returned: 1 }] }
];

const FROZEN_AT = ago(1);
const FROZEN = P.map((p) => ({
  id: 100 + p.id,
  product_id: p.id,
  product_name: p.name,
  is_frozen: p._idle > 90 ? 1 : 0,
  client_is_frozen: p.id === 13 ? 1 : null,
  capital_tied: money(p.stock_qty * Number(p.cost_per_unit)),
  days_since_last_sale: p._idle
}));

const VOIDED = [
  ...SALES.filter((s) => s.voided_at).map((s) => ({ source_table: "sales", record_id: s.id, label: `Receipt ${s.receipt_no}`, detail: `${s.items.length} item(s), ₱${s.total}`, recorded_by: s.recorded_by, voided_by: "admin", reason: "Customer cancelled", voided_at: s.voided_at })),
  ...PURCHASES.filter((p) => p.voided_at).map((p) => ({ source_table: "purchases", record_id: p.id, label: `Purchase #${p.id}`, detail: `${p.supplier_name}, ₱${p.total}`, recorded_by: p.recorded_by, voided_by: "admin", reason: null, voided_at: p.voided_at })),
  ...DAMAGED.filter((d) => d.voided_at).map((d) => ({ source_table: "damaged_items", record_id: d.id, label: d.product_name, detail: `${d.qty_damaged} damaged`, recorded_by: d.recorded_by, voided_by: "admin", reason: "Recorded twice", voided_at: d.voided_at }))
];

const page = (rows, params) => {
  const q = (params.get("q") ?? "").toLowerCase();
  const filtered = q ? rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)) : rows;
  const limit = Number(params.get("limit")) || 50;
  const offset = Number(params.get("offset")) || 0;
  return { items: filtered.slice(offset, offset + limit), total: filtered.length, limit };
};

function makeReport(body) {
  const base = { id: 1, generated_by: 1, generated_by_account: "admin", created_at: new Date().toISOString() };
  if (body.report_type === "inventory_valuation") {
    const rows = PRODUCTS.map((p) => ({ product_id: p.id, product_name: p.name, stock_qty: p.stock_qty, cost_per_unit: p.cost_per_unit, stock_value: money(p.stock_qty * Number(p.cost_per_unit)) }));
    return { ...base, report_type: "inventory_valuation", rows, product_count: rows.length, total_stock_value: money(rows.reduce((s, r) => s + Number(r.stock_value), 0)) };
  }
  if (body.report_type === "sales_summary") {
    const totals = new Map();
    SALES.filter((s) => !s.voided_at).forEach((s) => s.items.forEach((i) => {
      const t = totals.get(i.product_id) ?? { units: 0, revenue: 0 };
      t.units += i.qty_sold;
      t.revenue += i.qty_sold * Number(i.selling_price);
      totals.set(i.product_id, t);
    }));
    const rows = [...totals].map(([pid, t]) => ({ product_id: pid, product_name: nameOf(pid), units_sold: t.units, revenue: money(t.revenue) }));
    const today = new Date().toISOString().slice(0, 10);
    return { ...base, report_type: "sales_summary", date_from: body.date_from ?? ago(30).slice(0, 10), date_to: body.date_to ?? today, rows, product_count: rows.length, total_units_sold: rows.reduce((s, r) => s + r.units_sold, 0), total_revenue: money(rows.reduce((s, r) => s + Number(r.revenue), 0)) };
  }
  const rows = FROZEN.map((f) => ({ product_id: f.product_id, product_name: f.product_name, is_frozen: f.is_frozen, client_is_frozen: f.client_is_frozen, capital_tied: f.capital_tied }));
  return { ...base, report_type: "frozen_capital", generated_at: FROZEN_AT, rows, product_count: rows.length, frozen_count: rows.filter((r) => r.is_frozen).length, total_capital_tied: money(rows.reduce((s, r) => s + Number(r.capital_tied), 0)) };
}

export const DEMO_MESSAGE = "Demo mode: changes are not saved.";

// Returns the response for a request, or null when the path is not one we know.
export function demoResponse(path, method, body) {
  const [pathname, search = ""] = path.split("?");
  const params = new URLSearchParams(search);

  if (pathname === "/api/health") return { status: "ok" };

  if (pathname === "/api/auth/login") {
    const account = String(body?.account_number ?? "").trim().toLowerCase();
    const user = USERS.find((u) => u.account_number === account && u.is_active);
    if (!user) return { error: [401, "Demo accounts are admin or staff (any password)."] };
    const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    const payload = { sub: String(user.id), role: user.role, account_number: user.account_number, exp: Math.floor(Date.now() / 1000) + 8 * 3600 };
    return { access_token: `${b64({ alg: "none" })}.${b64(payload)}.demo`, token_type: "bearer" };
  }

  // The two POSTs that only compute something from the fake data, so they are allowed.
  if (pathname === "/api/reports" && method === "POST") return makeReport(body ?? {});
  if (pathname === "/api/analytics/frozen-capital/run" && method === "POST") {
    return { source: "sample", generated_at: new Date().toISOString(), results: FROZEN };
  }

  if (method !== "GET") return { error: [403, DEMO_MESSAGE] };

  if (pathname === "/api/products") return PRODUCTS;
  if (pathname === "/api/suppliers") return SUPPLIERS;
  if (pathname === "/api/users") return USERS;
  if (pathname === "/api/sales") return page(SALES, params);
  if (pathname === "/api/purchases") return page(PURCHASES, params);
  if (pathname === "/api/damaged-items") return page(DAMAGED, params);
  if (pathname === "/api/returns") {
    const type = params.get("return_type");
    return page(type ? RETURNS.filter((r) => r.return_type === type) : RETURNS, params);
  }
  if (pathname === "/api/audit/voided") {
    const table = params.get("source_table");
    return page(table ? VOIDED.filter((v) => v.source_table === table) : VOIDED, params);
  }
  if (pathname === "/api/reports") return { items: [], total: 0, limit: 50 };
  if (pathname === "/api/settings/receipt-number") return { next_receipt_no: 10009 };
  if (pathname === "/api/analytics/frozen-capital") return { source: "sample", generated_at: FROZEN_AT, results: FROZEN };
  const one = pathname.match(/^\/api\/products\/(\d+)$/);
  if (one) return PRODUCTS.find((p) => p.id === Number(one[1])) ?? { error: [404, "Not found."] };

  return { error: [404, "Not available in the demo."] };
}
