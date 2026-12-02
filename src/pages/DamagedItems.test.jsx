import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DamagedItems from "./DamagedItems";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const listProducts = vi.fn();
const listDamagedItems = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: {
      listProducts: (...a) => listProducts(...a),
      listDamagedItems: (...a) => listDamagedItems(...a)
    }
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { account_number: "admin", id: 1, role: "admin" }, isAdmin: true, logout: vi.fn() })
}));

const entry = (id) => ({
  id,
  product_id: 1,
  product_name: "Cement",
  user_id: 1,
  recorded_by: "admin",
  recorded_by_role: "admin",
  qty_damaged: 1,
  reason: "Torn bag",
  created_at: "2026-10-28T09:15:00",
  voided_at: null
});

const pageOf = (from) => Array.from({ length: 30 }, (_, i) => entry(from + i));

function mount() {
  return render(
    <MemoryRouter>
      <DamagedItems />
    </MemoryRouter>
  );
}

describe("paging the damage log", () => {
  beforeEach(() => {
    listProducts.mockResolvedValue([]);
    listDamagedItems.mockImplementation(({ offset = 0 } = {}) =>
      Promise.resolve({ items: pageOf(1000 + offset), total: 130 })
    );
  });

  it("asks the server for one page", async () => {
    mount();
    await screen.findByRole("navigation", { name: "entries pages" });

    expect(listDamagedItems).toHaveBeenCalledWith({ limit: 30, offset: 0, q: "" });
    expect(screen.getByText("Showing 1–30 of 130 entries")).toBeTruthy();
  });

  it("asks for the next page rather than slicing what it holds", async () => {
    mount();
    await screen.findByRole("navigation", { name: "entries pages" });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Showing 31–60 of 130 entries");

    expect(listDamagedItems).toHaveBeenLastCalledWith({ limit: 30, offset: 30, q: "" });
  });

  it("reaches the oldest write-off, which one default page could not", async () => {
    mount();
    await screen.findByRole("navigation", { name: "entries pages" });

    fireEvent.change(screen.getByLabelText(/^Page number/), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Go to page" }));
    await screen.findByText("Showing 121–130 of 130 entries");

    expect(listDamagedItems).toHaveBeenLastCalledWith({ limit: 30, offset: 120, q: "" });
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

  async function openPicker(products) {
    listProducts.mockResolvedValue(products);
    listDamagedItems.mockResolvedValue({ items: [], total: 0 });
    mount();
    fireEvent.focus(await screen.findByLabelText("Add item"));
  }

  it("cannot be written off, so it is not offered", async () => {
    await openPicker([item({ is_active: false })]);
    expect(screen.queryByText("Cement")).toBeNull();
  });

  it("still offers an item the shop stocks", async () => {
    await openPicker([item({ is_active: true })]);
    expect(screen.getByText("Cement")).toBeTruthy();
  });
});
