import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SalesItemPicker from "./SalesItemPicker";

// Cleanup is not automatic here: vitest runs without globals, so RTL never registers its own
// afterEach (see vitest.config.js).
afterEach(cleanup);

const products = [
  { id: 1, name: "Cement", product_code: 46, category: "Cement", unit: "bag", stock_qty: 40, selling_price: "260.00" },
  { id: 2, name: "Plywood", product_code: 2, category: "Wood", unit: "sheet", stock_qty: 12, selling_price: "540.00" }
];

function mount(extra) {
  return render(<SalesItemPicker products={products} onPick={() => {}} {...extra} />);
}

describe("the item search", () => {
  it("takes no focus on arrival, so the list stays shut until it is pressed", () => {
    // `autoFocus` is passed on purpose although the component no longer takes it: the box
    // focusing itself on load is what used to open this list over the Sales screen before
    // anyone had clicked, and Enter then added the first item in the list to the sale.
    mount({ autoFocus: true });
    expect(document.activeElement).not.toBe(screen.getByRole("combobox"));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("opens the list once the box is pressed", () => {
    mount();
    fireEvent.focus(screen.getByRole("combobox"));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toHaveLength(2);
  });
});

describe("picking an item", () => {
  it("shuts the list, so it is not left hanging over the row just filled", () => {
    mount();
    fireEvent.focus(screen.getByRole("combobox"));
    expect(screen.getAllByRole("option")).toHaveLength(2);

    fireEvent.mouseDown(screen.getByText("Cement"));

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });

  it("opens again on the next keystroke, so a second item can follow", () => {
    mount();
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.mouseDown(screen.getByText("Cement"));

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "ply" } });

    expect(screen.getAllByRole("option").map((o) => o.textContent.trim())).toHaveLength(1);
  });
});

describe("picking again", () => {
  it("reopens the list when the box is tapped after a pick", () => {
    // Picking keeps focus, so a second tap fires no focus event. Without an explicit click
    // handler the list stayed shut and a phone user could not add a second item at all.
    mount();
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.mouseDown(screen.getByText("Cement"));
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.click(screen.getByRole("combobox"));

    expect(screen.getAllByRole("option")).toHaveLength(2);
  });
});

describe("searching by product code", () => {
  const search = (value) => {
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value } });
    return screen.queryAllByRole("option").map((o) => o.textContent);
  };

  it("finds an item by its padded code", () => {
    mount();
    expect(search("046")).toEqual([expect.stringContaining("Cement")]);
  });

  it("finds an item by the code typed without its leading zeros", () => {
    // The shop writes 046 on the shelf but a cashier in a hurry types 46.
    mount();
    expect(search("46")).toEqual([expect.stringContaining("Cement")]);
  });

  it("shows the code on the row, so the right item can be confirmed before Enter", () => {
    mount();
    expect(search("046")[0]).toContain("046");
  });

  it("puts an exact code match first, so Enter adds the item whose code was typed", () => {
    // 46 is a substring of 460, and "Angle Bar" sorts before "Zinc Sheet", so without the
    // exact-match rule Enter would ring up the wrong product.
    const onPick = vi.fn();
    const coded = [
      { id: 1, name: "Zinc Sheet", product_code: 46, category: "Roofing", unit: "sheet", stock_qty: 9, selling_price: "310.00" },
      { id: 2, name: "Angle Bar", product_code: 460, category: "Steel", unit: "pc", stock_qty: 30, selling_price: "150.00" }
    ];
    render(<SalesItemPicker products={coded} onPick={onPick} />);

    expect(search("46")[0]).toContain("Zinc Sheet");

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ product_code: 46 }));
  });
});

describe("the order items are offered in", () => {
  // Dated, unlike the fixture above: these tests are about the order, so every row needs a
  // date. An undated list still falls back to name order, which is what the tests above read.
  //
  // Recency here is the reverse of the alphabet on purpose. Ordered by name these read
  // Angle Bar, Cement, Zinc Sheet, so a test whose expectation matched that would pass
  // against the old name-only sort and prove nothing.
  const dated = [
    { id: 1, name: "Angle Bar", product_code: 1, category: "Steel", unit: "pc", stock_qty: 30, selling_price: "150.00", created_at: "2026-01-04T08:00:00", last_recorded_at: "2026-06-02T10:00:00" },
    { id: 2, name: "Cement", product_code: 2, category: "Cement", unit: "bag", stock_qty: 40, selling_price: "260.00", created_at: "2026-01-05T08:00:00", last_recorded_at: "2026-11-20T09:00:00" },
    { id: 3, name: "Zinc Sheet", product_code: 3, category: "Roofing", unit: "sheet", stock_qty: 9, selling_price: "310.00", created_at: "2026-01-06T08:00:00", last_recorded_at: "2026-11-28T16:00:00" }
  ];
  const recent = ["Zinc Sheet", "Cement", "Angle Bar"];
  const names = () => screen.getAllByRole("option").map((o) => o.textContent.match(/^[A-Za-z ]+/)[0].trim());

  it("offers the most recently handled item first when nothing has been typed", () => {
    // The whole point: an empty box used to show the alphabet from the top, so a cashier
    // had to type the name of the one item the shop sells all day.
    render(<SalesItemPicker products={dated} onPick={() => {}} />);
    fireEvent.focus(screen.getByRole("combobox"));

    expect(names()).toEqual(recent);
  });

  it("keeps the recent item first among the matches for a search", () => {
    render(<SalesItemPicker products={dated} onPick={() => {}} />);
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "e" } });

    expect(names()).toEqual(recent);
  });

  it("still puts an exact code match first, however long ago it was handled", () => {
    // Recency must not outrank the code a cashier typed in full: the code is an instruction,
    // not a hint. Angle Bar's own code is 001 and it is the stalest item in the list.
    render(<SalesItemPicker products={dated} onPick={() => {}} />);
    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "001" } });

    expect(names()[0]).toBe("Angle Bar");
  });
});
