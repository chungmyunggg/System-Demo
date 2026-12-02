import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

// An in-progress transaction (a sale or a purchase). Nothing here is saved to the server until
// the cashier completes it. A line only keeps what was chosen: product id, quantity, and a price
// string. Names and stock are read live from the products list, so the cart never shows stale
// product data.
export function createCart() {
  const Context = createContext(null);

  function Provider({ children }) {
    const [lines, setLines] = useState([]); // [{ product_id: number, qty: number, price: string }]
    // Mirror of `lines`, so addProduct can answer synchronously ("added" or "max").
    const linesRef = useRef(lines);

    const update = useCallback((next) => {
      linesRef.current = next;
      setLines(next);
    }, []);

    // `max` caps the quantity (stock for a sale; none for a purchase). `price` seeds a new line.
    const addProduct = useCallback(
      (productId, max = Infinity, price = "") => {
        const current = linesRef.current;
        const existing = current.find((l) => l.product_id === productId);
        if (!existing) {
          // Appended, not prepended: the rows read as the order the cashier picked them in,
          // which is the order they are reading off the counter.
          update([...current, { product_id: productId, qty: 1, price }]);
          return "added";
        }
        if (existing.qty + 1 > max) return "max";
        update(current.map((l) => (l.product_id === productId ? { ...l, qty: l.qty + 1 } : l)));
        return "added";
      },
      [update]
    );

    const patch = useCallback(
      (productId, fields) => {
        update(linesRef.current.map((l) => (l.product_id === productId ? { ...l, ...fields } : l)));
      },
      [update]
    );

    const setQty = useCallback((productId, qty) => patch(productId, { qty }), [patch]);
    const setPrice = useCallback((productId, price) => patch(productId, { price }), [patch]);
    const remove = useCallback(
      (productId) => update(linesRef.current.filter((l) => l.product_id !== productId)),
      [update]
    );
    const clear = useCallback(() => update([]), [update]);

    const value = useMemo(
      () => ({ lines, addProduct, setQty, setPrice, remove, clear }),
      [lines, addProduct, setQty, setPrice, remove, clear]
    );

    return <Context.Provider value={value}>{children}</Context.Provider>;
  }

  function useCart() {
    const ctx = useContext(Context);
    if (!ctx) throw new Error("useCart must be used inside its cart provider");
    return ctx;
  }

  return { Provider, useCart };
}
