import { useId, useRef, useState } from "react";
import { priceInfo } from "../lib/pricing";
import { byRecency } from "../lib/products";
import { formatPeso, formatProductCode } from "../lib/format";
import { cn } from "@/lib/utils";
import { FloatingList } from "./ui/floating-list";

const MAX_RESULTS = 8;

// Sales defaults: why an item cannot be picked (or null if it can), and the right-hand note.
function salesBlockedReason(product) {
  if (product.stock_qty <= 0) return "Out of stock";
  if (priceInfo(product).mode === "none") return "No price set";
  return null;
}
function stockNote(product) {
  const stock = `${product.stock_qty} in stock`;
  const price = priceInfo(product);
  return price.mode === "auto" ? `${formatPeso(price.value)} · ${stock}` : stock;
}

// Type-to-search item picker for the Sales screen. Clicking a result (or Enter) adds it to the
// current sale straight away. Matches name, category and the product's own code.
// Purchases reuse it with their own `blockedReason` (none) and `note`.
export default function SalesItemPicker({
  id,
  products,
  onPick,
  // Several of these can share a screen (the Sales table has a row of empty ones), so each
  // needs its own name. A screen with one labelled box leaves this out.
  ariaLabel,
  // Extra classes for the box itself, so a picker sitting in a table row can be quiet
  // until it is used instead of drawing a filled rectangle on every empty line.
  inputClassName,
  blockedReason = salesBlockedReason,
  note = stockNote,
  hint = "Select an item"
}) {
  const listId = useId();
  const anchorRef = useRef(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // Filtered on every keystroke, not debounced: Enter must pick from what the cashier sees.
  const needle = text.trim().toLowerCase();
  // The padded form, so both "046" and "46" find item 046 — the same rule the Inventory
  // search box uses.
  const typedCode = formatProductCode(needle);
  const results = (
    needle
      ? products.filter(
          (p) =>
            `${p.name} ${p.category}`.toLowerCase().includes(needle) ||
            formatProductCode(p.product_code).includes(needle)
        )
      : products
  )
    .slice()
    // The code typed in full wins the top row. Codes match on any part, so "46" also finds
    // 460, and by name alone the item actually asked for could fall past the eighth row
    // while Enter rang up the wrong one.
    //
    // Everything else is offered most recently handled first (byRecency), which is what
    // makes an empty box useful: only eight rows fit, and the eight the shop has been
    // selling, buying or writing off lately beat the eight nearest the top of the alphabet.
    .sort((a, b) => {
      const exact = (p) => formatProductCode(p.product_code) === typedCode;
      if (exact(a) !== exact(b)) return exact(a) ? -1 : 1;
      return byRecency(a, b);
    })
    .slice(0, MAX_RESULTS);

  const pickable = (i) => results[i] && !blockedReason(results[i]);
  // The highlighted row, falling back to the first row that can be picked (so Enter always adds
  // the top match, even when the first result is out of stock or unpriced).
  const current = pickable(active) ? active : results.findIndex((_, i) => pickable(i));

  function move(step) {
    setOpen(true);
    let next = current < 0 ? 0 : current;
    for (let n = 0; n < results.length; n++) {
      next = (next + step + results.length) % results.length;
      if (pickable(next)) return setActive(next);
    }
  }

  function pick(product) {
    if (blockedReason(product)) return;
    onPick(product);
    setText("");
    setActive(0);
    // Shut the list on the way out. Picking keeps focus in the box (the result rows use
    // mousedown so blur never fires), which used to leave the whole list hanging open over
    // the row that had just been filled.
    setOpen(false);
  }

  function handleKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Enter") {
      // Never let Enter submit the sale form from here.
      e.preventDefault();
      if (open && current >= 0) pick(results[current]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div ref={anchorRef} className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && current >= 0 ? `${listId}-${current}` : undefined}
        autoComplete="off"
        placeholder={hint}
        value={text}
        onFocus={() => setOpen(true)}
        // Tapping an already-focused box fires no focus event, so without this the list
        // could not be reopened after a pick: picking keeps focus, and on a phone the next
        // tap did nothing at all.
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          "h-11 w-full rounded-sm bg-fill px-3 text-body text-label placeholder:text-label-2",
          inputClassName
        )}
      />
      {open && (
        <FloatingList anchorRef={anchorRef} maxHeight={288} id={listId} role="listbox">
          {results.length === 0 ? (
            <li className="flex h-11 items-center px-3 text-callout text-label-2">No matching items</li>
          ) : (
            results.map((p, i) => {
              const blocked = blockedReason(p);
              return (
                <li
                  key={p.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  aria-disabled={blocked ? "true" : undefined}
                  // mousedown (not click) so the input keeps focus and blur doesn't close the list first
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(p);
                  }}
                  onMouseEnter={() => !blocked && setActive(i)}
                  // A grid, so the name has the whole first row to itself: beside the price it was cut to
                  // about ten characters on a phone (and "Portland Cement 40kg" on a desktop, where the
                  // card is narrow too), so "Common Nail 2in" read the same as "Common Nail 3in".
                  className={cn(
                    "grid min-h-11 select-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-sm px-3 py-1.5",
                    blocked ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                    !blocked && i === current && "bg-fill"
                  )}
                >
                  <span className="col-span-2 block truncate text-body">{p.name}</span>
                  <span className="block truncate text-footnote text-label-2">
                    {formatProductCode(p.product_code)} · {p.category} · {p.unit}
                  </span>
                  <span className={cn("tabular text-footnote", blocked ? "text-danger-text" : "text-label-2")}>
                    {blocked ?? note(p)}
                  </span>
                </li>
              );
            })
          )}
        </FloatingList>
      )}
    </div>
  );
}
