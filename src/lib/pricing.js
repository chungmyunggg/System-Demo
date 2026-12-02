// Selling price of a product, as the Sales screen sees it.
//
// Only an admin sets a price, and the server refuses a sale line at any other price. So there
// are two cases:
//   - the field is null / ""    -> "none": no price has been set, the item cannot be sold
//   - the field has a value     -> "auto": fill it in, read-only
export function priceInfo(product) {
  const value = product.selling_price;
  if (value === null || value === undefined || value === "") return { mode: "none" };
  return { mode: "auto", value: String(value) };
}
