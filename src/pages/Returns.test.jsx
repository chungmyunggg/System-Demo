import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Returns from "./Returns";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const listProducts = vi.fn();
const listReturns = vi.fn();
const listSales = vi.fn();
const listPurchases = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: {
      listProducts: (...a) => listProducts(...a),
      listReturns: (...a) => listReturns(...a),
      listSales: (...a) => listSales(...a),
      listPurchases: (...a) => listPurchases(...a)
    }
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { account_number: "admin", id: 1, role: "admin" }, isAdmin: true, logout: vi.fn() })
}));

const returnOf = (id, return_type) => ({
  id,
  return_type,
  customer_name: return_type === "customer" ? "Juan dela Cruz" : null,
  reference_id: null,
  user_id: 1,
  recorded_by: "admin",
  recorded_by_role: "admin",
  reason: "Wrong size delivered",
  created_at: "2026-10-28T09:15:00",
  voided_at: null,
  items: [{ id, product_id: 1, product_name: "Cement", qty_returned: 1 }]
});

const pageOf = (from, return_type) =>
  Array.from({ length: 30 }, (_, i) => returnOf(from + i, return_type));

// Radix tabs activate on focus, not on click, and fireEvent.click does not move focus in
// jsdom. A real pointer does both, so the test does too (same as Sales.test.jsx).
function switchTo(name) {
  const tab = screen.getByRole("tab", { name });
  fireEvent.focus(tab);
  fireEvent.click(tab);
}

function mount() {
  return render(
    <MemoryRouter>
      <Returns />
    </MemoryRouter>
  );
}

// The two tabs are two different lists. Page 1 of all returns mixed together could hold
// thirty customer rows and twenty supplier ones, so neither tab could number its own pages:
// the server narrows the list, and its total, to the tab being read.
beforeEach(() => {
  listProducts.mockResolvedValue([]);
  listSales.mockResolvedValue({ items: [], total: 0 });
  listPurchases.mockResolvedValue({ items: [], total: 0 });
  listReturns.mockImplementation(({ offset = 0 } = {}, return_type = "customer") =>
    Promise.resolve({
      items: pageOf(1000 + offset, return_type),
      total: return_type === "customer" ? 120 : 60
    })
  );
});

describe("paging the returns log", () => {
  it("asks the server for one page of the tab being read", async () => {
    mount();
    await screen.findByRole("navigation", { name: "returns pages" });

    expect(listReturns).toHaveBeenCalledWith({ limit: 30, offset: 0, q: "" }, "customer");
    expect(screen.getByText("Showing 1–30 of 120 returns")).toBeTruthy();
  });

  it("asks for the next page rather than slicing what it holds", async () => {
    mount();
    await screen.findByRole("navigation", { name: "returns pages" });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Showing 31–60 of 120 returns");

    expect(listReturns).toHaveBeenLastCalledWith({ limit: 30, offset: 30, q: "" }, "customer");
  });

  it("counts the other tab's returns, not both tabs added together", async () => {
    mount();
    await screen.findByRole("navigation", { name: "returns pages" });

    await act(async () => {
      switchTo("Supplier");
    });

    expect(listReturns).toHaveBeenLastCalledWith({ limit: 30, offset: 0, q: "" }, "supplier");
    expect(screen.getByText("Showing 1–30 of 60 returns")).toBeTruthy();
  });

  it("starts the other tab at page 1, not at the page just left", async () => {
    mount();
    await screen.findByRole("navigation", { name: "returns pages" });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Showing 31–60 of 120 returns");

    await act(async () => {
      switchTo("Supplier");
    });

    // Page 2 of the customer tab says nothing about where the supplier tab should open.
    expect(listReturns).toHaveBeenLastCalledWith({ limit: 30, offset: 0, q: "" }, "supplier");
    expect(screen.getByLabelText(/^Page number/).value).toBe("1");
  });
});
