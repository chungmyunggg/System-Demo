import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Reports from "./Reports";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const runReport = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: { runReport: (...a) => runReport(...a) }
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { account_number: "admin", role: "admin" }, isAdmin: true, logout: vi.fn() })
}));

const valuation = {
  id: 1,
  report_type: "inventory_valuation",
  generated_by: 1,
  generated_by_account: "admin",
  created_at: "2026-11-08T09:30:00",
  rows: [
    {
      product_id: 1,
      product_name: "Portland Cement 40kg",
      stock_qty: 12,
      cost_per_unit: "245.00",
      stock_value: "2940.00"
    }
  ],
  product_count: 1,
  total_stock_value: "2940.00"
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <Reports />
    </MemoryRouter>
  );

const pdfButton = () => screen.queryByRole("button", { name: /save as pdf/i });

describe("Reports", () => {
  it("offers no PDF export before a report has been run", () => {
    renderPage();
    expect(pdfButton()).toBeNull();
  });

  it("hands the run report to the browser's print dialog", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    runReport.mockResolvedValue(valuation);

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Run report" }));
    fireEvent.click(await screen.findByRole("button", { name: /save as pdf/i }));

    expect(print).toHaveBeenCalledTimes(1);
  });
});
