import { createCart } from "./createCart";

// The in-progress sale. A sale line's price always comes from the product's selling price.
const { Provider, useCart } = createCart();

export const SaleCartProvider = Provider;
export const useSaleCart = useCart;
