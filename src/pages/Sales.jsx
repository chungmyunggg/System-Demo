import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { voidedToast } from "../lib/voidToast";
import { CircleAlert, CloudOff, Minus, Plus, Receipt, ShoppingCart, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime, formatPeso } from "../lib/format";
import { isStocked } from "../lib/products";
import { priceInfo } from "../lib/pricing";
import { QUARTER, isQuarterStep } from "../lib/quantity";
import { useAuth } from "../context/AuthContext";
import { recordedBy } from "../lib/userLabel";
import { useSaleCart } from "../context/SaleCartContext";
import { useSaleQueue } from "../hooks/useSaleQueue";
import PageHeader from "../components/PageHeader";
import IconTile from "../components/IconTile";
import ConfirmDialog from "../components/ConfirmDialog";
import RecentRow from "../components/RecentRow";
import { EmptyState, LoadError } from "../components/StateMessage";
import SalesItemPicker from "../components/SalesItemPicker";
import SaleQueueBanner from "../components/SaleQueueBanner";
import TransactionDetails from "../components/TransactionDetails";
import Pager, { pageRequest } from "../components/Pager";
import ListSearch from "../components/ListSearch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/useMediaQuery";

// Money is handled in whole centavos so totals never pick up float error.
const RECEIPT_DIGITS = 5; // receipt numbers are digits only, at most this many
const toCents = (price) => Math.round(Number(price) * 100);
// The desktop table's columns: item, quantity, price, and a slot for the remove button.
const SALE_ROW = "grid grid-cols-[minmax(0,1fr)_11rem_9rem_2.5rem] items-center gap-3";
// The table starts with this many empty rows, the way the paper order pad does. Add More
// Item adds one more; rows never drop below the number of items already in the sale.
const DEFAULT_ROWS = 7;

// A cart line joined to the product it names, with the price the sale will charge.
// `mode` comes from priceInfo: "auto" uses the product's selling_price, "none" means the item
// has no price and cannot be sold, and "missing" means the product is no longer in the list.
function resolveLine(line, products) {
  const product = products.find((p) => p.id === line.product_id);
  if (!product) {
    return {
      ...line,
      product: null,
      mode: "missing",
      price: "",
      complete: false,
      problem: "This item is no longer in Inventory. Remove it.",
      problemField: ""
    };
  }
  const info = priceInfo(product);
  const price = info.mode === "auto" ? info.value : "";
  // Named rather than a bare boolean, so the line itself can say what is wrong with it.
  let problem = "";
  let problemField = ""; // the quantity is the only box here, so only it can be marked
  if (price === "" || Number(price) < 0) {
    problem = "No selling price set. An admin sets one in Inventory.";
  } else if (!isQuarterStep(line.qty) || line.qty < QUARTER) {
    problem = "At least ¼, in quarter steps.";
    problemField = "qty";
  } else if (line.qty > product.stock_qty) {
    problem = `Only ${product.stock_qty} ${product.unit} on hand.`;
    problemField = "qty";
  }
  return { ...line, product, mode: info.mode, price, problem, problemField, complete: problem === "" };
}

export default function Sales() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const cart = useSaleCart();
  // 1024px is where the page used to go to two columns; from there up it is one card laid out as a table.
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  // One half of the screen at a time, as Returns switches between customer and supplier.
  // Both at once meant scrolling past a whole sale form to reach the history.
  const [view, setView] = useState("new");
  const [rowCount, setRowCount] = useState(DEFAULT_ROWS);

  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [salesTotal, setSalesTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [productsError, setProductsError] = useState(""); // the item list alone failed: shown beside the picker

  // What will be recorded. The server's suggestion seeds it, but the receipt book has
  // the last word: its numbers are printed before anyone writes on them, so when the two
  // disagree the cashier types what the paper says.
  const queue = useSaleQueue();
  const [receiptNo, setReceiptNo] = useState("");
  // The server's next automatic receipt number; null when the endpoint cannot be reached.
  const [nextReceipt, setNextReceipt] = useState(null);
  // Offline, the worker serves the item list it saved, so the picker still works — but the
  // stock on it is as old as that copy, and another till may have sold the same goods.
  const [offline, setOffline] = useState(!navigator.onLine);
  // The box is read-only until the cashier asks for it, so a stray keystroke cannot change a
  // number the void ledger will be read against.
  const [receiptUnlocked, setReceiptUnlocked] = useState(false);
  const [confirmingReceiptEdit, setConfirmingReceiptEdit] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false); // form checked, awaiting the confirm popup
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [formError, setFormError] = useState("");
  // What is wrong with one field, shown beside it. A cart line is keyed `line:<product_id>`,
  // so the message lands on the line it is about rather than at the foot of the form.
  const [fieldErrors, setFieldErrors] = useState({});
  const [voiding, setVoiding] = useState(null); // sale awaiting void confirmation
  const [viewing, setViewing] = useState(null); // sale whose details popup is open
  // Which page of the history is on screen. The server sends one page at a time, so this
  // is a request parameter, not a slice of something already held.
  const [salesPage, setSalesPage] = useState(1);
  // What the history is narrowed to. The server does the searching, because it does the
  // paging: a filter in the browser would only ever see the page on screen.
  const [salesSearch, setSalesSearch] = useState("");
  // Sales voided in this visit. The server hides voided rows, so they are kept here, greyed
  // out, until the person leaves the page: proof that the void went through.
  const [voidedHere, setVoidedHere] = useState([]);

  // 401 anywhere means the session is gone: send the user back to login.
  function handleApiError(err, fallback) {
    if (err instanceof ApiError && err.status === 401) {
      logout();
      navigate("/login");
      return null;
    }
    // detail is a readable sentence for our own errors; a 422 detail is a list, so use the fallback.
    if (err instanceof ApiError && typeof err.detail === "string") return err.detail;
    return fallback;
  }

  // A suggestion only: the number on the saved sale is the real one. Any failure means "type it".
  async function loadNextReceipt() {
    try {
      const r = await api.getReceiptNumber();
      setNextReceipt(r.next_receipt_no);
      // Only into an empty box: the cashier may already have typed the number off the
      // paper while this was still in flight, and that is the one that counts.
      if (r.next_receipt_no !== null) {
        setReceiptNo((typed) => (typed === "" ? String(r.next_receipt_no) : typed));
      }
    } catch {
      setNextReceipt(null);
    }
  }

  // Settled rather than all-or-nothing: the two lists are independent, and a sales history
  // the server cannot produce used to take the products down with it, leaving the item
  // picker empty as though the shop stocked nothing.
  async function load() {
    setLoading(true);
    setLoadError("");
    setProductsError("");
    const [p, s] = await Promise.allSettled([
      api.listProducts(),
      api.listSales({ ...pageRequest(salesPage), q: salesSearch }),
      loadNextReceipt()
    ]);
    if (p.status === "fulfilled") setProducts(p.value);
    if (s.status === "fulfilled") {
      setSales(s.value.items);
      setSalesTotal(s.value.total);
    }
    // Each failure is reported where its own list is: the picker for the items, the history
    // section for the sales. One message for both put "couldn't load sales" under a history
    // that had loaded fine, and left the empty picker with nothing beside it.
    if (p.status === "rejected") {
      const message = handleApiError(p.reason, "");
      if (message !== null) setProductsError(`Couldn't load the item list. ${message}`.trim());
    }
    if (s.status === "rejected") {
      const message = handleApiError(s.reason, "Couldn't load sales.");
      if (message) setLoadError(message);
    }
    setLoading(false);
  }

  // Refetch both lists after a write so displayed stock and the sales list match the server.
  async function refresh() {
    const [p, s] = await Promise.allSettled([
      api.listProducts(),
      api.listSales({ ...pageRequest(salesPage), q: salesSearch })
    ]);
    if (p.status === "fulfilled") setProducts(p.value);
    if (s.status === "fulfilled") {
      setSales(s.value.items);
      setSalesTotal(s.value.total);
    }
    const reason = p.reason ?? s.reason;
    if (reason) handleApiError(reason, "");
  }

  // Both the pager and the search come through here: a search is a different list, so it
  // starts at page 1, and turning the page keeps the term it was found with.
  async function loadHistory(page, q) {
    setSalesPage(page);
    setSalesSearch(q);
    setLoading(true);
    setLoadError("");
    try {
      const result = await api.listSales({ ...pageRequest(page), q });
      setSales(result.items);
      setSalesTotal(result.total);
    } catch (err) {
      const message = handleApiError(err, "Couldn't load sales.");
      if (message) setLoadError(message);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);


  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Sales voided in this visit are merged in wherever the reader is: the server stops
  // sending them the moment they are voided, and dropping them off the page would take away
  // the only proof the void went through.
  const visibleSales = [...sales, ...voidedHere].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );
  const isVoidedHere = (s) => voidedHere.some((v) => v.id === s.id);
  const lines = cart.lines.map((l) => resolveLine(l, products));
  // Only what the shop still stocks can be picked. The full list stays for resolveLine,
  // so a line already in the cart keeps its name if the item is switched off meanwhile.
  const stocked = products.filter(isStocked);
  // Each line is rounded to whole centavos before summing, as the server does: a quarter
  // quantity can make a line a half-centavo, and summing those unrounded drifts from the receipt.
  const totalCents = lines.reduce((sum, l) => (l.complete ? sum + Math.round(toCents(l.price) * l.qty) : sum), 0);
  const totalUnits = lines.reduce((sum, l) => sum + (Number.isFinite(l.qty) ? l.qty : 0), 0);
  // Empty rows below the items already picked. Clearing the sale leaves the rows that were
  // added, so a long order does not shrink back to seven under the cashier.
  const blankRows = Math.max(rowCount, lines.length) - lines.length;
  // Nothing can be sold at all (a fresh database): say so, the picker alone gives no reason.
  const nonePriced = stocked.length > 0 && stocked.every((p) => priceInfo(p).mode === "none");

  function handlePick(product) {
    setFormError("");
    if (cart.addProduct(product.id, product.stock_qty) === "max") {
      toast(`Only ${product.stock_qty} ${product.unit} of ${product.name} in stock`);
    }
  }

  function setQty(line, next) {
    setFormError("");
    clearField(`line:${line.product_id}`);
    const max = line.product ? line.product.stock_qty : next;
    if (Number.isFinite(next) && next > max) {
      toast(`Only ${max} ${line.product.unit} of ${line.product.name} in stock`);
      cart.setQty(line.product_id, max);
      return;
    }
    cart.setQty(line.product_id, next);
  }

  function addRow() {
    // No focus: focusing a picker opens its list, so the new row would arrive with a
    // dropdown already over it. The cashier clicks the row they want.
    setRowCount(Math.max(rowCount, lines.length) + 1);
  }

  function clearField(name) {
    setFieldErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }

  function unlockReceipt() {
    setConfirmingReceiptEdit(false);
    setReceiptUnlocked(true);
    const box = document.getElementById("receipt-no");
    box?.focus();
    box?.select();
  }

  // A number the server allocated is worth a question before it is written over. An empty box
  // means the server gave none — there is nothing to protect, and nothing can be sold until
  // the cashier types what the paper says — so Change just opens it.
  function startReceiptEdit() {
    if (nextReceipt === null) unlockReceipt();
    else setConfirmingReceiptEdit(true);
  }

  function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    const receipt = receiptNo.trim();
    // Collected together, not one at a time, so a form with two problems says both at once.
    // "Add at least one item" is not among them: Complete sale is disabled until there is one.
    const problems = {};
    // While the box is locked there is nowhere to type, so asking for the number is no help:
    // name the button that opens it. Offline is where this lands, the server having had no
    // number to suggest.
    if (!receipt) {
      problems.receipt = receiptUnlocked
        ? "Enter the receipt number from the receipt book."
        : "Press Change and type the receipt number from the paper.";
    }
    for (const l of lines) {
      if (l.problem) problems[`line:${l.product_id}`] = l.problem;
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;

    setConfirming(true);
  }

  async function submit() {
    setConfirming(false);
    setSubmitting(true);
    try {
      // Left out when it still matches the server's suggestion: the server then
      // allocates under its counter lock, which is what stops two tills choosing the
      // same number. Sent as typed once the cashier has corrected it to match the book.
      const typed = receiptNo.trim();
      const corrected = typed !== (nextReceipt === null ? "" : String(nextReceipt));
      const sale = await api.createSale({
        ...(corrected && { receipt_no: typed }),
        // Minted here, once, and sent again unchanged if this sale is queued and replayed.
        // It is how the server tells a replay from a real second sale of the same items.
        client_ref: crypto.randomUUID(),
        customer_name: customerName.trim() || null,
        items: lines.map((l) => ({
          product_id: l.product_id,
          qty_sold: l.qty,
          selling_price: (toCents(l.price) / 100).toFixed(2)
        }))
      });
      if (sale?.queued) {
        // The service worker is holding it: there was no signal. Saying "recorded" here
        // would be a lie, and the cashier is the one holding the paper receipt.
        toast(`Sale ${typed} saved on this device. It will send when you are back online.`);
        queue.refresh();
      } else {
        toast(`Sale ${sale.receipt_no ?? typed} recorded`);
      }
      setReceiptNo("");
      setReceiptUnlocked(false);
      setCustomerName("");
      setFieldErrors({});
      cart.clear();
      await Promise.all([refresh(), nextReceipt !== null ? loadNextReceipt() : null]);
      // Ready for the next customer: the search box, not the button that was just pressed.
      document.getElementById("item-search")?.focus();
    } catch (err) {
      const message = handleApiError(err, "Couldn't record the sale. Check the details and try again.");
      if (message) setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoid(sale) {
    setVoiding(null);
    try {
      await api.voidSale(sale.id);
      voidedToast(`Sale ${sale.receipt_no} voided`, { isAdmin: user?.role === "admin", navigate, group: "sales" });
      setVoidedHere((prev) => [sale, ...prev]);
      await refresh();
    } catch (err) {
      const message = handleApiError(err, "Couldn't void the sale. Try again.");
      if (message) toast(message);
      // A 409 means someone already voided it: the list is stale, so reload it.
      if (err instanceof ApiError && err.status === 409) await refresh();
    }
  }

  function clearSale() {
    setConfirmingClear(false);
    setFormError("");
    setFieldErrors({});
    cart.clear();
  }

  // Pieces both layouts show, written once. Only one layout is rendered at a time, so every id and
  // accessible name below still exists once on the page.
  const receiptField = (
    <div className="space-y-1.5">
      <Label htmlFor="receipt-no">Receipt No.</Label>
      <div className="relative">
        <Input
          id="receipt-no"
          value={receiptNo}
          readOnly={!receiptUnlocked}
          onChange={(e) => {
            setFormError("");
            clearField("receipt");
            setReceiptNo(e.target.value.replace(/\D/g, "").slice(0, RECEIPT_DIGITS));
          }}
          maxLength={RECEIPT_DIGITS}
          inputMode="numeric"
          placeholder="00123"
          className="tabular pr-20 font-mono"
          autoComplete="off"
          aria-invalid={fieldErrors.receipt ? "true" : undefined}
        />
        {!receiptUnlocked && (
          <Button
            type="button"
            variant="tertiary"
            size="dense"
            onClick={startReceiptEdit}
            aria-label="Change receipt number"
            className="absolute right-1 top-1/2 -translate-y-1/2"
          >
            Change
          </Button>
        )}
      </div>
      <FieldError>{fieldErrors.receipt}</FieldError>
    </div>
  );

  const customerField = (
    <div className="space-y-1.5">
      <Label htmlFor="customer-name">Customer name (optional)</Label>
      <Input
        id="customer-name"
        value={customerName}
        onChange={(e) => setCustomerName(e.target.value)}
        maxLength={100}
        placeholder="Walk-in"
        autoComplete="off"
      />
    </div>
  );

  const productsErrorNote = productsError && (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote text-danger-text">
      <span className="flex items-start gap-1.5">
        <CircleAlert size={14} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
        {productsError}
      </span>
      <Button type="button" variant="tertiary" size="dense" onClick={load}>
        Try again
      </Button>
    </div>
  );

  const offlineNote = offline && (
    <p role="status" className="flex items-start gap-2 text-footnote text-warning-text">
      <CloudOff size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
      Offline. This list was saved on this device, so stock may have changed. Sales are
      kept here and sent when you are back online.
    </p>
  );

  const priceNotes = (
    <>
      {nonePriced && (
        <p role="status" className="flex items-start gap-2 rounded-md bg-fill p-3 text-footnote text-label">
          <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0 text-danger-text" aria-hidden="true" />
          {user?.role === "admin"
            ? "No product has a selling price yet, so nothing can be sold. Set prices in Inventory first."
            : "No product has a selling price yet, so nothing can be sold. Ask an admin to set prices in Inventory."}
        </p>
      )}
    </>
  );

  // A line's quantity controls and its money, shared by both layouts' rows. The plus and minus step
  // by one; the box between them is where a quarter or a half is typed.
  const quantityControl = (l) => (
    <>
      <Button
        type="button"
        variant="secondary"
        size="icon"
        className="size-9"
        onClick={() => setQty(l, Math.max(QUARTER, (Number.isFinite(l.qty) ? l.qty : QUARTER) - 1))}
        disabled={!(l.qty > QUARTER)}
        aria-label="Decrease quantity"
      >
        <Minus size={18} strokeWidth={1.75} />
      </Button>
      <Input
        type="number"
        step="0.25"
        min="0.25"
        max={l.product ? l.product.stock_qty : undefined}
        inputMode="decimal"
        value={Number.isFinite(l.qty) ? l.qty : ""}
        onChange={(e) => setQty(l, e.target.value === "" ? NaN : Number(e.target.value))}
        className="tabular no-stepper h-9 w-20 min-w-0 px-2 text-center"
        aria-label={`Quantity of ${l.product ? l.product.name : "item"}`}
        aria-invalid={fieldErrors[`line:${l.product_id}`] && l.problemField === "qty" ? "true" : undefined}
      />
      <Button
        type="button"
        variant="secondary"
        size="icon"
        className="size-9"
        onClick={() => setQty(l, (Number.isFinite(l.qty) ? l.qty : 0) + 1)}
        aria-label="Increase quantity"
      >
        <Plus size={18} strokeWidth={1.75} />
      </Button>
    </>
  );

  const lineMoney = (l) => (
    <>
      <p className="tabular text-body text-label">
        {l.complete ? formatPeso(Math.round(toCents(l.price) * l.qty) / 100) : "—"}
      </p>
      {l.mode === "auto" ? (
        <p className="tabular text-footnote text-label-2">{formatPeso(l.price)} each</p>
      ) : (
        <p className="text-footnote text-danger-text">No price set</p>
      )}
    </>
  );

  return (
    <div>
      <PageHeader
        title="Sales"
        description="Record and manage sales transactions"
        icon={ShoppingCart}
        tone="success"
      />

      <SaleQueueBanner waiting={queue.waiting} rejected={queue.rejected} onDismiss={queue.dismiss} />

      <Tabs value={view} onValueChange={setView} className="mb-4 overflow-x-auto">
        <TabsList aria-label="Sales view">
          <TabsTrigger value="new">New sale</TabsTrigger>
          <TabsTrigger value="recent">Sales history</TabsTrigger>
        </TabsList>
      </Tabs>

      {view === "new" &&
        (isDesktop ? (
          // 1024px and wider: one card, laid out as a table. The narrow layout below is the original.
          <form onSubmit={handleSubmit} noValidate>
            <section className="space-y-5 rounded-lg bg-surface p-5">
              <div className="grid max-w-2xl grid-cols-2 items-start gap-3">
                {receiptField}
                {customerField}
              </div>

              <div className="space-y-2">
                <div className={SALE_ROW}>
                  <span className="text-callout text-label-2">Item</span>
                  <span className="text-center text-callout text-label-2">Quantity</span>
                  <span className="text-right text-callout text-label-2">Price</span>
                  <span aria-hidden="true" />
                </div>

                {/* No inner scroller: Add More Item makes the card taller, and the page scrolls
                    as one. A box that scrolled inside a page that also scrolled was two scrollbars. */}
                <ul>
                  {lines.map((l) => (
                    <li key={l.product_id}>
                      <div className={cn(SALE_ROW, "py-2")}>
                        {/* The same box the search field had, so a picked row is the same size as
                            an empty one and the column needs no rules to read as a column. */}
                        <div className="flex h-10 min-w-0 items-center gap-3 rounded-sm bg-fill px-3">
                          <p className="truncate text-body text-label">{l.product ? l.product.name : "Unknown item"}</p>
                          <p className="tabular ml-auto shrink-0 text-footnote text-label-2">
                            {l.product ? `${l.product.stock_qty} ${l.product.unit} on hand` : "No longer available"}
                          </p>
                        </div>
                        <div className="flex items-center justify-center gap-1">{quantityControl(l)}</div>
                        {/* Text, not a box: only an admin sets a price, and the server refuses a
                            line at any other (CLAUDE.md §11). A box here would invite typing. */}
                        <div className="text-right">{lineMoney(l)}</div>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          className="size-9"
                          onClick={() => cart.remove(l.product_id)}
                          aria-label={`Remove ${l.product ? l.product.name : "item"}`}
                        >
                          <X size={20} strokeWidth={1.75} />
                        </Button>
                      </div>
                      <div className="pb-2 empty:hidden">
                        <FieldError>{fieldErrors[`line:${l.product_id}`]}</FieldError>
                      </div>
                    </li>
                  ))}

                  {/* The empty rows. The first is the one a cashier reaches for, and it keeps the
                      id so Complete sale can send focus back here for the next customer. */}
                  {/* No rules here: each row is already boxed, and a line between every one of seven
                    made the card look like a spreadsheet. */}
                  {Array.from({ length: blankRows }, (_, i) => (
                    <li key={`blank-${i}`}>
                      <div className={cn(SALE_ROW, "py-2")}>
                        <SalesItemPicker
                          id={i === 0 ? "item-search" : `item-search-${i}`}
                          ariaLabel={`Add item ${lines.length + i + 1}`}
                          products={stocked}
                          onPick={handlePick}
                          inputClassName="h-10"
                        />
                        {/* Shown so an empty row reads as a row, not a gap. Decorative: there is no
                            item to count yet, so it is hidden from screen readers and cannot be used. */}
                        <div aria-hidden="true" className="pointer-events-none flex items-center justify-center gap-1 opacity-40">
                          <span className="grid size-9 place-items-center rounded-md bg-fill">
                            <Minus size={18} strokeWidth={1.75} />
                          </span>
                          <span className="tabular grid h-9 w-20 place-items-center rounded-sm bg-fill text-body text-label-2">
                            0
                          </span>
                          <span className="grid size-9 place-items-center rounded-md bg-fill">
                            <Plus size={18} strokeWidth={1.75} />
                          </span>
                        </div>
                        <span aria-hidden="true" />
                        <span aria-hidden="true" />
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button type="button" variant="secondary" size="dense" onClick={addRow}>
                    Add row
                  </Button>
                  <Button type="button" variant="tertiary" size="dense" onClick={() => setConfirmingClear(true)} disabled={lines.length === 0}>
                    Clear
                  </Button>

                  {/* The money shares this row rather than stacking above the button, which kept
                      three short lines in a column and a band of empty card beside them. */}
                  <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
                    {/* One baseline across the three, so the small print sits on the line the
                        amount sits on rather than floating at its middle. */}
                    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                      <span className="tabular text-footnote text-label-2">
                        {lines.length} {lines.length === 1 ? "item" : "items"} · {totalUnits}{" "}
                        {totalUnits === 1 ? "unit" : "units"}
                      </span>
                      <span className="text-footnote text-label-2">Total to pay</span>
                      <span className="tabular text-title-2 text-label">{formatPeso(totalCents / 100)}</span>
                    </p>
                    <Button type="submit" loading={submitting} disabled={lines.length === 0}>
                      Complete sale
                    </Button>
                  </div>
                </div>

                {productsErrorNote}
                {offlineNote}
                {priceNotes}
              </div>

              {formError && (
                <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
                  <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
                  {formError}
                </p>
              )}

            </section>
          </form>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 items-start gap-6">
            <section className="space-y-4 rounded-lg bg-surface p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {receiptField}
                {customerField}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="item-search">Add item</Label>
                <SalesItemPicker id="item-search" products={stocked} onPick={handlePick} />
                {productsErrorNote}
                <p className="text-footnote text-label-2">
                  Type to search, then click an item or press Enter to add it to the current sale.
                </p>
                {offlineNote}
                {priceNotes}
              </div>
            </section>

            <section className="overflow-hidden rounded-lg bg-surface" aria-labelledby="current-sale-heading">
              <div className="flex items-center justify-between gap-3 px-5 pt-5">
                <h2 id="current-sale-heading" className="text-headline text-label">
                  Current sale
                </h2>
                <Button type="button" variant="tertiary" size="dense" onClick={() => setConfirmingClear(true)} disabled={lines.length === 0}>
                  Clear
                </Button>
              </div>

              {lines.length === 0 ? (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <IconTile icon={ShoppingCart} tone="success" size="lg" />
                  <p className="text-callout text-label-2">No items added yet.</p>
                  <p className="text-footnote text-label-2">Search for an item to start the sale.</p>
                </div>
              ) : (
                // Scrolls on its own, so the total and the Complete sale button stay in view.
                <ul className="mt-3 max-h-[min(30rem,60vh)] overflow-y-auto">
                  {lines.map((l) => (
                    <li key={l.product_id} className="space-y-2 border-t border-separator px-5 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-body text-label">{l.product ? l.product.name : "Unknown item"}</p>
                          <p className="tabular text-footnote text-label-2">
                            {l.product ? `${l.product.stock_qty} ${l.product.unit} on hand` : "No longer available"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon"
                          className="-mr-2 -mt-1.5"
                          onClick={() => cart.remove(l.product_id)}
                          aria-label={`Remove ${l.product ? l.product.name : "item"}`}
                        >
                          <X size={20} strokeWidth={1.75} />
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-1">{quantityControl(l)}</div>
                        <div className="text-right">{lineMoney(l)}</div>
                      </div>
                      <FieldError>{fieldErrors[`line:${l.product_id}`]}</FieldError>
                    </li>
                  ))}
                </ul>
              )}

              {formError && (
                <p role="alert" className="flex items-start gap-2 border-t border-separator px-5 py-3 text-footnote text-danger-text">
                  <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
                  {formError}
                </p>
              )}

              {/* The total, at the foot of the card. It was `sticky bottom-[4rem+...]` to sit above the mobile tab
                  bar, but this card is overflow-hidden, which makes the card itself what a sticky child sticks
                  to - never the screen - so all it did was push the bar up 4rem, leaving an empty strip under it. */}
              <div className="flex items-center justify-between gap-3 border-t border-separator bg-surface p-4">
                <div>
                  <p className="tabular text-footnote text-label-2">
                    {lines.length} {lines.length === 1 ? "item" : "items"} · {totalUnits} {totalUnits === 1 ? "unit" : "units"}
                  </p>
                  <p className="text-footnote text-label-2">Total to pay</p>
                  <p className="tabular text-title-2 text-label">{formatPeso(totalCents / 100)}</p>
                </div>
                <Button type="submit" loading={submitting} disabled={lines.length === 0}>
                  Complete sale
                </Button>
              </div>
            </section>
          </form>
        ))}

      {view === "recent" && (
        <section>
          <ListSearch
            search={salesSearch}
            onSearch={(q) => loadHistory(1, q)}
            label="Search sales"
            placeholder="Search receipt"
            className="mb-3 w-full sm:w-80"
          />

          {!loading && !loadError && offline && (
            <p role="status" className="mb-2 flex items-start gap-2 px-4 text-footnote text-warning-text">
              <CloudOff size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
              Saved on this device. Sales still waiting to send are not listed here, and voiding
              needs a connection.
            </p>
          )}

          {loading && (
            <div className="space-y-2" aria-busy="true" aria-label="Loading sales">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-md" />
              ))}
            </div>
          )}

          {loadError && <LoadError message={loadError} onRetry={load} />}

          {!loading && !loadError && sales.length === 0 && voidedHere.length === 0 && (
            <EmptyState
              icon={Receipt}
              tone="success"
              title={salesSearch ? `No sales match "${salesSearch}".` : "No sales recorded yet."}
              hint={
                salesSearch
                  ? "Try a receipt number, a customer's name or an item."
                  : nonePriced
                    ? "Set selling prices in Inventory first, then record the first sale."
                    : "Add an item in the New sale form, then press Complete sale."
              }
            />
          )}

          {!loading && !loadError && visibleSales.length > 0 && (
            <ul className="space-y-2">
              {visibleSales.map((s) =>
                isVoidedHere(s) ? (
                  <li
                    key={s.id}
                    className="flex min-h-16 items-center gap-3 rounded-lg bg-surface py-3 pl-4 pr-4 opacity-60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-2">
                        <span className="tabular font-mono text-body text-label line-through">{s.receipt_no}</span>
                        <Badge variant="neutral">Voided</Badge>
                        <span className="truncate text-footnote text-label-2">{s.customer_name || "Walk-in"}</span>
                      </p>
                      <p className="truncate text-footnote text-label-2">
                        {s.items.map((i) => `${i.product_name} ×${i.qty_sold}`).join(", ")}
                      </p>
                      <p className="text-caption text-label-2">Stock restored</p>
                    </div>
                    <p className="tabular text-body text-label line-through">{formatPeso(s.total)}</p>
                  </li>
                ) : (
                  <RecentRow
                    key={s.id}
                    title={
                      <>
                        <span className="tabular font-mono">{s.receipt_no}</span>
                        <span className="truncate text-footnote text-label-2">{s.customer_name || "Walk-in"}</span>
                      </>
                    }
                    detail={s.items.map((i) => `${i.product_name} ×${i.qty_sold}`).join(", ")}
                    meta={`${formatDateTime(s.created_at)}${s.user_id === Number(user?.id) ? " · You" : ""}`}
                    amount={formatPeso(s.total)}
                    onView={() => setViewing(s)}
                    viewLabel={`View sale ${s.receipt_no}`}
                    onVoid={() => setVoiding(s)}
                    voidLabel={`Void sale ${s.receipt_no}`}
                    voidDisabled={offline}
                  />
                )
              )}
            </ul>
          )}

          {!loading && !loadError && (
            <Pager page={salesPage} total={salesTotal} onPage={(next) => loadHistory(next, salesSearch)} noun="sales" />
          )}

          {voidedHere.length > 0 && (
            <p className="mt-2 px-4 text-footnote text-label-2">
              Voided sales stay greyed out here until you leave this page. They are kept in the audit log.
            </p>
          )}
          {user?.role !== "admin" && sales.length > 0 && (
            <p className="mt-2 px-4 text-footnote text-label-2">You can void only the sales you recorded.</p>
          )}
        </section>
      )}

      <TransactionDetails
        open={!!viewing}
        onOpenChange={(open) => !open && setViewing(null)}
        title={`Sale ${viewing?.receipt_no ?? ""}`}
        details={
          viewing
            ? [
                ["Recorded by", recordedBy(viewing.recorded_by_role)],
                ["Customer", viewing.customer_name || "Walk-in"],
                ["Date", formatDateTime(viewing.created_at)]
              ]
            : []
        }
        lines={viewing?.items.map((i) => ({
          key: i.id,
          name: i.product_name,
          qty: i.qty_sold,
          price: i.selling_price,
          total: (Math.round(toCents(i.selling_price) * i.qty_sold) / 100).toFixed(2)
        }))}
        totalLabel="Total paid"
        total={viewing?.total}
        onVoid={
          viewing && (user?.role === "admin" || viewing.user_id === Number(user?.id))
            ? () => {
                setVoiding(viewing);
                setViewing(null);
              }
            : undefined
        }
        voidLabel="Void sale"
        printable
      />

      <ConfirmDialog
        open={confirmingClear}
        onOpenChange={setConfirmingClear}
        title="Clear this sale?"
        description={`${lines.length} ${lines.length === 1 ? "item comes" : "items come"} off the list. Nothing has been recorded yet, so the receipt number and customer name stay as they are.`}
        confirmLabel="Clear sale"
        onConfirm={clearSale}
      />

      <ConfirmDialog
        open={confirmingReceiptEdit}
        onOpenChange={setConfirmingReceiptEdit}
        title="Change the receipt number?"
        description={`${receiptNo.trim() || "This number"} was allocated by the server. Change it only to match the number printed on the receipt: what you type is recorded as given.`}
        confirmLabel="Change number"
        confirmVariant="primary"
        onConfirm={unlockReceipt}
      />

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Complete this sale?"
        description={`Receipt ${receiptNo.trim()} · ${totalUnits} ${totalUnits === 1 ? "unit" : "units"} · ${formatPeso(totalCents / 100)}. Stock will be reduced.`}
        confirmLabel="Complete sale"
        confirmVariant="primary"
        onConfirm={submit}
      />

      <ConfirmDialog
        open={!!voiding}
        onOpenChange={(open) => !open && setVoiding(null)}
        title={`Void sale ${voiding?.receipt_no ?? ""}?`}
        description="Stock will be restored and the void is recorded in the audit log."
        confirmLabel="Void sale"
        onConfirm={() => handleVoid(voiding)}
      />
    </div>
  );
}
