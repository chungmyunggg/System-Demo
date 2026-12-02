import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Analytics from "./Analytics";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const getFrozenCapital = vi.fn();
const runFrozenCapital = vi.fn();
vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: {
      getFrozenCapital: (...a) => getFrozenCapital(...a),
      runFrozenCapital: (...a) => runFrozenCapital(...a)
    }
  };
});

let isAdmin = true;
vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { role: isAdmin ? "admin" : "staff" }, isAdmin, logout: vi.fn() })
}));

const result = {
  id: 1,
  product_id: 1,
  product_name: "Portland Cement 40kg",
  is_frozen: 1,
  client_is_frozen: null,
  capital_tied: "2400.00",
  days_since_last_sale: 120,
  total_sold_30d: 0,
  total_sold_90d: 0
};

function mount(results = [result]) {
  getFrozenCapital.mockResolvedValue({ source: "model", generated_at: "2026-11-09T08:30:00", results });
  return render(
    <MemoryRouter>
      <Analytics />
    </MemoryRouter>
  );
}

const reviewed = (id, client_is_frozen) => ({ ...result, id, product_id: id, client_is_frozen });

async function clickRun() {
  fireEvent.click(await screen.findByRole("button", { name: /run analysis/i }));
  return screen.findByRole("dialog");
}

describe("when the analysis last ran", () => {
  // It sits beside Run analysis now rather than in a stat card, and that button is admin-only:
  // the date must not go with it.
  it("is shown to an admin, beside Run analysis", async () => {
    isAdmin = true;
    mount();
    expect(await screen.findByText(/^Last run /)).toBeDefined();
    expect(screen.getByRole("button", { name: /run analysis/i })).toBeDefined();
  });

  it("is shown to staff too, who have no Run analysis button", async () => {
    isAdmin = false;
    mount();
    expect(await screen.findByText(/^Last run /)).toBeDefined();
    expect(screen.queryByRole("button", { name: /run analysis/i })).toBeNull();
  });

  it("is no longer one of the stat cards", async () => {
    isAdmin = true;
    mount();
    await screen.findByText("All products");
    expect(screen.queryByText("Last run")).toBeNull();
  });
});

describe("running the analysis again", () => {
  // A run starts a fresh set of rows with no review answers on them, and the screen only ever
  // shows the newest run. A mis-click therefore costs the client every answer they have given.
  it("asks first, so a stray click costs nothing", async () => {
    isAdmin = true;
    mount();

    await clickRun();

    expect(runFrozenCapital).not.toHaveBeenCalled();
  });

  it("runs the analysis once the question is answered", async () => {
    isAdmin = true;
    mount();
    runFrozenCapital.mockResolvedValue({ source: "model", generated_at: "2026-11-20T09:00:00", results: [result] });

    const dialog = await clickRun();
    fireEvent.click(within(dialog).getByRole("button", { name: /run analysis/i }));

    await waitFor(() => expect(runFrozenCapital).toHaveBeenCalledTimes(1));
  });

  it("runs nothing when the question is cancelled", async () => {
    isAdmin = true;
    mount();

    const dialog = await clickRun();
    fireEvent.click(within(dialog).getByRole("button", { name: /cancel/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(runFrozenCapital).not.toHaveBeenCalled();
  });

  it("names how many reviewed answers the new run would take off the screen", async () => {
    isAdmin = true;
    mount([reviewed(1, 1), reviewed(2, 0), { ...result, id: 3, product_id: 3 }]);

    const dialog = await clickRun();

    expect(dialog.textContent).toContain("2 answers");
  });
});
