import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../lib/api";
import { SaleCartProvider } from "../context/SaleCartContext";
import Sales from "./Sales";

// test-setup.js stubs matchMedia as "no match", so every test below sees the narrow layout
// unless it asks for the desktop one. Kept so a test that swaps it can put it back.
const originalMatchMedia = window.matchMedia;

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setOnline(true);
  window.matchMedia = originalMatchMedia;
});

// jsdom reports the till as online; nothing restores this but putting it back by hand.
function setOnline(online) {
  Object.defineProperty(navigator, "onLine", { value: online, configurable: true });
}

const products = [
  { id: 1, name: "Cement", category: "Cement", unit: "bag", stock_qty: 40, cost_per_unit: "200.00", selling_price: "260.00" },
  { id: 2, name: "Plywood", category: "Wood", unit: "sheet", stock_qty: 12, cost_per_unit: "420.00", selling_price: "540.00" }
];

const listProducts = vi.fn();
const listSales = vi.fn();
const getReceiptNumber = vi.fn();

vi.mock("../lib/api", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    api: {
      listProducts: (...a) => listProducts(...a),
      listSales: (...a) => listSales(...a),
      getReceiptNumber: (...a) => getReceiptNumber(...a)
    }
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { account_number: "admin", role: "admin" }, logout: vi.fn() })
}));

function mount() {
  return render(
    <MemoryRouter>
      <SaleCartProvider>
        <Sales />
      </SaleCartProvider>
    </MemoryRouter>
  );
}

const recordedSale = {
  id: 9,
  receipt_no: "32324",
  customer_name: null,
  user_id: 1,
  recorded_by: "admin",
  recorded_by_role: "admin",
  created_at: "2026-10-28T09:15:00",
  voided_at: null,
  total: "260.00",
  items: [
    { id: 1, product_id: 1, product_name: "Cement", qty_sold: 1, selling_price: "260.00" }
  ]
};

// A screen that loaded cleanly, with the server suggesting the next receipt number.
function healthy({ nextReceiptNo = 101, sales = [] } = {}) {
  listProducts.mockResolvedValue(products);
  listSales.mockResolvedValue({ items: sales, total: sales.length });
  getReceiptNumber.mockResolvedValue({ next_receipt_no: nextReceiptNo });
}

const receiptBox = () => screen.getByLabelText("Receipt No.");
const editButton = () => screen.getByRole("button", { name: /change receipt number/i });
const ASKS = "Change the receipt number?";

// Recent sales sits behind its own tab now, so a test that reads it switches over first.
async function showRecent() {
  // Radix tabs activate on focus, not on click, and fireEvent.click does not move focus
  // in jsdom. A real pointer does both, so the test does too.
  const tab = await screen.findByRole("tab", { name: "Sales history" });
  fireEvent.focus(tab);
  fireEvent.click(tab);
}

describe("the Sales screen when only part of it loads", () => {
  it("still offers the items when the recent sales cannot be fetched", async () => {
    // One failing list used to take the other down with it: both were awaited in a single
    // Promise.all, so a 500 from the sales history left the item picker empty and the shop
    // looked like it had no products at all.
    healthy();
    listSales.mockRejectedValue(new ApiError(500, "Internal Server Error"));

    mount();
    await waitFor(() => expect(listSales).toHaveBeenCalled());

    fireEvent.focus(await screen.findByRole("combobox", { name: /add item/i }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toHaveLength(products.length);
    // And the failure is still reported where the sales list would have been, so one
    // silence has not been traded for another.
    await showRecent();
    expect(screen.getByText("Internal Server Error")).toBeDefined();
  });
});

describe("the Sales screen when the item list cannot be fetched", () => {
  // The mirror of the test above. The picker used to sit empty with nothing beside it, while
  // the failure was reported under Recent sales as "couldn't load sales" - the one list that
  // had loaded fine, and which that message then hid.
  function productsFail() {
    healthy({ sales: [recordedSale] });
    listProducts.mockRejectedValue(new ApiError(500, "Internal Server Error"));
  }

  it("says so beside the item box, where the cashier is looking", async () => {
    productsFail();
    mount();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/couldn't load the item list/i);
    expect(alert.textContent).toMatch(/internal server error/i);
    // It belongs to the sale form, not the history: switching views leaves it behind.
    await showRecent();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("still shows the recent sales, which did load", async () => {
    productsFail();
    mount();
    await showRecent();

    expect(await screen.findByText(/32324/)).toBeDefined();
    expect(screen.queryByText(/couldn't load sales/i)).toBeNull();
  });

  it("tries again, and the message goes once the list arrives", async () => {
    productsFail();
    mount();
    const tryAgain = await screen.findByRole("button", { name: /try again/i });

    // The server has recovered by the time the cashier presses the button.
    listProducts.mockResolvedValue(products);
    fireEvent.click(tryAgain);
    await waitFor(() => expect(listProducts).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    fireEvent.focus(screen.getByRole("combobox", { name: /add item/i }));
    expect(screen.getAllByRole("option")).toHaveLength(products.length);
  });

  it("says nothing when the item list loads", async () => {
    healthy({ sales: [recordedSale] });
    mount();
    await showRecent();
    await screen.findByText(/32324/);
    expect(screen.queryByText(/couldn't load the item list/i)).toBeNull();
  });
});

describe("the item list when the till is offline", () => {
  const WARNING = /stock may have changed/i;

  it("can still be sold from, and says the figures may have moved", async () => {
    // The worker serves the list it saved, so the picker works and a sale can be rung up
    // and queued. What it cannot know is whether another till has sold the same stock.
    setOnline(false);
    healthy();
    mount();

    fireEvent.focus(await screen.findByRole("combobox", { name: /add item/i }));
    expect(screen.getAllByRole("option")).toHaveLength(products.length);
    expect(screen.getByText(WARNING)).toBeDefined();
  });

  it("says nothing of the sort while the server is reachable", async () => {
    healthy();
    mount();
    await waitFor(() => expect(listProducts).toHaveBeenCalled());
    expect(screen.queryByText(WARNING)).toBeNull();
  });
});

describe("the recent sales list when the till is offline", () => {
  // Specific to the marker on the list: the notice under the item picker also mentions
  // being saved on this device.
  const SAVED = /not listed here/i;
  const voidButton = () => screen.getByRole("button", { name: /void sale 32324/i });

  it("shows the saved list but will not void from it", async () => {
    // A void is a POST and is never queued -- replaying one blind could reverse stock
    // twice -- so the button cannot work here. Greyed says that; a failed click does not.
    setOnline(false);
    healthy({ sales: [recordedSale] });
    mount();
    await showRecent();

    expect(await screen.findByText("32324")).toBeDefined();
    expect(screen.getByText(SAVED)).toBeDefined();
    expect(voidButton().disabled).toBe(true);
  });

  it("voids as usual once the server can be reached", async () => {
    healthy({ sales: [recordedSale] });
    mount();
    await showRecent();

    expect(await screen.findByText("32324")).toBeDefined();
    expect(screen.queryByText(SAVED)).toBeNull();
    expect(voidButton().disabled).toBe(false);
  });
});

describe("completing a sale with no receipt number", () => {
  // The button is disabled until the cart has something in it, so every one of these has to
  // put an item in first before the receipt number is what is wrong with the form.
  async function cartWithOneItem() {
    fireEvent.focus(await screen.findByRole("combobox", { name: /add item/i }));
    // mouseDown, not click: the picker commits on mousedown so the input keeps focus.
    fireEvent.mouseDown(screen.getByText("Cement"));
  }

  it("points at the Change button, because the box is locked", async () => {
    // Offline: the server suggested nothing, so the box is empty and locked. "Enter the
    // receipt number" would be maddening advice -- there is nowhere to type yet.
    healthy();
    getReceiptNumber.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    mount();
    await cartWithOneItem();

    fireEvent.click(screen.getByRole("button", { name: /complete sale/i }));
    expect(await screen.findByText(/press change and type the receipt number/i)).toBeDefined();
  });

  it("just asks for the number once the box is open", async () => {
    healthy();
    mount();
    await waitFor(() => expect(receiptBox().value).toBe("101"));
    await cartWithOneItem();

    fireEvent.click(screen.getByRole("button", { name: /change receipt number/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Change number" }));
    await waitFor(() => expect(receiptBox().readOnly).toBe(false));
    fireEvent.change(receiptBox(), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /complete sale/i }));
    expect(await screen.findByText(/enter the receipt number from the receipt book/i)).toBeDefined();
  });
});

describe("the receipt number", () => {
  it("has a plain Change button, with no icon beside the word", async () => {
    healthy();
    mount();
    await screen.findByDisplayValue("101");
    expect(editButton().textContent).toBe("Change");
    expect(editButton().querySelector("svg")).toBeNull();
  });

  it("cannot be typed over until the cashier asks to edit it", async () => {
    healthy();
    mount();
    await waitFor(() => expect(receiptBox().value).toBe("101"));
    expect(receiptBox().readOnly).toBe(true);
  });

  it("asks first, because the server allocated the number it is showing", async () => {
    healthy();
    mount();
    await waitFor(() => expect(receiptBox().value).toBe("101"));

    fireEvent.click(editButton());
    expect(await screen.findByText(ASKS)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Change number" }));
    await waitFor(() => expect(receiptBox().readOnly).toBe(false));
    // Not cleared: the book is usually one digit away from what the server guessed.
    expect(receiptBox().value).toBe("101");
  });

  it("stays locked when the cashier backs out", async () => {
    healthy();
    mount();
    await waitFor(() => expect(receiptBox().value).toBe("101"));

    fireEvent.click(editButton());
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByText(ASKS)).toBeNull());
    expect(receiptBox().readOnly).toBe(true);
    expect(receiptBox().value).toBe("101");
  });

  it("opens without asking when the server had no number to give", async () => {
    // The till is offline: there is no allocated number to protect, and the sale cannot be
    // recorded at all unless the cashier can type what the paper says.
    healthy();
    getReceiptNumber.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    mount();
    await waitFor(() => expect(getReceiptNumber).toHaveBeenCalled());

    fireEvent.click(editButton());
    await waitFor(() => expect(receiptBox().readOnly).toBe(false));
    expect(screen.queryByText(ASKS)).toBeNull();
    expect(receiptBox().value).toBe("");
  });
});

describe("the quantity box", () => {
  async function cartWithCement() {
    fireEvent.focus(await screen.findByRole("combobox", { name: /add item/i }));
    fireEvent.mouseDown(screen.getByText("Cement"));
    return screen.findByLabelText(/^Quantity of /);
  }

  it("takes half a bag", async () => {
    healthy();
    mount();
    const qty = await cartWithCement();
    expect(qty.getAttribute("step")).toBe("0.25");

    fireEvent.change(qty, { target: { value: "0.5" } });

    // The box keeps what was typed instead of blanking it.
    expect(qty.value).toBe("0.5");
    expect(screen.queryByText(/at least/i)).toBeNull();
  });

  it("still steps by one with the plus and minus buttons", async () => {
    healthy();
    mount();
    const qty = await cartWithCement();
    fireEvent.change(qty, { target: { value: "1.5" } });

    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(qty.value).toBe("2.5");
    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity" }));
    expect(qty.value).toBe("1.5");
  });

  it("refuses a quantity between the quarters", async () => {
    healthy();
    mount();
    const qty = await cartWithCement();

    fireEvent.change(qty, { target: { value: "1.3" } });
    fireEvent.click(screen.getByRole("button", { name: /complete sale/i }));

    expect(await screen.findByText(/quarter steps/i)).toBeDefined();
  });
});

describe("the total with quarter quantities", () => {
  it("rounds each line to the centavo before adding, as the server does", async () => {
    // 0.25 x 245.30 = 61.325 per line. Summed unrounded the two lines read 122.65; the
    // server rounds each line half up (61.33) and records 122.66.
    listProducts.mockResolvedValue([
      { ...products[0], id: 1, name: "Cement", selling_price: "245.30" },
      { ...products[1], id: 2, name: "Plywood", selling_price: "245.30" }
    ]);
    listSales.mockResolvedValue({ items: [], total: 0 });
    getReceiptNumber.mockResolvedValue({ next_receipt_no: 101 });
    mount();
    for (const name of ["Cement", "Plywood"]) {
      fireEvent.focus(await screen.findByRole("combobox", { name: /add item/i }));
      fireEvent.mouseDown(screen.getByText(name));
      fireEvent.change(await screen.findByLabelText(`Quantity of ${name}`), { target: { value: "0.25" } });
    }

    expect(screen.getAllByText("₱61.33").length).toBe(2);
    expect(screen.getByText("₱122.66")).toBeDefined();
  });
});

describe("the receipt popup with quarter quantities", () => {
  it("rounds a half-centavo line up, so the printed line is the one the server records", async () => {
    // 0.75 x 245.30 = 183.975. toFixed on the double gives 183.97; the server and the cart
    // round half up to 183.98. The line must read what the server recorded.
    healthy({
      sales: [
        {
          ...recordedSale,
          total: "183.98",
          items: [{ id: 1, product_id: 1, product_name: "Cement", qty_sold: 0.75, selling_price: "245.30" }]
        }
      ]
    });
    mount();
    await showRecent();

    fireEvent.click(await screen.findByRole("button", { name: /view sale 32324/i }));

    const line = within(await screen.findByRole("dialog")).getByText("Cement").closest("li");
    expect(line.textContent).toContain("₱183.98");
  });
});

// The window is a desktop (1024px or wider) or it is not. Returns a function that moves the
// "window" across that line, the way a rotating tablet would, so a test can watch the page react.
function widthIsDesktop(matches) {
  const listeners = new Set();
  const mql = {
    matches,
    media: "",
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn)
  };
  window.matchMedia = () => mql;
  return (next) =>
    act(() => {
      mql.matches = next;
      listeners.forEach((fn) => fn());
    });
}

describe("clearing a sale", () => {
  // Clear throws away everything typed into the cart, and the button sits a short distance
  // from Complete sale, so it asks first.
  async function cartWithCement() {
    fireEvent.focus(await screen.findByRole("combobox", { name: /add item/i }));
    fireEvent.mouseDown(screen.getByText("Cement"));
    return screen.findByLabelText("Quantity of Cement");
  }

  it("asks before throwing the sale away", async () => {
    healthy();
    mount();
    await cartWithCement();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(await screen.findByText("Clear this sale?")).toBeDefined();
    // Still there until the question is answered.
    expect(screen.getByLabelText("Quantity of Cement")).toBeDefined();
  });

  it("keeps the sale when the question is dismissed", async () => {
    healthy();
    mount();
    await cartWithCement();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await screen.findByText("Clear this sale?");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByLabelText("Quantity of Cement")).toBeDefined();
  });

  it("empties the cart once confirmed", async () => {
    healthy();
    mount();
    await cartWithCement();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    fireEvent.click(await screen.findByRole("button", { name: "Clear sale" }));

    await waitFor(() => expect(screen.queryByLabelText("Quantity of Cement")).toBeNull());
  });
});

describe("the Sales screen on a desktop (1024px and wider)", () => {
  // One card laid out as a table: receipt and customer along the top, then seven empty rows to
  // pick into, the way the paper order pad has seven lines. Narrower windows keep the two-card
  // layout the tests above exercise.
  const emptyRows = () => screen.queryAllByRole("combobox", { name: /add item/i });
  const firstEmpty = () => screen.findByRole("combobox", { name: "Add item 1" });

  async function pick(name) {
    const rows = emptyRows();
    fireEvent.focus(rows[0]);
    fireEvent.mouseDown(screen.getByText(name));
    return screen.findByLabelText(`Quantity of ${name}`);
  }

  it("opens with seven empty rows", async () => {
    widthIsDesktop(true);
    healthy();
    mount();

    await firstEmpty();
    expect(emptyRows()).toHaveLength(7);
    expect(screen.getByText("Quantity")).toBeDefined();
    expect(screen.getByText("Price")).toBeDefined();
    // The narrow layout's second card does not exist here.
    expect(screen.queryByText("Current sale")).toBeNull();
  });

  it("fills a row when an item is picked, leaving the rest empty", async () => {
    widthIsDesktop(true);
    healthy();
    mount();
    await firstEmpty();

    const qty = await pick("Cement");
    fireEvent.change(qty, { target: { value: "0.5" } });

    expect(qty.value).toBe("0.5");
    expect(screen.getByText("40 bag on hand")).toBeDefined();
    expect(screen.getByRole("button", { name: "Remove Cement" })).toBeDefined();
    // Half a bag at 260.00 is 130.00, on the line and again as the total to pay.
    expect(screen.getAllByText("₱130.00")).toHaveLength(2);
    // Seven rows still, now one filled and six empty.
    expect(emptyRows()).toHaveLength(6);
  });

  it("shuts the list once an item is picked", async () => {
    // It used to stay open over the row it had just filled.
    widthIsDesktop(true);
    healthy();
    mount();
    await firstEmpty();

    await pick("Cement");

    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("adds an eighth row without grabbing the cursor or opening a list", async () => {
    // Focusing a picker opens its list, so a row that focused itself arrived with a
    // dropdown already over it.
    widthIsDesktop(true);
    healthy();
    mount();
    const before = await firstEmpty();

    fireEvent.click(screen.getByRole("button", { name: /add row/i }));

    expect(emptyRows()).toHaveLength(8);
    expect(document.activeElement).not.toBe(emptyRows()[7]);
    expect(screen.queryByRole("listbox")).toBeNull();
    // And the row that was already there is untouched.
    expect(emptyRows()[0]).toBe(before);
  });

  it("shows the price as text, not as a box anyone can type a price into", async () => {
    // Only an admin sets a price, and the server refuses a line at any other (CLAUDE.md §11).
    widthIsDesktop(true);
    healthy();
    mount();
    await firstEmpty();

    await pick("Cement");

    expect(screen.getByText("₱260.00 each")).toBeDefined();
    // The one number box on the page is the quantity.
    expect(screen.getAllByRole("spinbutton")).toHaveLength(1);
  });

  it("holds Complete sale back until there is an item", async () => {
    widthIsDesktop(true);
    healthy();
    mount();
    await firstEmpty();

    const complete = screen.getByRole("button", { name: /complete sale/i });
    expect(complete.disabled).toBe(true);

    await pick("Cement");
    expect(complete.disabled).toBe(false);
  });

  it("keeps the sale when the window crosses 1024px, in either direction", async () => {
    // The cart lives above the page, so rotating a tablet mid-sale must not lose it.
    const moveTo = widthIsDesktop(true);
    healthy();
    mount();
    await firstEmpty();
    fireEvent.change(await pick("Cement"), { target: { value: "0.5" } });

    moveTo(false);
    expect(await screen.findByText("Current sale")).toBeDefined();
    expect(screen.getByLabelText("Quantity of Cement").value).toBe("0.5");

    moveTo(true);
    expect(await screen.findByText("Quantity")).toBeDefined();
    expect(screen.getByLabelText("Quantity of Cement").value).toBe("0.5");
  });

  it("leaves the two-card layout alone below 1024px", async () => {
    widthIsDesktop(false);
    healthy();
    mount();

    await screen.findByRole("combobox", { name: /add item/i });
    expect(screen.getByText("Current sale")).toBeDefined();
    expect(screen.queryByRole("button", { name: /add row/i })).toBeNull();
  });
});

// The history is a server page. It used to ask for no limit at all, so the server sent its
// default 100 and the screen still announced the full total beside them — "Show all 407
// sales" revealed 100 and the rest were unreachable.
describe("paging the sales history", () => {
  const saleNo = (n) => ({
    ...recordedSale,
    id: n,
    receipt_no: String(n),
    created_at: `2026-10-28T09:${String(n % 60).padStart(2, "0")}:00`
  });
  // A full page, as the server would send for any page but the last.
  const pageOf = (from) => Array.from({ length: 50 }, (_, i) => saleNo(from + i));

  function loadHistory(total = 407) {
    listProducts.mockResolvedValue(products);
    getReceiptNumber.mockResolvedValue({ next_receipt_no: 1 });
    listSales.mockImplementation(({ offset = 0 } = {}) =>
      Promise.resolve({ items: pageOf(1000 + offset), total })
    );
  }

  it("asks for one page, not the whole history", async () => {
    loadHistory();
    mount();
    await showRecent();
    await screen.findByRole("navigation", { name: "sales pages" });

    expect(listSales).toHaveBeenCalledWith({ limit: 50, offset: 0, q: "" });
    expect(screen.getByText("Showing 1–50 of 407 sales")).toBeTruthy();
  });

  it("fetches the next page from the server rather than slicing what it holds", async () => {
    loadHistory();
    mount();
    await showRecent();
    await screen.findByRole("navigation", { name: "sales pages" });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    });

    expect(listSales).toHaveBeenLastCalledWith({ limit: 50, offset: 50, q: "" });
    expect(screen.getByText("Showing 51–100 of 407 sales")).toBeTruthy();
  });

  it("reaches the last sale, which a single default page never could", async () => {
    loadHistory();
    mount();
    await showRecent();
    await screen.findByRole("navigation", { name: "sales pages" });

    await act(async () => {
      fireEvent.change(screen.getByLabelText(/^Page number/), { target: { value: "9" } });
      fireEvent.click(screen.getByRole("button", { name: "Go to page" }));
    });

    // 407 sales at 50 a page is nine pages; the ninth starts at row 401.
    expect(listSales).toHaveBeenLastCalledWith({ limit: 50, offset: 400, q: "" });
    expect(screen.getByText("Showing 401–407 of 407 sales")).toBeTruthy();
  });

  it("hands the search to the server, which is where the paging is", async () => {
    loadHistory();
    mount();
    await showRecent();
    await screen.findByRole("navigation", { name: "sales pages" });

    fireEvent.change(screen.getByLabelText("Search sales"), { target: { value: "1042" } });
    // The box waits for the typing to settle rather than asking on every letter.
    expect(listSales).toHaveBeenCalledTimes(1);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });

    expect(listSales).toHaveBeenLastCalledWith({ limit: 50, offset: 0, q: "1042" });
  });

  it("goes back to page 1 for a search, since it is a different list", async () => {
    loadHistory();
    mount();
    await showRecent();
    await screen.findByRole("navigation", { name: "sales pages" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    });

    fireEvent.change(screen.getByLabelText("Search sales"), { target: { value: "cement" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });

    expect(listSales).toHaveBeenLastCalledWith({ limit: 50, offset: 0, q: "cement" });
  });

  it("keeps the search when the page is turned", async () => {
    loadHistory();
    mount();
    await showRecent();
    await screen.findByRole("navigation", { name: "sales pages" });
    fireEvent.change(screen.getByLabelText("Search sales"), { target: { value: "cement" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    });

    expect(listSales).toHaveBeenLastCalledWith({ limit: 50, offset: 50, q: "cement" });
  });

  it("says the search found nothing rather than that there are no sales", async () => {
    loadHistory();
    mount();
    await showRecent();
    await screen.findByRole("navigation", { name: "sales pages" });

    listSales.mockResolvedValue({ items: [], total: 0 });
    fireEvent.change(screen.getByLabelText("Search sales"), { target: { value: "zzz" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });

    expect(screen.getByText('No sales match "zzz".')).toBeTruthy();
  });

  it("offers no pager when every sale fits on one page", async () => {
    loadHistory(12);
    listSales.mockResolvedValue({ items: [recordedSale], total: 12 });
    mount();
    await showRecent();
    await screen.findByText(/32324/);

    expect(screen.queryByRole("navigation", { name: "sales pages" })).toBeNull();
  });
});

describe("items the shop has switched off", () => {
  it("does not offer one to the till, which the server would refuse with a 409", async () => {
    listProducts.mockResolvedValue([
      products[0],
      { ...products[1], is_active: false }
    ]);
    listSales.mockResolvedValue({ items: [], total: 0 });
    getReceiptNumber.mockResolvedValue({ next_receipt_no: 101 });
    mount();

    const picker = await screen.findByLabelText("Add item");
    fireEvent.focus(picker);
    expect(screen.getByText("Cement")).toBeTruthy();
    expect(screen.queryByText("Plywood")).toBeNull();
  });
});
