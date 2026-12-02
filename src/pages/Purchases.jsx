import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { voidedToast } from "../lib/voidToast";
import { CircleAlert, Lock, Minus, PackagePlus, Plus, Truck, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime, formatPeso } from "../lib/format";
import { QUARTER, isQuarterStep } from "../lib/quantity";
import { isStocked } from "../lib/products";
import { useAuth } from "../context/AuthContext";
import { recordedBy } from "../lib/userLabel";
import { usePurchaseCart } from "../context/PurchaseCartContext";
import PageHeader from "../components/PageHeader";
import IconTile from "../components/IconTile";
import ConfirmDialog from "../components/ConfirmDialog";
import RecentRow from "../components/RecentRow";
import { EmptyState, LoadError } from "../components/StateMessage";
import SupplierForm from "../components/SupplierForm";
import ProductFormModal from "../components/ProductFormModal";
import SalesItemPicker from "../components/SalesItemPicker";
import TransactionDetails from "../components/TransactionDetails";
import Pager, { LOG_PAGE_SIZE, pageRequest } from "../components/Pager";
import ListSearch from "../components/ListSearch";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Combobox } from "@/components/ui/combobox";

// Money is handled in whole centavos so totals never pick up float error.
const toCents = (price) => Math.round(Number(price) * 100);

// A purchase can receive any quantity, so nothing blocks an item here.
const noBlock = () => null;
const costNote = (product) =>
  product.cost_per_unit != null
    ? `${formatPeso(product.cost_per_unit)} · ${product.stock_qty} on hand`
    : `${product.stock_qty} on hand`;

// What a purchase line means for the price the item sells at, so a cost that eats the margin is seen
// while it is typed. The margin is against the cost being typed, not the stored one.
// A purchase changes neither price on the product: recording one leaves `selling_price` and
// `cost_per_unit` exactly as they were, and only Inventory edits either.
function sellContext(line) {
  if (!line.product) return null;
  const sp = line.product.selling_price;
  if (sp == null) return { text: "No selling price set", warn: true };
  const sell = toCents(sp);
  const cost = line.price !== "" ? toCents(line.price) : toCents(line.product.cost_per_unit ?? 0);
  if (cost > sell) return { text: `Sells at ${formatPeso(sp)} · below cost`, warn: true };
  const margin = sell > 0 ? Math.round(((sell - cost) / sell) * 100) : 0;
  return { text: `Sells at ${formatPeso(sp)} · margin ${margin}%`, warn: false };
}

// One cart line joined with its live product.
function resolveLine(line, products) {
  const product = products.find((p) => p.id === line.product_id);
  // Named rather than a bare boolean, so the line itself can say what is wrong with it.
  // Shown as soon as it is true, not on submit: Record purchase is disabled while any
  // line is incomplete, so there is no submit left to report it.
  let problem = "";
  let problemField = ""; // which box to mark, so the ring is on the one that is wrong
  if (!product) {
    problem = "This item is no longer in Inventory. Remove it.";
  } else if (!isQuarterStep(line.qty) || line.qty < QUARTER) {
    problem = "Quantity must be at least ¼, in quarter steps.";
    problemField = "qty";
  } else if (line.price === "" || !(Number(line.price) >= 0)) {
    problem = "Enter the unit cost.";
    problemField = "price";
  }
  return { ...line, product, problem, problemField, complete: problem === "" };
}

export default function Purchases() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const cart = usePurchaseCart();

  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [purchasesTotal, setPurchasesTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [supplierId, setSupplierId] = useState("");
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [addingItem, setAddingItem] = useState(false); // the Add new item popup
  const [changingSupplier, setChangingSupplier] = useState(false); // dropdown shown although one is chosen
  const [needsPrice, setNeedsPrice] = useState(null); // { names, unpriced } of items just bought that need a price check
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false); // form checked, awaiting the confirm popup
  const [formError, setFormError] = useState("");
  const [listError, setListError] = useState("");
  const [voiding, setVoiding] = useState(null); // purchase awaiting void confirmation
  const [viewing, setViewing] = useState(null); // purchase whose details popup is open
  // Which page of the log is on screen. The server sends one page at a time, so this is
  // a request parameter, not a slice of something already held.
  const [purchasesPage, setPurchasesPage] = useState(1);
  // What the log is narrowed to. The server does the searching, because it does the
  // paging: a filter in the browser would only ever see the page on screen.
  const [purchasesSearch, setPurchasesSearch] = useState("");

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

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const [s, p, pu] = await Promise.all([
        api.listSuppliers(),
        api.listProducts(),
        api.listPurchases({ ...pageRequest(purchasesPage, LOG_PAGE_SIZE), q: purchasesSearch })
      ]);
      setSuppliers(s);
      setProducts(p);
      setPurchases(pu.items);
      setPurchasesTotal(pu.total);
    } catch (err) {
      const message = handleApiError(err, "Couldn't load purchases.");
      if (message) setLoadError(message);
    } finally {
      setLoading(false);
    }
  }

  // Refetch both lists after a write so displayed stock and the purchases list match the server.
  async function refresh() {
    try {
      const [p, pu] = await Promise.all([
        api.listProducts(),
        api.listPurchases({ ...pageRequest(purchasesPage, LOG_PAGE_SIZE), q: purchasesSearch })
      ]);
      setProducts(p);
      setPurchases(pu.items);
      setPurchasesTotal(pu.total);
    } catch (err) {
      handleApiError(err, "");
    }
  }

  // Both the pager and the search come through here: a search is a different list, so it
  // starts at page 1, and turning the page keeps the term it was found with.
  async function loadLog(page, q) {
    setPurchasesPage(page);
    setPurchasesSearch(q);
    setLoading(true);
    try {
      const result = await api.listPurchases({ ...pageRequest(page, LOG_PAGE_SIZE), q });
      setPurchases(result.items);
      setPurchasesTotal(result.total);
    } catch (err) {
      const message = handleApiError(err, "Couldn't load purchases.");
      if (message) setLoadError(message);
    }
    setLoading(false);
  }

  useEffect(() => {
    // Purchases are admin-only on the server; staff see an explanation instead of a 403.
    if (isAdmin) load();
    else setLoading(false);
  }, [isAdmin]);

  const lines = cart.lines.map((l) => resolveLine(l, products));
  // Only what the shop still stocks can be picked. The full list stays for resolveLine,
  // so a line already in the cart keeps its name if the item is switched off meanwhile.
  const stocked = products.filter(isStocked);
  // Each line is rounded to whole centavos before summing, as the server does: a quarter
  // quantity can make a line a half-centavo, and summing those unrounded drifts from the receipt.
  const totalCents = lines.reduce((sum, l) => (l.complete ? sum + Math.round(toCents(l.price) * l.qty) : sum), 0);
  const totalUnits = lines.reduce((sum, l) => sum + (Number.isFinite(l.qty) ? l.qty : 0), 0);

  const selectedSupplier = suppliers.find((x) => String(x.id) === String(supplierId));

  // The server returns switched-off suppliers too (their past purchases still name them) but
  // refuses a new purchase from one, so only the others are offered to choose from.
  const usableSuppliers = suppliers.filter((x) => x.is_active !== false);

  // The suppliers of the latest purchases, newest first: a repeat delivery is one click.
  const recentSuppliers = [];
  for (const pu of purchases) {
    const found = usableSuppliers.find((x) => x.name === pu.supplier_name);
    if (found && !recentSuppliers.includes(found)) recentSuppliers.push(found);
    if (recentSuppliers.length === 3) break;
  }

  // Why Record purchase is not available yet, in words; empty when it is.
  const firstIncomplete = lines.find((l) => !l.complete);
  const blocker =
    supplierId === ""
      ? "Choose a supplier"
      : lines.length === 0
        ? "Add at least one item"
        : firstIncomplete
          ? `Enter a quantity and unit cost for ${firstIncomplete.product ? firstIncomplete.product.name : "each item"}`
          : "";

  const focusSearch = () => requestAnimationFrame(() => document.getElementById("purchase-item-search")?.focus());

  function chooseSupplier(id) {
    setFormError("");
    setSupplierId(id);
    setChangingSupplier(false);
    focusSearch();
  }

  // The unit cost starts at the product's current cost; the admin can change it for this purchase.
  function handlePick(product) {
    setFormError("");
    cart.addProduct(product.id, Infinity, product.cost_per_unit != null ? String(product.cost_per_unit) : "");
  }

  function setQty(line, next) {
    setFormError("");
    cart.setQty(line.product_id, next);
  }

  // The new supplier is selected straight away, so the purchase can carry on.
  function handleSupplierCreated(created) {
    setSuppliers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    setAddingSupplier(false);
    chooseSupplier(String(created.id));
  }

  // An item the shop has never stocked: it goes into Inventory with 0 stock and straight onto this purchase.
  function handleItemCreated(created) {
    setProducts((prev) => [...prev, created]);
    cart.addProduct(created.id, Infinity, created.cost_per_unit != null ? String(created.cost_per_unit) : "");
    setFormError("");
    setAddingItem(false);
    toast(`Added ${created.name} to Inventory`);
  }

  function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    if (supplierId === "") {
      setFormError("Choose the supplier this stock came from.");
      return;
    }
    if (lines.length === 0) {
      setFormError("Add at least one item to the purchase.");
      return;
    }
    if (!lines.every((l) => l.complete)) {
      setFormError("Check every item: a quantity of at least ¼ in quarter steps, and a unit cost.");
      return;
    }

    setConfirming(true);
  }

  async function submit() {
    setConfirming(false);
    setSubmitting(true);
    try {
      const purchase = await api.createPurchase({
        supplier_id: Number(supplierId),
        items: lines.map((l) => ({
          product_id: l.product_id,
          qty_purchased: l.qty,
          price_per_unit: (toCents(l.price) / 100).toFixed(2)
        }))
      });
      toast(`Purchase from ${purchase.supplier_name} recorded`);
      // Items with no selling price, or one the new cost reaches, are worth a look in Inventory.
      const check = lines.filter(
        (l) => l.product && (l.product.selling_price == null || toCents(l.price) >= toCents(l.product.selling_price))
      );
      setNeedsPrice(
        check.length > 0
          ? { names: check.map((l) => l.product.name), unpriced: check.some((l) => l.product.selling_price == null) }
          : null
      );
      setSupplierId("");
      cart.clear();
      setListError("");
      await refresh();
    } catch (err) {
      const message = handleApiError(err, "Couldn't record the purchase. Check the details and try again.");
      if (message) setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoid(purchase) {
    setVoiding(null);
    setListError("");
    try {
      await api.voidPurchase(purchase.id);
      voidedToast(`Purchase from ${purchase.supplier_name} voided`, { isAdmin, navigate, group: "purchases" });
      await refresh();
    } catch (err) {
      // A void can be refused because the stock was already sold; that sentence is long and
      // important, so it stays on screen instead of vanishing like a toast.
      const message = handleApiError(err, "Couldn't void the purchase. Try again.");
      if (message) setListError(message);
      // A 409 means someone already voided it: the list is stale, so reload it.
      if (err instanceof ApiError && err.status === 409) await refresh();
    }
  }

  if (!isAdmin) {
    return (
      <div>
        <PageHeader
          title="Purchases"
          description="Record stock received from suppliers"
          icon={Truck}
          tone="purple"
        />
        <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center">
          <IconTile icon={Lock} tone="neutral" size="lg" />
          <p className="text-callout text-label-2">Purchases are managed by admins.</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Purchases"
        description="Record stock received from suppliers"
        icon={Truck}
        tone="purple"
      />

      {loading && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-busy="true" aria-label="Loading purchases">
          <Skeleton className="h-96 rounded-lg" />
          <div className="space-y-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-md" />
            ))}
          </div>
        </div>
      )}

      {loadError && <LoadError message={loadError} onRetry={load} />}

      {!loading && !loadError && (
        <>
          {needsPrice && (
            <div
              role="status"
              className="mb-4 flex items-start gap-3 rounded-md bg-warning/12 px-3 py-2 text-footnote text-warning-text"
            >
              <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
              <p className="min-w-0 flex-1">
                {needsPrice.names.length} {needsPrice.names.length === 1 ? "item needs" : "items need"} a selling price
                check: {needsPrice.names.slice(0, 3).join(", ")}
                {needsPrice.names.length > 3 ? ` and ${needsPrice.names.length - 3} more` : ""}.
              </p>
              <Link
                to={needsPrice.unpriced ? "/inventory?filter=unpriced" : "/inventory"}
                className="shrink-0 font-semibold underline"
              >
                Open Inventory
              </Link>
              <button type="button" onClick={() => setNeedsPrice(null)} aria-label="Dismiss" className="shrink-0">
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          )}
          <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-lg bg-surface p-5">
              <h2 className="text-headline text-label">New purchase</h2>

              <div className="space-y-2">
                <StepHeading
                  n={1}
                  htmlFor="supplier"
                  label="Supplier"
                  action={
                    !addingSupplier && (
                      <Button type="button" variant="tertiary" size="dense" onClick={() => setAddingSupplier(true)}>
                        <Plus size={16} strokeWidth={1.75} /> New supplier
                      </Button>
                    )
                  }
                />
                {selectedSupplier && !changingSupplier ? (
                  <div className="flex items-start justify-between gap-3 rounded-md bg-fill p-3">
                    <div className="min-w-0">
                      <p className="truncate text-body text-label">{selectedSupplier.name}</p>
                      {(selectedSupplier.contact_person || selectedSupplier.phone) && (
                        <p className="tabular truncate text-footnote text-label-2">
                          {[selectedSupplier.contact_person, selectedSupplier.phone].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                    <Button type="button" variant="tertiary" size="dense" onClick={() => setChangingSupplier(true)}>
                      Change
                    </Button>
                  </div>
                ) : (
                  <>
                    <Combobox
                      id="supplier"
                      value={String(supplierId)}
                      onChange={chooseSupplier}
                      placeholder="Choose a supplier"
                      options={usableSuppliers.map((x) => ({ value: String(x.id), label: x.name }))}
                    />
                    {recentSuppliers.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-footnote text-label-2">Recent:</span>
                        {recentSuppliers.map((x) => (
                          <Button
                            key={x.id}
                            type="button"
                            variant="secondary"
                            size="dense"
                            onClick={() => chooseSupplier(String(x.id))}
                          >
                            {x.name}
                          </Button>
                        ))}
                      </div>
                    )}
                    {suppliers.length === 0 ? (
                      <p className="text-footnote text-label-2">No suppliers have been added yet.</p>
                    ) : usableSuppliers.length === 0 ? (
                      <p className="text-footnote text-label-2">
                        Every supplier is switched off. Switch one on in Settings, or add a new one.
                      </p>
                    ) : (
                      <Link to="/settings?tab=Suppliers" className="inline-block text-footnote text-label-2 underline">
                        See all suppliers
                      </Link>
                    )}
                  </>
                )}
                {addingSupplier && (
                  <SupplierForm onCreated={handleSupplierCreated} onCancel={() => setAddingSupplier(false)} />
                )}
              </div>

              <div className="space-y-2 border-t border-separator pt-4">
                <StepHeading
                  n={2}
                  htmlFor="purchase-item-search"
                  label="Items"
                  action={
                    <Button type="button" variant="tertiary" size="dense" onClick={() => setAddingItem(true)}>
                      <Plus size={16} strokeWidth={1.75} /> New item
                    </Button>
                  }
                />
                <SalesItemPicker
                  id="purchase-item-search"
                  products={stocked}
                  onPick={handlePick}
                  blockedReason={noBlock}
                  note={costNote}
                />
                <p className="text-footnote text-label-2">
                  Search, then click an item or press Enter. Each item you add appears at the top of the list, where you
                  set its quantity and cost.
                </p>
              </div>
            </section>

            <section className="overflow-hidden rounded-lg bg-surface" aria-labelledby="current-purchase-heading">
              <div className="flex items-center justify-between gap-3 px-5 pt-5">
                <h2 id="current-purchase-heading" className="text-headline text-label">
                  Current purchase
                </h2>
                <Button
                  type="button"
                  variant="tertiary"
                  size="dense"
                  onClick={() => {
                    setFormError("");
                    cart.clear();
                  }}
                  disabled={lines.length === 0}
                >
                  Clear
                </Button>
              </div>

              {lines.length === 0 ? (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <IconTile icon={PackagePlus} tone="purple" size="lg" />
                  <p className="text-callout text-label-2">No items added yet.</p>
                  <p className="text-footnote text-label-2">Search for an item to start the purchase.</p>
                </div>
              ) : (
                <ul className="mt-3 max-h-[min(30rem,60vh)] overflow-y-auto">
                  {lines.map((l) => (
                    <li key={l.product_id} className="space-y-2 border-t border-separator px-5 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-body text-label">{l.product ? l.product.name : "Unknown item"}</p>
                          <p className="tabular text-footnote text-label-2">
                            {l.product ? `${l.product.stock_qty} ${l.product.unit} on hand now` : "No longer available"}
                          </p>
                          {sellContext(l) && (
                            <p
                              className={`tabular text-footnote ${sellContext(l).warn ? "text-warning-text" : "text-label-2"}`}
                            >
                              {sellContext(l).text}
                            </p>
                          )}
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
                        <div className="flex items-center gap-1">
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
                            inputMode="decimal"
                            value={Number.isFinite(l.qty) ? l.qty : ""}
                            onChange={(e) => setQty(l, e.target.value === "" ? NaN : Number(e.target.value))}
                            className="tabular h-9 w-16 min-w-0 text-center"
                            aria-label={`Quantity received of ${l.product ? l.product.name : "item"}`}
                            aria-invalid={l.problemField === "qty" ? "true" : undefined}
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
                        </div>

                        <div className="flex items-end gap-3">
                          <div className="space-y-0.5">
                            <Label htmlFor={`cost-${l.product_id}`} className="text-caption text-label-2">
                              Unit cost (₱)
                            </Label>
                            <Input
                              id={`cost-${l.product_id}`}
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              placeholder="0.00"
                              value={l.price}
                              onChange={(e) => {
                                setFormError("");
                                cart.setPrice(l.product_id, e.target.value);
                              }}
                              className="tabular h-9 w-28"
                              aria-label={`Unit cost of ${l.product ? l.product.name : "item"}`}
                              aria-invalid={l.problemField === "price" ? "true" : undefined}
                            />
                            {l.product &&
                              l.price !== "" &&
                              l.product.cost_per_unit != null &&
                              toCents(l.price) !== toCents(l.product.cost_per_unit) && (
                                <p className="tabular text-caption text-label-2">
                                  Inventory has {formatPeso(l.product.cost_per_unit)}
                                </p>
                              )}
                          </div>
                          <div className="w-24 text-right">
                            <p className="text-caption text-label-2">Subtotal</p>
                            <p className="tabular text-body text-label">
                              {l.complete ? formatPeso(Math.round(toCents(l.price) * l.qty) / 100) : "—"}
                            </p>
                          </div>
                        </div>
                        <FieldError>{l.problem}</FieldError>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {formError && (
                <p
                  role="alert"
                  className="flex items-start gap-2 border-t border-separator px-5 py-3 text-footnote text-danger-text"
                >
                  <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
                  {formError}
                </p>
              )}

              {/* The summary, at the foot of the card. It was sticky bottom-[4rem+...] to sit above the mobile tab
                  bar, but the card is overflow-hidden, so it only ever stuck to the card: pushed up 4rem, with an
                  empty strip under it. See the same bar in Sales. */}
              <div className="flex items-center justify-between gap-3 border-t border-separator bg-surface p-4">
                <div>
                  <p className="tabular text-footnote text-label-2">
                    {lines.length} {lines.length === 1 ? "item" : "items"} · {totalUnits}{" "}
                    {totalUnits === 1 ? "unit" : "units"}
                  </p>
                  <p className="text-footnote text-label-2">Total cost</p>
                  <p className="tabular text-title-2 text-label">{formatPeso(totalCents / 100)}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Button type="submit" loading={submitting} disabled={!!blocker}>
                    Record purchase
                  </Button>
                  {blocker && <p className="max-w-[14rem] text-right text-caption text-label-2">{blocker}</p>}
                </div>
              </div>
            </section>
          </form>

          <section className="mt-8">
            <div className="mb-2 flex items-center justify-between gap-3 px-4">
              <h2 className="text-footnote font-semibold uppercase tracking-wide text-label">Recent purchases</h2>
            </div>

            <ListSearch
              search={purchasesSearch}
              onSearch={(q) => loadLog(1, q)}
              label="Search purchases"
              placeholder="Search supplier"
              className="mb-3 w-full sm:w-80"
            />

            {listError && (
              <p
                role="alert"
                className="mb-3 flex items-start gap-2 rounded-md bg-danger/12 px-3 py-2 text-footnote text-danger-text"
              >
                <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
                {listError}
              </p>
            )}

            {purchases.length === 0 ? (
              <EmptyState
                icon={PackagePlus}
                tone="purple"
                title={purchasesSearch ? `No purchases match "${purchasesSearch}".` : "No purchases recorded yet."}
                hint={
                  purchasesSearch
                    ? "Try a supplier's name or an item."
                    : "Choose the supplier, add the items you received, then record the purchase. Stock goes up."
                }
              />
            ) : (
              <ul className="space-y-2">
                {purchases.map((p) => (
                  <RecentRow
                    key={p.id}
                    title={p.supplier_name}
                    detail={p.items.map((i) => `${i.product_name} ×${i.qty_purchased}`).join(", ")}
                    meta={`${formatDateTime(p.date_purchased)}${p.user_id === Number(user?.id) ? " · You" : ""}`}
                    amount={formatPeso(p.total)}
                    onView={() => setViewing(p)}
                    viewLabel={`View purchase from ${p.supplier_name}`}
                    onVoid={() => setVoiding(p)}
                    voidLabel={`Void purchase from ${p.supplier_name}`}
                  />
                ))}
              </ul>
            )}

            <Pager
              page={purchasesPage}
              total={purchasesTotal}
              onPage={(next) => loadLog(next, purchasesSearch)}
              noun="purchases"
              pageSize={LOG_PAGE_SIZE}
            />
          </section>
        </>
      )}

      {addingItem && (
        <ProductFormModal
          forPurchase
          products={products}
          categories={[...new Set(products.map((p) => p.category))]}
          suppliers={usableSuppliers}
          defaultSupplierId={supplierId}
          onClose={() => setAddingItem(false)}
          onSaved={handleItemCreated}
        />
      )}

      <TransactionDetails
        open={!!viewing}
        onOpenChange={(open) => !open && setViewing(null)}
        title={`Purchase from ${viewing?.supplier_name ?? ""}`}
        details={
          viewing
            ? [
                ["Recorded by", recordedBy(viewing.recorded_by_role)],
                ["Date", formatDateTime(viewing.date_purchased)]
              ]
            : []
        }
        lines={viewing?.items.map((i) => ({
          key: i.id,
          name: i.product_name,
          qty: i.qty_purchased,
          price: i.price_per_unit,
          total: (Math.round(toCents(i.price_per_unit) * i.qty_purchased) / 100).toFixed(2)
        }))}
        totalLabel="Total cost"
        total={viewing?.total}
        onVoid={() => {
          setVoiding(viewing);
          setViewing(null);
        }}
        voidLabel="Void purchase"
      />

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Record this purchase?"
        description={`${suppliers.find((s) => String(s.id) === String(supplierId))?.name ?? "Supplier"} · ${totalUnits} ${totalUnits === 1 ? "unit" : "units"} · ${formatPeso(totalCents / 100)}. Stock will be increased.`}
        confirmLabel="Record purchase"
        confirmVariant="primary"
        onConfirm={submit}
      />

      <ConfirmDialog
        open={!!voiding}
        onOpenChange={(open) => !open && setVoiding(null)}
        title={`Void purchase from ${voiding?.supplier_name ?? ""}?`}
        description="The stock it added is taken off again, and the void is recorded in the audit log."
        confirmLabel="Void purchase"
        onConfirm={() => handleVoid(voiding)}
      />
    </div>
  );
}

// A numbered heading for one step of the New purchase card, with its action on the right.
function StepHeading({ n, htmlFor, label, action }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-2">
      <Label htmlFor={htmlFor} className="flex items-center gap-2 text-callout font-semibold text-label">
        <span
          className="flex size-5 shrink-0 items-center justify-center rounded-full bg-fill text-caption text-label-2"
          aria-hidden="true"
        >
          {n}
        </span>
        {label}
      </Label>
      {/* One width for both steps' buttons: "New supplier" and "New item" are right-aligned
          under each other, so without it their left edges sit 27px apart. */}
      {action && <div className="flex w-40 shrink-0 justify-end [&>button]:w-full">{action}</div>}
    </div>
  );
}
