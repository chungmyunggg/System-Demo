import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Products from "./Products";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
//
// Inventory now mounts one layout, not both: the table is gated on a 768px media query in JS
// rather than only hidden by CSS, so the page holds half the row subtrees. test-setup.js stubs
// matchMedia as "no match", and every test below reads the table, so put the window on the
// desktop side of that line.
const originalMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = (query) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {}
  });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  cleanup();
  vi.restoreAllMocks();
});

const listProducts = vi.fn();
const listPurchases = vi.fn();
const listSuppliers = vi.fn();
const listDamagedItems = vi.fn();
const createProduct = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: {
      listProducts: (...a) => listProducts(...a),
      listPurchases: (...a) => listPurchases(...a),
      listSuppliers: (...a) => listSuppliers(...a),
      listDamagedItems: (...a) => listDamagedItems(...a),
      createProduct: (...a) => createProduct(...a)
    }
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { account_number: "admin", role: "admin" }, isAdmin: true, logout: vi.fn() })
}));

const product = (fields) => ({
  id: 1,
  product_code: 1,
  name: "Portland Cement 40kg",
  category: "Cement",
  unit: "bag",
  stock_qty: 200,
  cost_per_unit: "230.00",
  selling_price: "260.00",
  reorder_point: 20,
  supplier_id: null,
  created_at: "2026-10-01T08:00:00",
  ...fields
});

// Three in Cement across two units, so a single summed figure would be adding bags to kilos.
const portland = product({ id: 1, product_code: 1, name: "Portland Cement 40kg", stock_qty: 200, supplier_id: 1 });
const masonry = product({ id: 2, product_code: 2, name: "Masonry Cement", stock_qty: 187, supplier_id: null });
const adhesive = product({ id: 3, product_code: 3, name: "Tile Adhesive", unit: "kg", stock_qty: 0, supplier_id: 2 });
const plywood = product({ id: 4, product_code: 46, name: "Plywood 1/2in", category: "Lumber", unit: "sheet", stock_qty: 40 });

// The first cell reads "001 · Portland Cement 40kg". Strip the code AND its separator:
// a bare /^\d+/ would eat the "2" of a product genuinely named "2x4 Lumber".
const itemName = (row) => within(row).getAllByRole("cell")[0].textContent.replace(/^\d+ · /, "");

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

// A purchase of `product_id` from `supplier_name`, which is where the Inventory supplier
// column used to get its only answer from.
const purchaseOf = (product_id, supplier_name) => ({
  id: product_id,
  supplier_id: 99,
  supplier_name,
  user_id: 1,
  recorded_by: "admin",
  recorded_by_role: "admin",
  date_purchased: "2026-10-28T09:15:00",
  voided_at: null,
  total: "230.00",
  items: [{ id: product_id, product_id, product_name: "x", qty_purchased: 1, price_per_unit: "230.00" }]
});

// A write-off of `qty_damaged` against `product_id`. The server never sends a voided one
// (services/damaged_items.py filters them), so neither does this.
const damageOf = (id, product_id, qty_damaged) => ({
  id,
  product_id,
  product_name: "x",
  user_id: 1,
  recorded_by: "admin",
  recorded_by_role: "admin",
  qty_damaged,
  reason: "Torn bag",
  created_at: "2026-10-12T09:15:00",
  voided_at: null
});

function load({
  products = [],
  purchases = [],
  suppliers = [holcim, zenith],
  damaged = [],
  damagedTotal = damaged.length
} = {}) {
  listProducts.mockResolvedValue(products);
  listPurchases.mockResolvedValue({ items: purchases, total: purchases.length });
  listSuppliers.mockResolvedValue(suppliers);
  listDamagedItems.mockResolvedValue({ items: damaged, total: damagedTotal });
}

async function mount() {
  render(
    <MemoryRouter>
      <Products />
    </MemoryRouter>
  );
  await screen.findByRole("heading", { name: "Inventory" });
  // The table only appears once both products and suppliers have landed.
  await screen.findByRole("table").catch(() => {});
}

// Picks an option out of a Combobox by its placeholder.
function choose(placeholder, optionName) {
  const input = screen.getByPlaceholderText(placeholder);
  fireEvent.focus(input);
  fireEvent.mouseDown(screen.getByRole("option", { name: optionName }));
}

const totals = () => screen.queryByRole("status");

describe("category stock totals", () => {
  beforeEach(() => {
    load({ products: [portland, masonry, adhesive, plywood] });
  });

  it("breaks the total down by unit instead of adding bags to kilos", async () => {
    await mount();
    choose("All categories", "Cement");
    expect(totals().textContent).toBe("Cement — 3 items · 387 bag · 0 kg");
  });

  it("shows nothing until a category is chosen", async () => {
    await mount();
    expect(totals()).toBeNull();
  });

  it("counts only what the filters leave, so the figure follows the search", async () => {
    await mount();
    choose("All categories", "Cement");
    fireEvent.change(screen.getByLabelText("Search items"), { target: { value: "portland" } });
    expect(totals().textContent).toBe("Cement — 1 item · 200 bag");
  });

  it("keeps a fractional total exact", async () => {
    load({ products: [product({ id: 1, stock_qty: 200.5 }), product({ id: 2, stock_qty: 0.25 })] });
    await mount();
    choose("All categories", "Cement");
    expect(totals().textContent).toBe("Cement — 2 items · 200.75 bag");
  });

  it("adds the capital tied up once cost is on show", async () => {
    load({ products: [product({ id: 1, stock_qty: 10, cost_per_unit: "230.00" })] });
    await mount();
    choose("All categories", "Cement");
    fireEvent.click(screen.getByRole("button", { name: "Show cost & supplier" }));
    expect(totals().textContent).toBe("Cement — 1 item · 10 bag · ₱2,300.00 tied up");
  });
});

describe("the supplier shown against a product", () => {
  const supplierCell = (name) => {
    const row = within(screen.getByRole("table")).getByText(name).closest("tr");
    return within(row).getAllByRole("cell")[2].textContent;
  };

  it("uses the supplier set on the product itself, not the one it was last bought from", async () => {
    load({ products: [portland], purchases: [purchaseOf(1, "Zenith Steel")] });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Show cost & supplier" }));
    expect(supplierCell("Portland Cement 40kg")).toBe("Holcim Trading");
  });

  it("falls back to purchase history for a product with no supplier of its own", async () => {
    load({ products: [masonry], purchases: [purchaseOf(2, "Zenith Steel")] });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Show cost & supplier" }));
    expect(supplierCell("Masonry Cement")).toBe("Zenith Steel");
  });

  it("filters by a supplier that only the product rows name", async () => {
    load({ products: [portland, adhesive, plywood], purchases: [] });
    await mount();
    choose("All suppliers", "Holcim Trading");
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => itemName(r))).toEqual(["Portland Cement 40kg"]);
  });
});

describe("choosing a supplier on the Add item form", () => {
  it("records the supplier picked for a new product", async () => {
    load({ products: [] });
    createProduct.mockResolvedValue(product({ id: 9, supplier_id: 2 }));
    await mount();
    fireEvent.click(screen.getAllByRole("button", { name: /Add item/ })[0]);

    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Rebar 10mm" } });
    fireEvent.change(within(dialog).getByLabelText("Unit"), { target: { value: "pc" } });
    fireEvent.change(within(dialog).getByLabelText(/Cost per unit/), { target: { value: "95" } });
    choose("No supplier", "Zenith Steel");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add item" }));

    expect(createProduct).toHaveBeenCalledTimes(1);
    expect(createProduct.mock.calls[0][0].supplier_id).toBe(2);
  });

  it("sends no supplier when none is picked", async () => {
    load({ products: [] });
    createProduct.mockResolvedValue(product({ id: 9 }));
    await mount();
    fireEvent.click(screen.getAllByRole("button", { name: /Add item/ })[0]);

    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Rebar 10mm" } });
    fireEvent.change(within(dialog).getByLabelText("Unit"), { target: { value: "pc" } });
    fireEvent.change(within(dialog).getByLabelText(/Cost per unit/), { target: { value: "95" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add item" }));

    expect(createProduct.mock.calls[0][0].supplier_id).toBeNull();
  });

  it("does not offer a switched-off supplier, which the server would refuse with a 409", async () => {
    load({ products: [], suppliers: [holcim, supplier(2, "Zenith Steel", false)] });
    await mount();
    fireEvent.click(screen.getAllByRole("button", { name: /Add item/ })[0]);
    await screen.findByRole("dialog");

    fireEvent.focus(screen.getByPlaceholderText("No supplier"));
    expect(screen.queryAllByRole("option").map((o) => o.textContent.trim())).toEqual([
      "No supplier",
      "Holcim Trading"
    ]);
  });

  it("starts an edit on the supplier the product already has", async () => {
    // Opened through Set price, which reaches the same edit form: Radix's row menu does not
    // open under jsdom. The table and the mobile list are both in the DOM here (only CSS
    // hides one), so the button has to be taken from the table.
    load({ products: [product({ id: 1, selling_price: null, supplier_id: 1 })] });
    await mount();
    const table = screen.getByRole("table");
    fireEvent.click(within(table).getByRole("button", { name: /Set selling price for/ }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Supplier").value).toBe("Holcim Trading");
  });
});

describe("the damaged count against an item", () => {
  // Default view: Name, Category, Stock, Damaged, Selling price, Status, Actions.
  const damagedCell = (name) => {
    const row = within(screen.getByRole("table")).getByText(name).closest("tr");
    return within(row).getAllByRole("cell")[3].textContent;
  };

  it("adds up every write-off recorded against the item", async () => {
    load({
      products: [portland, masonry],
      damaged: [damageOf(1, 1, 4), damageOf(2, 1, 1.5), damageOf(3, 2, 2)]
    });
    await mount();
    expect(damagedCell("Portland Cement 40kg")).toBe("5.5");
    expect(damagedCell("Masonry Cement")).toBe("2");
  });

  it("shows a dash for an item that has never been written off", async () => {
    load({ products: [portland], damaged: [] });
    await mount();
    expect(damagedCell("Portland Cement 40kg")).toBe("—");
  });

  it("leaves the inventory list standing when the write-off list cannot be read", async () => {
    load({ products: [portland] });
    listDamagedItems.mockRejectedValue(new Error("boom"));
    await mount();
    expect(within(screen.getByRole("table")).getByText("Portland Cement 40kg")).toBeTruthy();
    expect(damagedCell("Portland Cement 40kg")).toBe("—");
  });

  it("says so rather than going quiet when the write-offs outrun one page", async () => {
    load({ products: [portland], damaged: [damageOf(1, 1, 4)], damagedTotal: 620 });
    await mount();
    expect(screen.getByText(/Damaged counts only the latest 500 write-offs/i)).toBeTruthy();
  });

  it("keeps quiet while every write-off fits on the page", async () => {
    load({ products: [portland], damaged: [damageOf(1, 1, 4)] });
    await mount();
    expect(screen.queryByText(/Damaged counts only the latest 500 write-offs/i)).toBeNull();
  });
});

describe("filtering down to the items with write-offs", () => {
  const names = () => within(screen.getByRole("table")).getAllByRole("row").slice(1).map(itemName);
  const chip = () => screen.getByRole("button", { name: /Has damages/i });

  it("counts items written off, not the write-offs themselves", async () => {
    load({
      products: [portland, masonry, adhesive],
      // three write-offs, but only two items among them
      damaged: [damageOf(1, 1, 4), damageOf(2, 1, 1.5), damageOf(3, 2, 2)]
    });
    await mount();
    expect(chip().textContent).toContain("(2)");
  });

  it("leaves only the written-off items on screen once pressed", async () => {
    load({
      products: [portland, masonry, adhesive],
      damaged: [damageOf(1, 1, 4), damageOf(3, 2, 2)]
    });
    await mount();
    expect(names()).toHaveLength(3);
    fireEvent.click(chip());
    // Sorted before comparing: which two rows are left is the point here, and the order
    // they arrive in is the default one (most recent first — these share a date, so by name).
    expect([...names()].sort()).toEqual(["Masonry Cement", "Portland Cement 40kg"]);
    expect(chip().getAttribute("aria-pressed")).toBe("true");
  });

  it("puts the whole list back when pressed again", async () => {
    load({ products: [portland, masonry, adhesive], damaged: [damageOf(1, 1, 4)] });
    await mount();
    fireEvent.click(chip());
    expect(names()).toEqual(["Portland Cement 40kg"]);
    fireEvent.click(chip());
    expect(names()).toHaveLength(3);
  });

  it("does not offer the filter when nothing has been written off", async () => {
    load({ products: [portland, masonry], damaged: [] });
    await mount();
    expect(screen.queryByRole("button", { name: /Has damages/i })).toBeNull();
  });
});

describe("only the layout in use is mounted", () => {
  // Both the table and the mobile list used to mount, with CSS hiding one, so the page held
  // two row subtrees per product. At 694 products that doubled the cost of every re-sort.
  const narrowWindow = () => {
    window.matchMedia = (query) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    });
  };

  it("mounts the table on a wide window, and not the list", async () => {
    load({ products: [portland, masonry] });
    await mount();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("mounts the list on a narrow window, and not the table", async () => {
    narrowWindow();
    load({ products: [portland, masonry] });
    await mount();
    expect(await screen.findByRole("list")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("the item's own code", () => {
  // getByText matches an element's own text nodes, not its descendants', so the code in
  // its <span> does not stop the name matching the cell exactly.
  const nameCell = (name) => {
    const row = within(screen.getByRole("table")).getByText(name).closest("tr");
    return within(row).getAllByRole("cell")[0].textContent;
  };

  it("shows the code padded to three digits beside the item", async () => {
    load({ products: [portland, plywood] });
    await mount();
    expect(nameCell("Portland Cement 40kg")).toContain("001");
    expect(nameCell("Plywood 1/2in")).toContain("046");
  });

  it("separates the code from the description so they do not run together", async () => {
    // The spec's form is "001 · Portland Cement 40kg". A CSS margin alone looks right on
    // screen but leaves copy-paste and screen readers with "001Portland Cement 40kg".
    load({ products: [portland] });
    await mount();
    expect(nameCell("Portland Cement 40kg")).toBe("001 · Portland Cement 40kg");
  });

  it("heads the column Item Description, not Name", async () => {
    load({ products: [portland] });
    await mount();
    const headers = within(screen.getByRole("table")).getAllByRole("columnheader");
    expect(headers[0].textContent).toContain("Item Description");
    expect(headers[0].textContent).not.toContain("Name");
  });

  it("finds an item by its code, with or without the leading zero", async () => {
    load({ products: [portland, plywood] });
    await mount();
    const search = screen.getByLabelText("Search items");

    fireEvent.change(search, { target: { value: "046" } });
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2); // header + 1

    fireEvent.change(search, { target: { value: "46" } });
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
  });

  it("still sorts by the item name, not by the code in front of it", async () => {
    // plywood's code (046) sorts after portland's (001), but its name sorts first.
    load({ products: [portland, plywood] });
    await mount();
    choose("Sort by", "Name A–Z");
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => itemName(r))).toEqual(["Plywood 1/2in", "Portland Cement 40kg"]);
  });
});

// 120 items, all Cement at 120 bags down to 1, so stock order is the reverse of name order
// and the whole-list total is a figure no single page could produce (120 x 121 / 2 = 7260).
const many = Array.from({ length: 120 }, (_, i) =>
  product({
    id: i + 1,
    product_code: i + 1,
    name: `Item ${String(i + 1).padStart(3, "0")}`,
    stock_qty: 120 - i
  })
);

describe("paging through a long inventory", () => {
  beforeEach(() => {
    // jsdom has no scrollTo, and the pager calls it on every page change.
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    load({ products: many });
  });

  const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
  const next = () => screen.getByRole("button", { name: "Next" });

  it("renders one page of rows, not all 120", async () => {
    await mount();
    expect(rows()).toHaveLength(50);
    expect(itemName(rows()[0])).toBe("Item 001");
    expect(screen.getByText("Showing 1–50 of 120 items")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Page number, 1 to 3" }).value).toBe("1");
    expect(screen.getByText("of 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous" }).disabled).toBe(true);
  });

  it("moves on to the next page", async () => {
    await mount();
    fireEvent.click(next());
    expect(itemName(rows()[0])).toBe("Item 051");
    expect(screen.getByText("Showing 51–100 of 120 items")).toBeTruthy();
  });

  it("shows the short last page and stops there", async () => {
    await mount();
    fireEvent.click(next());
    fireEvent.click(next());
    expect(rows()).toHaveLength(20);
    expect(screen.getByText("Showing 101–120 of 120 items")).toBeTruthy();
    expect(next().disabled).toBe(true);
  });

  it("goes back to the first page when the list is re-sorted", async () => {
    // Otherwise clicking Stock leaves you on page 2 of the new order, and the lowest stock —
    // the reason for clicking it — is on page 1 where you are not looking.
    await mount();
    fireEvent.click(next());
    fireEvent.click(screen.getByRole("button", { name: "Stock" }));
    expect(itemName(rows()[0])).toBe("Item 120");
    expect(screen.getByRole("textbox", { name: "Page number, 1 to 3" }).value).toBe("1");
  });

  it("goes back to the first page when a search narrows the list", async () => {
    await mount();
    fireEvent.click(next());
    fireEvent.change(screen.getByLabelText("Search items"), { target: { value: "Item 11" } });
    expect(rows()).toHaveLength(10); // Item 110-119
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("totals the whole filtered list, not the page on screen", async () => {
    await mount();
    choose("All categories", "Cement");
    expect(screen.getByText(/120 items · 7260 bag/).textContent).toBe("Cement — 120 items · 7260 bag");
  });
});

describe("jumping straight to a page", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    load({ products: many });
  });

  const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
  const box = () => screen.getByRole("textbox", { name: "Page number, 1 to 3" });
  const type = (value) => fireEvent.change(box(), { target: { value } });
  const submit = () => fireEvent.click(screen.getByRole("button", { name: "Go to page" }));

  it("goes to the page typed in the box", async () => {
    await mount();
    type("3");
    submit();
    expect(itemName(rows()[0])).toBe("Item 101");
    expect(screen.getByText("Showing 101–120 of 120 items")).toBeTruthy();
  });

  it("does not jump part-way while a two-digit page is still being typed", async () => {
    // Typing the "1" of "12" must not land on page 1; the box is only read on Enter.
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    type("1");
    expect(itemName(rows()[0])).toBe("Item 051");
  });

  it("takes the typed number on leaving the box, without pressing Enter", async () => {
    await mount();
    type("2");
    fireEvent.blur(box());
    expect(itemName(rows()[0])).toBe("Item 051");
  });

  it("refuses letters outright, so the box only ever holds a number", async () => {
    await mount();
    type("abc2x");
    expect(box().value).toBe("2");
  });

  it("snaps back to the current page when the number is past the end", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    type("99");
    submit();
    expect(box().value).toBe("2");
    expect(itemName(rows()[0])).toBe("Item 051");
  });

  it("snaps back when the box is left empty", async () => {
    await mount();
    type("");
    submit();
    expect(box().value).toBe("1");
    expect(itemName(rows()[0])).toBe("Item 001");
  });

  it("follows Previous and Next, so the box always says where you are", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(box().value).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(box().value).toBe("1");
  });

  it("goes back to 1 when a filter changes, like the page it reports", async () => {
    await mount();
    type("3");
    submit();
    fireEvent.change(screen.getByLabelText("Search items"), { target: { value: "Item" } });
    expect(box().value).toBe("1");
    expect(itemName(rows()[0])).toBe("Item 001");
  });
});

describe("items the shop has switched off", () => {
  // `product()` leaves is_active unset, which reads as stocked — see lib/products.js.
  const off = (fields) => product({ is_active: false, ...fields });
  const names = () =>
    within(screen.getByRole("table"))
      .getAllByRole("row")
      .slice(1)
      .map(itemName);

  it("leaves them out of the everyday list", async () => {
    load({ products: [portland, off({ id: 9, product_code: 9, name: "Tile Adhesive 25kg" })] });
    await mount();
    expect(names()).toEqual(["Portland Cement 40kg"]);
  });

  it("counts them on a chip of their own", async () => {
    load({
      products: [
        portland,
        off({ id: 9, product_code: 9, name: "Tile Adhesive 25kg" }),
        off({ id: 10, product_code: 10, name: "Lime Putty" })
      ]
    });
    await mount();
    expect(screen.getByRole("button", { name: "Switched off (2)" })).toBeTruthy();
  });

  it("shows only those items once the chip is pressed", async () => {
    load({ products: [portland, off({ id: 9, product_code: 9, name: "Tile Adhesive 25kg" })] });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Switched off (1)" }));
    expect(names()).toEqual(["Tile Adhesive 25kg"]);
  });

  it("does not report a switched-off item as low stock", async () => {
    // Stock 0 against a reorder point of 20 would be the loudest chip on the screen, for an
    // item the shop has stopped stocking on purpose.
    load({ products: [portland, off({ id: 9, product_code: 9, name: "Tile Adhesive 25kg", stock_qty: 0 })] });
    await mount();
    expect(screen.queryByRole("button", { name: /Low stock/ })).toBeNull();
  });

  it("still lists an item whose is_active the server never sent", async () => {
    // A product list the service worker saved before the column existed. Reading the absent
    // field as "switched off" would empty the Inventory screen on an offline till.
    const legacy = product({ name: "Masonry Cement" });
    delete legacy.is_active;
    load({ products: [legacy] });
    await mount();
    expect(names()).toEqual(["Masonry Cement"]);
  });
});

// Inventory opens on what the shop has been handling, not on the top of the alphabet.
// Recency here runs against the alphabet on purpose: by name these read Angle Bar,
// Masonry Cement, Zinc Sheet, so an expectation matching that would prove nothing.
describe("the default order", () => {
  const names = () => within(screen.getByRole("table")).getAllByRole("row").slice(1).map(itemName);
  const angle = product({ id: 5, product_code: 5, name: "Angle Bar", last_recorded_at: "2026-06-02T10:00:00" });
  const masonryDated = product({ id: 2, product_code: 2, name: "Masonry Cement", last_recorded_at: "2026-11-20T09:00:00" });
  const zinc = product({ id: 6, product_code: 6, name: "Zinc Sheet", last_recorded_at: "2026-11-28T16:00:00" });

  it("lists the most recently sold, bought or written-off item first", async () => {
    load({ products: [angle, masonryDated, zinc] });
    await mount();
    expect(names()).toEqual(["Zinc Sheet", "Masonry Cement", "Angle Bar"]);
  });

  it("puts an item added today above one last handled months ago", async () => {
    // A product the admin has just entered has no records at all. It is the one most
    // likely to be sold next, so it must not land at the bottom of the catalogue.
    const justAdded = product({ id: 7, product_code: 7, name: "Tie Wire", created_at: "2026-11-29T07:30:00" });
    load({ products: [angle, justAdded] });
    await mount();
    expect(names()).toEqual(["Tie Wire", "Angle Bar"]);
  });

  it("is named in the Sort by list, so it can be returned to", async () => {
    load({ products: [angle, masonryDated, zinc] });
    await mount();
    choose("Sort by", "Name A–Z");
    expect(names()).toEqual(["Angle Bar", "Masonry Cement", "Zinc Sheet"]);

    choose("Sort by", "Most recent first");

    expect(names()).toEqual(["Zinc Sheet", "Masonry Cement", "Angle Bar"]);
  });
});
