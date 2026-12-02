import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PurchaseCartProvider } from "../context/PurchaseCartContext";
import Purchases from "./Purchases";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const listSuppliers = vi.fn();
const listProducts = vi.fn();
const listPurchases = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: {
      listSuppliers: (...a) => listSuppliers(...a),
      listProducts: (...a) => listProducts(...a),
      listPurchases: (...a) => listPurchases(...a)
    }
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { account_number: "admin", role: "admin" }, isAdmin: true, logout: vi.fn() })
}));

const supplier = (id, name, is_active = true) => ({
  id,
  name,
  contact_person: null,
  phone: null,
  address: null,
  created_at: "2026-10-01T08:00:00",
  is_active
});
const holcim = supplier(1, "Holcim Trading");
const zenith = supplier(2, "Zenith Steel");
const acme = supplier(3, "Acme Paints");

const purchaseFrom = (id, supplier_name) => ({
  id,
  supplier_id: id,
  supplier_name,
  user_id: 1,
  recorded_by: "admin",
  recorded_by_role: "admin",
  date_purchased: "2026-10-28T09:15:00",
  voided_at: null,
  total: "230.00",
  items: [{ id: 1, product_id: 1, product_name: "Cement", qty_purchased: 1, price_per_unit: "230.00" }]
});

function load({ suppliers, purchases = [] }) {
  listSuppliers.mockResolvedValue(suppliers);
  listProducts.mockResolvedValue([]);
  listPurchases.mockResolvedValue({ items: purchases, total: purchases.length });
}

async function mount() {
  render(
    <MemoryRouter>
      <PurchaseCartProvider>
        <Purchases />
      </PurchaseCartProvider>
    </MemoryRouter>
  );
  await screen.findByRole("combobox", { name: /supplier/i }).catch(() => screen.findByText("New purchase"));
}

// The names the dropdown offers once opened.
function offered() {
  fireEvent.focus(screen.getByPlaceholderText("Choose a supplier"));
  return screen.queryAllByRole("option").map((o) => o.textContent.trim());
}

beforeEach(() => {
  load({ suppliers: [holcim, zenith, acme] });
});

describe("choosing the supplier for a new purchase", () => {
  it("offers every supplier that is switched on", async () => {
    await mount();
    expect(offered()).toEqual(["Holcim Trading", "Zenith Steel", "Acme Paints"]);
  });

  it("does not offer a supplier that is switched off, which the server would refuse with a 409", async () => {
    load({ suppliers: [holcim, supplier(2, "Zenith Steel", false), acme] });
    await mount();
    expect(offered()).toEqual(["Holcim Trading", "Acme Paints"]);
  });

  it("does not offer a switched-off supplier as a Recent shortcut either, even if the last purchase was from it", async () => {
    load({
      suppliers: [holcim, supplier(2, "Zenith Steel", false), acme],
      purchases: [purchaseFrom(2, "Zenith Steel"), purchaseFrom(1, "Holcim Trading")]
    });
    await mount();
    const recent = screen.getByText("Recent:").parentElement;
    expect(within(recent).queryByRole("button", { name: "Zenith Steel" })).toBeNull();
    expect(within(recent).getByRole("button", { name: "Holcim Trading" })).toBeTruthy();
  });

  it("says why the list is empty when every supplier is switched off", async () => {
    load({ suppliers: [supplier(1, "Holcim Trading", false)] });
    await mount();
    expect(offered()).toEqual([]);
    expect(screen.getByText(/every supplier is switched off/i)).toBeTruthy();
    // Not the first-run message: suppliers exist, none can be used.
    expect(screen.queryByText("No suppliers have been added yet.")).toBeNull();
  });

  it("keeps the first-run message when there are no suppliers at all", async () => {
    load({ suppliers: [] });
    await mount();
    expect(screen.getByText("No suppliers have been added yet.")).toBeTruthy();
  });
});

describe("the quantity received box", () => {
  it("keeps half a bag instead of blanking it", async () => {
    load({ suppliers: [holcim] });
    listProducts.mockResolvedValue([
      { id: 1, name: "Cement", category: "Cement", unit: "bag", stock_qty: 40, cost_per_unit: "200.00", selling_price: "260.00" }
    ]);
    await mount();
    fireEvent.focus(screen.getByPlaceholderText("Choose a supplier"));
    fireEvent.click(screen.getByRole("option", { name: /holcim/i }));
    fireEvent.focus(document.getElementById("purchase-item-search"));
    fireEvent.mouseDown(screen.getByText("Cement"));

    const qty = await screen.findByLabelText(/^Quantity received of /);
    expect(qty.getAttribute("step")).toBe("0.25");
    fireEvent.change(qty, { target: { value: "0.5" } });

    expect(qty.value).toBe("0.5");
    expect(screen.queryByText(/quarter steps/i)).toBeNull();
  });
});

describe("the purchase total with quarter quantities", () => {
  it("rounds each line to the centavo before adding, as the server does", async () => {
    load({ suppliers: [holcim] });
    listProducts.mockResolvedValue(
      ["Cement", "Plywood"].map((name, i) => ({
        id: i + 1,
        name,
        category: "x",
        unit: "bag",
        stock_qty: 40,
        cost_per_unit: "245.30",
        selling_price: "300.00"
      }))
    );
    await mount();
    fireEvent.focus(screen.getByPlaceholderText("Choose a supplier"));
    fireEvent.click(screen.getByRole("option", { name: /holcim/i }));
    for (const name of ["Cement", "Plywood"]) {
      fireEvent.focus(document.getElementById("purchase-item-search"));
      fireEvent.mouseDown(screen.getByText(name));
      fireEvent.change(await screen.findByLabelText(`Quantity received of ${name}`), { target: { value: "0.25" } });
    }

    expect(screen.getAllByText("₱61.33").length).toBe(2);
    expect(screen.getByText("₱122.66")).toBeDefined();
  });
});

describe("the purchase receipt popup with quarter quantities", () => {
  it("rounds a half-centavo line up, so the printed line is the one the server records", async () => {
    // 0.75 x 245.30 = 183.975: toFixed on the double gives 183.97, the server 183.98.
    load({
      suppliers: [holcim],
      purchases: [
        {
          ...purchaseFrom(1, "Holcim Trading"),
          total: "183.98",
          items: [{ id: 1, product_id: 1, product_name: "Cement", qty_purchased: 0.75, price_per_unit: "245.30" }]
        }
      ]
    });
    await mount();

    fireEvent.click(await screen.findByRole("button", { name: /view purchase/i }));

    const line = within(await screen.findByRole("dialog")).getByText("Cement").closest("li");
    expect(line.textContent).toContain("₱183.98");
  });
});

describe("adding an item that is not in Inventory yet", () => {
  async function openNewItem() {
    await mount();
    fireEvent.focus(screen.getByPlaceholderText("Choose a supplier"));
    fireEvent.mouseDown(screen.getByRole("option", { name: /holcim/i }));
    fireEvent.click(screen.getByRole("button", { name: "New item" }));
    return screen.findByRole("dialog");
  }

  it("starts the new item on the supplier the purchase is being recorded against", async () => {
    load({ suppliers: [holcim, zenith] });
    const dialog = await openNewItem();
    expect(within(dialog).getByLabelText("Supplier").value).toBe("Holcim Trading");
  });

  it("does not offer a switched-off supplier, which the server would refuse with a 409", async () => {
    load({ suppliers: [holcim, supplier(2, "Zenith Steel", false)] });
    await openNewItem();
    fireEvent.focus(screen.getByPlaceholderText("No supplier"));
    expect(screen.queryAllByRole("option").map((o) => o.textContent.trim())).toEqual(["No supplier", "Holcim Trading"]);
  });
});

// Purchases used to fetch a 500-row page so Inventory's supplier column could fall back to
// purchase history. The screen itself now asks for one page at a time like the other logs.
describe("paging the purchase log", () => {
  const pageOf = (from) => Array.from({ length: 30 }, (_, i) => purchaseFrom(from + i, "Holcim Trading"));

  beforeEach(() => {
    listSuppliers.mockResolvedValue([holcim]);
    listProducts.mockResolvedValue([]);
    listPurchases.mockImplementation(({ offset = 0 } = {}) =>
      Promise.resolve({ items: pageOf(1000 + offset), total: 120 })
    );
  });

  it("asks the server for one page", async () => {
    await mount();
    await screen.findByRole("navigation", { name: "purchases pages" });

    expect(listPurchases).toHaveBeenCalledWith({ limit: 30, offset: 0, q: "" });
    expect(screen.getByText("Showing 1–30 of 120 purchases")).toBeTruthy();
  });

  it("asks for the next page rather than slicing what it holds", async () => {
    await mount();
    await screen.findByRole("navigation", { name: "purchases pages" });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Showing 31–60 of 120 purchases");

    expect(listPurchases).toHaveBeenLastCalledWith({ limit: 30, offset: 30, q: "" });
  });
});

describe("items the shop has switched off", () => {
  const item = (fields) => ({
    id: 1,
    name: "Cement",
    category: "Cement",
    unit: "bag",
    stock_qty: 40,
    cost_per_unit: "200.00",
    selling_price: "260.00",
    ...fields
  });

  async function openPicker() {
    await mount();
    fireEvent.focus(screen.getByPlaceholderText("Choose a supplier"));
    fireEvent.click(screen.getByRole("option", { name: /holcim/i }));
    fireEvent.focus(document.getElementById("purchase-item-search"));
  }

  it("does not offer one for a new purchase, which the server would refuse with a 409", async () => {
    load({ suppliers: [holcim] });
    listProducts.mockResolvedValue([item({ is_active: false })]);
    await openPicker();
    expect(screen.queryByText("Cement")).toBeNull();
  });

  it("still offers an item the shop stocks", async () => {
    load({ suppliers: [holcim] });
    listProducts.mockResolvedValue([item({ is_active: true })]);
    await openPicker();
    expect(screen.getByText("Cement")).toBeTruthy();
  });
});
