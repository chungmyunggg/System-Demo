import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createCart } from "./createCart";

function mount() {
  const { Provider, useCart } = createCart();
  return renderHook(() => useCart(), { wrapper: Provider });
}

describe("the in-progress sale or purchase", () => {
  it("keeps the items in the order they were picked", () => {
    const { result } = mount();
    act(() => result.current.addProduct(1));
    act(() => result.current.addProduct(2));
    act(() => result.current.addProduct(3));
    expect(result.current.lines.map((l) => l.product_id)).toEqual([1, 2, 3]);
  });

  it("bumps the quantity instead of adding the same item twice", () => {
    const { result } = mount();
    act(() => result.current.addProduct(1));
    act(() => result.current.addProduct(1));
    expect(result.current.lines).toHaveLength(1);
    expect(result.current.lines[0].qty).toBe(2);
  });

  it("keeps an item in place when it is scanned again", () => {
    // Re-scanning must not move the line: the cashier is reading a list they have
    // already started checking.
    const { result } = mount();
    act(() => result.current.addProduct(1));
    act(() => result.current.addProduct(2));
    act(() => result.current.addProduct(1));
    expect(result.current.lines.map((l) => l.product_id)).toEqual([1, 2]);
  });

  it("refuses to go past the stock on hand and says so", () => {
    const { result } = mount();
    let outcome;
    act(() => result.current.addProduct(1, 1));
    act(() => {
      outcome = result.current.addProduct(1, 1);
    });
    expect(outcome).toBe("max");
    expect(result.current.lines[0].qty).toBe(1);
  });

  it("answers straight away, without waiting for a re-render", () => {
    // addProduct is read synchronously by the caller ("added" or "max"), so it cannot
    // depend on state that has not been applied yet.
    const { result } = mount();
    let first;
    act(() => {
      first = result.current.addProduct(1, 2);
    });
    expect(first).toBe("added");
  });

  it("seeds a new line with the price it was given", () => {
    const { result } = mount();
    act(() => result.current.addProduct(1, Infinity, "245.00"));
    expect(result.current.lines[0].price).toBe("245.00");
  });

  it("changes the quantity and price of one line only", () => {
    const { result } = mount();
    act(() => result.current.addProduct(1, Infinity, "10.00"));
    act(() => result.current.addProduct(2, Infinity, "20.00"));
    act(() => result.current.setQty(1, 7));
    act(() => result.current.setPrice(1, "11.50"));
    const byId = Object.fromEntries(result.current.lines.map((l) => [l.product_id, l]));
    expect(byId[1]).toMatchObject({ qty: 7, price: "11.50" });
    expect(byId[2]).toMatchObject({ qty: 1, price: "20.00" });
  });

  it("removes one line and clears them all", () => {
    const { result } = mount();
    act(() => result.current.addProduct(1));
    act(() => result.current.addProduct(2));
    act(() => result.current.remove(1));
    expect(result.current.lines.map((l) => l.product_id)).toEqual([2]);
    act(() => result.current.clear());
    expect(result.current.lines).toEqual([]);
  });

  it("gives a sale and a purchase separate carts", () => {
    // Purchases and Sales each call createCart() once; one must not see the other's lines.
    const sale = mount();
    const purchase = mount();
    act(() => sale.result.current.addProduct(1));
    expect(purchase.result.current.lines).toEqual([]);
  });
});
