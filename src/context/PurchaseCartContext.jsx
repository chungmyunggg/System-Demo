import { createCart } from "./createCart";

// The in-progress purchase. A line's `price` is the unit cost, seeded from the product's cost.
const { Provider, useCart } = createCart();

export const PurchaseCartProvider = Provider;
export const usePurchaseCart = useCart;
