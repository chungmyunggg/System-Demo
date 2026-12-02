import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { voidedToast } from "../lib/voidToast";
import { CircleAlert, Minus, Plus, Undo2, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { QUARTER, isQuarterStep } from "../lib/quantity";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/PageHeader";
import IconTile from "../components/IconTile";
import { recordedBy } from "../lib/userLabel";
import ConfirmDialog from "../components/ConfirmDialog";
import RecentRow from "../components/RecentRow";
import { EmptyState, LoadError } from "../components/StateMessage";
import SalesItemPicker from "../components/SalesItemPicker";
import TransactionDetails from "../components/TransactionDetails";
import Pager, { LOG_PAGE_SIZE, pageRequest } from "../components/Pager";
import ListSearch from "../components/ListSearch";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

// Customer returns bring stock back in, supplier returns send it out. Staff record customer returns only.
const TYPES = {
  customer: { label: "Customer", heading: "Customer returns", form: "Record a customer return" },
  supplier: { label: "Supplier", heading: "Supplier returns", form: "Record a supplier return" }
};

// A return carries no price, so the picker note is stock on hand and nothing blocks a customer return.
const onHandNote = (product) => `${product.stock_qty} on hand`;
const customerBlocked = () => null;
const supplierBlocked = (product) => (product.stock_qty <= 0 ? "Out of stock" : null);

const itemsSummary = (r) => r.items.map((i) => `${i.qty_returned} × ${i.product_name}`).join(", ");
// What a return points back at, in words the person at the till would recognise.
const originalLabel = (r, sources) => {
  const s = sources.find((x) => x.id === r.reference_id);
  if (r.return_type === "customer") return s ? `Receipt ${s.receipt_no}` : `Sale #${r.reference_id}`;
  return s ? `Purchase #${s.id} · ${s.supplier_name}` : `Purchase #${r.reference_id}`;
};
const returnTitle = (r) =>
  r.return_type === "customer" ? `Customer return${r.customer_name ? ` · ${r.customer_name}` : ""}` : "Supplier return";

export default function Returns() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const [type, setType] = useState("customer");
  const [products, setProducts] = useState([]);
  const [returns, setReturns] = useState([]);
  const [sources, setSources] = useState([]); // sales (customer) or purchases (supplier) a return can point at
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [lines, setLines] = useState([]); // [{ product_id, qty }]
  const [customerName, setCustomerName] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState("");
  // What is wrong with one field, shown beside it. A line's quantity is keyed `qty:<product_id>`,
  // so the message lands on the line it is about rather than at the foot of the form.
  const [fieldErrors, setFieldErrors] = useState({});
  const [listError, setListError] = useState("");
  const [voiding, setVoiding] = useState(null);
  const [viewing, setViewing] = useState(null);
  // Which page of this tab's returns is on screen. The server narrows the list to the tab
  // and sends one page of it, so this is a request parameter rather than a local slice.
  const [returnsPage, setReturnsPage] = useState(1);
  const [returnsTotal, setReturnsTotal] = useState(0);
  // What this tab is narrowed to. The server does the searching, because it does the
  // paging: a filter in the browser would only ever see the page on screen.
  const [returnsSearch, setReturnsSearch] = useState("");

  // 401 anywhere means the session is gone: send the user back to login.
  function handleApiError(err, fallback) {
    if (err instanceof ApiError && err.status === 401) {
      logout();
      navigate("/login");
      return null;
    }
    // detail is a readable sentence for our own errors (including the stock 400s); show it as written.
    if (err instanceof ApiError && typeof err.detail === "string") return err.detail;
    return fallback;
  }

  async function refresh(page = returnsPage, kind = type, q = returnsSearch) {
    const [p, r] = await Promise.all([
      api.listProducts(),
      api.listReturns({ ...pageRequest(page, LOG_PAGE_SIZE), q }, kind)
    ]);
    setProducts(p);
    setReturns(r.items);
    setReturnsTotal(r.total);
  }

  // The pager and the search both come through here, and it refetches this tab's returns
  // only — the item picker is unaffected. A search is a different list, so it starts at
  // page 1; turning the page keeps the term it was found with.
  async function loadLog(page, q) {
    setReturnsPage(page);
    setReturnsSearch(q);
    setLoading(true);
    try {
      const result = await api.listReturns({ ...pageRequest(page, LOG_PAGE_SIZE), q }, type);
      setReturns(result.items);
      setReturnsTotal(result.total);
    } catch (err) {
      const message = handleApiError(err, "Couldn't load returns.");
      if (message) setLoadError(message);
    }
    setLoading(false);
  }

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      await refresh();
    } catch (err) {
      const message = handleApiError(err, "Couldn't load returns.");
      if (message) setLoadError(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // The reference is optional, so a failure here must not block the form.
  useEffect(() => {
    setSources([]);
    const request = type === "customer" ? api.listSales() : api.listPurchases();
    request.then((page) => setSources(page.items)).catch(() => {});
  }, [type]);

  function clearField(name) {
    setFieldErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }

  function changeType(next) {
    setType(next);
    // The other tab is a different list with its own length and its own matches, so both
    // the pager and the search box start again.
    setReturnsPage(1);
    setReturnsSearch("");
    setReturns([]);
    setReturnsTotal(0);
    refresh(1, next, "").catch(() => {});
    setLines([]);
    setReferenceId("");
    setFormError("");
    setFieldErrors({});
  }

  const stockOf = (id) => products.find((p) => p.id === id)?.stock_qty ?? 0;
  const capped = type === "supplier"; // a supplier return cannot exceed what is on hand
  const rows = returns;
  // Staff may void only returns they recorded; admin may void any (the server enforces this too).
  const canVoid = (r) => isAdmin || r.user_id === Number(user?.id);
  const units = lines.reduce((sum, l) => sum + (Number.isFinite(l.qty) ? l.qty : 0), 0);

  function setQty(productId, qty) {
    setFormError("");
    clearField(`qty:${productId}`);
    const product = products.find((p) => p.id === productId);
    if (capped && Number.isFinite(qty) && qty > product.stock_qty) {
      toast(`Only ${product.stock_qty} ${product.unit} of ${product.name} in stock`);
      qty = product.stock_qty;
    }
    setLines((ls) => ls.map((l) => (l.product_id === productId ? { ...l, qty } : l)));
  }

  function handlePick(picked) {
    setFormError("");
    const existing = lines.find((l) => l.product_id === picked.id);
    if (existing) setQty(picked.id, (Number.isFinite(existing.qty) ? existing.qty : 0) + 1);
    else setLines((ls) => [{ product_id: picked.id, qty: 1 }, ...ls]); // newest on top, as Sales and Purchases do
  }

  function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    // Collected together, not one at a time, so a form with two problems says both at once.
    const problems = {};
    for (const l of lines) {
      if (!isQuarterStep(l.qty) || l.qty < QUARTER) problems[`qty:${l.product_id}`] = "At least ¼, in quarter steps.";
    }
    if (!reason.trim()) {
      problems.reason = "Enter a reason. A stock movement without one can't be audited later.";
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setConfirming(true);
  }

  async function submit() {
    setConfirming(false);
    setSubmitting(true);
    try {
      await api.createReturn({
        return_type: type,
        customer_name: type === "customer" && customerName.trim() ? customerName.trim() : null,
        reference_id: referenceId ? Number(referenceId) : null,
        reason: reason.trim(),
        items: lines.map((l) => ({ product_id: l.product_id, qty_returned: l.qty }))
      });
      toast("Return recorded");
      setLines([]);
      setCustomerName("");
      setReferenceId("");
      setReason("");
      setListError("");
      setFieldErrors({});
      await refresh().catch((err) => handleApiError(err, ""));
    } catch (err) {
      const message = handleApiError(err, "Couldn't record the return. Check the details and try again.");
      if (message) setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoid(entry) {
    setVoiding(null);
    setListError("");
    try {
      await api.voidReturn(entry.id);
      voidedToast("Return voided", { isAdmin, navigate, group: "returns" });
      await refresh();
    } catch (err) {
      // The 400 here explains itself ("only 3 of X left in stock, 5 were returned…"), so show it as written.
      const message = handleApiError(err, "Couldn't void the return. Try again.");
      if (message) setListError(message);
      // A 409 means someone already voided it: the list is stale, so reload it.
      if (err instanceof ApiError && err.status === 409) await refresh().catch(() => {});
    }
  }

  const sourceLabel = (s) =>
    type === "customer"
      ? `Receipt ${s.receipt_no}${s.customer_name ? ` · ${s.customer_name}` : ""} · ${formatDateTime(s.created_at)}`
      : `Purchase #${s.id} · ${s.supplier_name} · ${formatDateTime(s.date_purchased)}`;

  return (
    <div>
      <PageHeader title="Returns" description="Stock coming back from customers or going back to suppliers" icon={Undo2} tone="indigo" />

      {isAdmin && (
        <Tabs value={type} onValueChange={changeType} className="mb-4 overflow-x-auto">
          <TabsList aria-label="Return type">
            {Object.entries(TYPES).map(([value, t]) => (
              <TabsTrigger key={value} value={value}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      {loading && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-busy="true" aria-label="Loading returns">
          <Skeleton className="h-64 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      )}

      {loadError && <LoadError message={loadError} onRetry={load} />}

      {!loading && !loadError && (
        <>
          <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-lg bg-surface p-5">
              <h2 className="text-headline text-label">{TYPES[type].form}</h2>

              <div className="space-y-1.5">
                <Label htmlFor="ret-item-search">Add item</Label>
                <SalesItemPicker
                  id="ret-item-search"
                  products={products}
                  onPick={handlePick}
                  blockedReason={capped ? supplierBlocked : customerBlocked}
                  note={onHandNote}
                />
              </div>

              {type === "customer" && (
                <div className="space-y-1.5">
                  <Label htmlFor="ret-customer">Customer name (optional)</Label>
                  <Input
                    id="ret-customer"
                    value={customerName}
                    maxLength={100}
                    onChange={(e) => setCustomerName(e.target.value)}
                    autoComplete="off"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="ret-reference">{type === "customer" ? "Original sale (optional)" : "Original purchase (optional)"}</Label>
                <div className="flex items-center gap-2">
                  <Select value={referenceId} onValueChange={setReferenceId}>
                    <SelectTrigger id="ret-reference">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      {sources.map((s) => (
                        <SelectItem key={s.id} value={String(s.id)}>
                          {sourceLabel(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {referenceId && (
                    <Button type="button" variant="tertiary" size="icon" onClick={() => setReferenceId("")} aria-label="Clear original">
                      <X size={20} strokeWidth={1.75} />
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ret-reason">Reason</Label>
                <Input
                  id="ret-reason"
                  value={reason}
                  onChange={(e) => {
                    setFormError("");
                    clearField("reason");
                    setReason(e.target.value);
                  }}
                  placeholder="e.g., Wrong size delivered"
                  autoComplete="off"
                  aria-invalid={fieldErrors.reason ? "true" : undefined}
                />
                <FieldError>{fieldErrors.reason}</FieldError>
              </div>
            </section>

            <section className="overflow-hidden rounded-lg bg-surface" aria-labelledby="current-return-heading">
              <div className="flex items-center justify-between gap-3 px-5 pt-5">
                <h2 id="current-return-heading" className="text-headline text-label">
                  Current return
                </h2>
                <Button
                  type="button"
                  variant="tertiary"
                  size="dense"
                  onClick={() => {
                    setFormError("");
                    setFieldErrors({});
                    setLines([]);
                  }}
                  disabled={lines.length === 0}
                >
                  Clear
                </Button>
              </div>

              {lines.length === 0 ? (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <IconTile icon={Undo2} tone="indigo" size="lg" />
                  <p className="text-callout text-label-2">No items added yet.</p>
                  <p className="text-footnote text-label-2">Search for the returned item to start.</p>
                </div>
              ) : (
                // 50vh, not the 60vh Sales and Purchases use: the Customer/Supplier tabs sit
                // above this card, so 60vh pushes "Record return" off a 720px screen.
                <ul className="mt-3 max-h-[min(30rem,50vh)] overflow-y-auto border-t border-separator">
                  {lines.map((l) => {
                    const product = products.find((p) => p.id === l.product_id);
                    return (
                      <li key={l.product_id} className="space-y-2 border-b border-separator px-5 py-3 last:border-b-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-body text-label">{product.name}</p>
                            <p className="tabular text-footnote text-label-2">
                              {stockOf(l.product_id)} {product.unit} on hand
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="tertiary"
                            size="icon"
                            className="-mr-2 -mt-1.5"
                            onClick={() => setLines((ls) => ls.filter((x) => x.product_id !== l.product_id))}
                            aria-label={`Remove ${product.name}`}
                          >
                            <X size={20} strokeWidth={1.75} />
                          </Button>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            className="size-9"
                            onClick={() => setQty(l.product_id, Math.max(QUARTER, (Number.isFinite(l.qty) ? l.qty : QUARTER) - 1))}
                            disabled={!(l.qty > QUARTER)}
                            aria-label="Decrease quantity"
                          >
                            <Minus size={18} strokeWidth={1.75} />
                          </Button>
                          <Input
                            type="number"
                            step="0.25"
                            min="0.25"
                            max={capped ? product.stock_qty : undefined}
                            inputMode="decimal"
                            value={Number.isFinite(l.qty) ? l.qty : ""}
                            onChange={(e) => setQty(l.product_id, e.target.value === "" ? NaN : Number(e.target.value))}
                            className="tabular h-9 w-16 min-w-0 text-center"
                            aria-label={`Quantity returned of ${product.name}`}
                            aria-invalid={fieldErrors[`qty:${l.product_id}`] ? "true" : undefined}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon"
                            className="size-9"
                            onClick={() => setQty(l.product_id, (Number.isFinite(l.qty) ? l.qty : 0) + 1)}
                            aria-label="Increase quantity"
                          >
                            <Plus size={18} strokeWidth={1.75} />
                          </Button>
                        </div>
                        <FieldError>{fieldErrors[`qty:${l.product_id}`]}</FieldError>
                      </li>
                    );
                  })}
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
                  <p className="text-footnote text-label-2">{type === "customer" ? "Back into stock" : "Out of stock"}</p>
                  <p className="tabular text-title-2 text-label">
                    {units} {units === 1 ? "unit" : "units"}
                  </p>
                </div>
                <Button type="submit" loading={submitting} disabled={lines.length === 0}>
                  Record return
                </Button>
              </div>
            </section>
          </form>

          <section className="mt-8">
            <div className="mb-2 flex items-center justify-between gap-3 px-4">
              <h2 className="text-footnote font-semibold uppercase tracking-wide text-label">{TYPES[type].heading}</h2>
            </div>

            <ListSearch
              key={type}
              search={returnsSearch}
              onSearch={(q) => loadLog(1, q)}
              label="Search returns"
              placeholder="Search customer"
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

            {rows.length === 0 ? (
              <EmptyState
                icon={Undo2}
                tone="indigo"
                title={
                  returnsSearch
                    ? `No ${type} returns match "${returnsSearch}".`
                    : `No ${type} returns recorded yet.`
                }
                hint={
                  returnsSearch
                    ? "Try a customer's name, an item or a reason."
                    : type === "customer"
                      ? "Pick the items the customer brought back and say why. Stock goes back up."
                      : "Pick the items sent back to the supplier and say why. Stock goes down."
                }
              />
            ) : (
              <ul className="space-y-2">
                {rows.map((r) => (
                  <RecentRow
                    key={r.id}
                    title={returnTitle(r)}
                    detail={itemsSummary(r)}
                    meta={`${formatDateTime(r.created_at)}${r.user_id === Number(user?.id) ? " · You" : ""}`}
                    onView={() => setViewing(r)}
                    viewLabel={`View return ${r.id}`}
                    onVoid={canVoid(r) ? () => setVoiding(r) : undefined}
                    voidLabel={`Void return ${r.id}`}
                  />
                ))}
              </ul>
            )}

            <Pager
              page={returnsPage}
              total={returnsTotal}
              onPage={(next) => loadLog(next, returnsSearch)}
              noun="returns"
              pageSize={LOG_PAGE_SIZE}
            />

            {!isAdmin && rows.some((r) => !canVoid(r)) && (
              <p className="mt-2 px-4 text-footnote text-label-2">You can void only the returns you recorded.</p>
            )}
          </section>
        </>
      )}

      <TransactionDetails
        open={!!viewing}
        onOpenChange={(open) => !open && setViewing(null)}
        title={viewing ? TYPES[viewing.return_type].label + " return" : "Return"}
        details={
          viewing
            ? [
                ...(viewing.customer_name ? [["Customer", viewing.customer_name]] : []),
                ...(viewing.reference_id ? [["Original", originalLabel(viewing, sources)]] : []),
                ["Stock", viewing.return_type === "customer" ? "Added back" : "Taken out"],
                ["Date", formatDateTime(viewing.created_at)],
                ["Recorded by", recordedBy(viewing.recorded_by_role)]
              ]
            : []
        }
        lines={viewing?.items.map((i, n) => ({ key: n, name: i.product_name, qty: i.qty_returned }))}
        note={viewing ? ["Reason", viewing.reason || "No reason recorded"] : undefined}
        onVoid={
          viewing && canVoid(viewing)
            ? () => {
                setVoiding(viewing);
                setViewing(null);
              }
            : undefined
        }
        voidLabel="Void return"
      />

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Record this return?"
        description={
          type === "customer"
            ? `${units} ${units === 1 ? "unit" : "units"} will be added back to stock.`
            : `${units} ${units === 1 ? "unit" : "units"} will be taken out of stock.`
        }
        confirmLabel="Record return"
        confirmVariant="primary"
        onConfirm={submit}
      />

      <ConfirmDialog
        open={!!voiding}
        onOpenChange={(open) => !open && setVoiding(null)}
        title={voiding ? `Void ${returnTitle(voiding).toLowerCase()}?` : "Void return?"}
        description="The stock movement is reversed, and the void is recorded in the audit log."
        confirmLabel="Void return"
        onConfirm={() => handleVoid(voiding)}
      />
    </div>
  );
}
