// Single place for every backend call. Nothing outside this file should
// call fetch() directly against the API.

// Empty = same origin, so one production build works at whatever address it is reached
// on: the shop's LAN IP, a VPN name from outside the shop, localhost. The address used
// to be baked in here at build time, which meant a rebuild per address.
// Dev sets VITE_API_URL in .env.development, because Vite serves on 5173 while uvicorn
// runs on 8000. `npm run preview` needs no such value — vite.config.js proxies /api.
import { demoResponse } from "./demoApi";

const BASE_URL =import.meta.env.VITE_API_URL ?? "";
export const API_BASE_URL = BASE_URL;

function getToken() {
  return localStorage.getItem("capitalock_token");
}

export function setToken(token) {
  localStorage.setItem("capitalock_token", token);
}

export function clearToken() {
  localStorage.removeItem("capitalock_token");
}

class ApiError extends Error {
  constructor(status, detail) {
    super(detail || `Request failed with ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, { method = "GET", body, auth = true } = {}) {
  if (import.meta.env.VITE_DEMO !== "false") {
    const out = demoResponse(path, method, body);
    if (out?.error) throw new ApiError(out.error[0], out.error[1]);
    return out;
  }
  const headers = { "Content-Type": "application/json" };
  if (auth) {
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    // fetch only rejects when the request never got an answer: offline, server down, CORS.
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return null;

  let data = null;
  try {
    data = await res.json();
  } catch {
    // no body (e.g. some error responses) — fine
  }

  if (!res.ok) {
    throw new ApiError(res.status, readableDetail(res.status, data?.detail));
  }
  return data;
}

// Pages show `detail` when it is a string, so turn the cases that are not one into a sentence.
// A 422 detail is a list of { loc, msg }; a 403 from the RBAC check may carry no detail at all.
function readableDetail(status, detail) {
  if (Array.isArray(detail)) {
    const first = detail[0];
    if (!first?.msg) return undefined;
    const field = String(first.loc?.[first.loc.length - 1] ?? "").replace(/_/g, " ");
    return field && !/^\d+$/.test(field) ? `Check ${field}: ${first.msg}` : first.msg;
  }
  if (typeof detail === "string") return detail;
  if (status === 403) return "You don't have permission to do that.";
  return undefined;
}

// The sales, purchases and damaged-item lists return a page — { items, total, limit }.
// `total` is every row on the server, which can exceed `items.length`.
const asPage = (page) => ({ items: page?.items ?? [], total: page?.total ?? 0 });

// The query string for one page of such a list. `offset` is what the numbered pagers on the
// history screens count with; a screen that needs the whole list in one go (Inventory's
// supplier and damaged columns) asks for a big limit and no offset instead. Omitting either
// leaves the server on its own default, so an existing caller keeps the page it had.
const pageQuery = ({ limit, offset, q, ...rest } = {}) => {
  const params = new URLSearchParams();
  if (limit) params.set("limit", limit);
  if (offset) params.set("offset", offset);
  // The search runs on the server because the paging does: a filter applied in the browser
  // would only see the fifty rows on screen.
  if (q) params.set("q", q);
  for (const [key, value] of Object.entries(rest)) if (value) params.set(key, value);
  const query = params.toString();
  return query ? `?${query}` : "";
};

// Higher than the server's default page of 100 because the Inventory supplier filter falls
// back to purchase history for a product that names no supplier of its own: on the default
// page, such a product last bought earlier than that loses its supplier silently. 500 is the
// server's ceiling. Only the fallback needs this now — a product can name its supplier since
// the Inventory form started asking for one.
const PURCHASE_PAGE_LIMIT = 500;

// Same reasoning for Inventory's Damaged column, which totals the write-offs per item: one
// recorded earlier than the default page would drop out of its item's count silently. The
// page says so when `total` outruns what it was given, rather than quietly under-reporting.
export const DAMAGED_PAGE_LIMIT = 500;

export const api = {
  health: () => request("/api/health", { auth: false }),

  login: (account_number, password) =>
    request("/api/auth/login", {
      method: "POST",
      body: { account_number, password },
      auth: false
    }),

  listProducts: () => request("/api/products"),
  getProduct: (id) => request(`/api/products/${id}`),
  createProduct: (payload) =>
    request("/api/products", { method: "POST", body: payload }),
  updateProduct: (id, payload) =>
    request(`/api/products/${id}`, { method: "PUT", body: payload }),
  deleteProduct: (id) => request(`/api/products/${id}`, { method: "DELETE" }),
  // Switching an item off is admin-only. It blocks the item from a new sale, purchase or
  // damage write-off; returns and voids still go through.
  setProductActive: (id, is_active) =>
    request(`/api/products/${id}/active`, { method: "PUT", body: { is_active } }),

  listSales: (page) => request(`/api/sales${pageQuery(page)}`).then(asPage),
  createSale: (payload) => request("/api/sales", { method: "POST", body: payload }),
  voidSale: (id) => request(`/api/sales/${id}/void`, { method: "POST" }),

  getReceiptNumber: () => request("/api/settings/receipt-number"),
  setReceiptNumber: (next_receipt_no) =>
    request("/api/settings/receipt-number", { method: "PUT", body: { next_receipt_no } }),

  listSuppliers: () => request("/api/suppliers"),
  // Creating is admin-only.
  createSupplier: (payload) => request("/api/suppliers", { method: "POST", body: payload }),
  // Editing and switching off are admin-only too. An optional field sent as null is cleared.
  updateSupplier: (id, payload) => request(`/api/suppliers/${id}`, { method: "PATCH", body: payload }),
  setSupplierActive: (id, is_active) => request(`/api/suppliers/${id}/active`, { method: "PUT", body: { is_active } }),
  listPurchases: (page = { limit: PURCHASE_PAGE_LIMIT }) =>
    request(`/api/purchases${pageQuery(page)}`).then(asPage),
  createPurchase: (payload) => request("/api/purchases", { method: "POST", body: payload }),
  voidPurchase: (id) => request(`/api/purchases/${id}/void`, { method: "POST" }),

  listDamagedItems: (page) => request(`/api/damaged-items${pageQuery(page)}`).then(asPage),
  createDamagedItem: (payload) => request("/api/damaged-items", { method: "POST", body: payload }),
  voidDamagedItem: (id) => request(`/api/damaged-items/${id}/void`, { method: "POST" }),

  createReturn: (body) => request("/api/returns", { method: "POST", body }),
  // `return_type` narrows the list and its total to one tab's worth, so that tab's pager
  // can number its own pages; see the server's list_returns.
  listReturns: (page, return_type) => request(`/api/returns${pageQuery({ ...page, return_type })}`).then(asPage),
  voidReturn: (id) => request(`/api/returns/${id}/void`, { method: "POST" }),

  runReport: (body) => request("/api/reports", { method: "POST", body }),
  listReports: () => request("/api/reports").then(asPage),

  listUsers: () => request("/api/users"),
  createUser: (payload) => request("/api/users", { method: "POST", body: payload }),
  resetPassword: (id, password) =>
    request(`/api/users/${id}/reset-password`, { method: "POST", body: { password } }),
  setUserRole: (id, role) => request(`/api/users/${id}/role`, { method: "PUT", body: { role } }),
  setUserActive: (id, is_active) => request(`/api/users/${id}/active`, { method: "PUT", body: { is_active } }),

  // A page of the void ledger, narrowed to one tab. Assembled in Python rather than SQL
  // (see the server's list_voided), but a page all the same.
  listVoided: (page, source_table) =>
    request(`/api/audit/voided${pageQuery({ ...page, source_table })}`).then(asPage),

  getFrozenCapital: () => request("/api/analytics/frozen-capital"),
  runFrozenCapital: () => request("/api/analytics/frozen-capital/run", { method: "POST" }),
  reviewFrozenCapital: (resultId, isFrozen) =>
    request(`/api/analytics/frozen-capital/${resultId}/review`, {
      method: "PUT",
      body: { is_frozen: isFrozen }
    })
};

export { ApiError };
