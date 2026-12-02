import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { voidedToast } from "../lib/voidToast";
import { CircleAlert, Minus, Plus, TriangleAlert, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { QUARTER, isQuarterStep } from "../lib/quantity";
import { isStocked } from "../lib/products";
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
import { Skeleton } from "@/components/ui/skeleton";

// Only out-of-stock items can't be reported: there is nothing left to write off.
const blockedReason = (product) => (product.stock_qty <= 0 ? "Out of stock" : null);
const onHandNote = (product) => `${product.stock_qty} on hand`;

export default function DamagedItems() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [entries, setEntries] = useState([]);
  const [entriesTotal, setEntriesTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // One damage report is one product (the API records one product per entry).
  const [selected, setSelected] = useState(null); // { product_id, qty }
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false); // form checked, awaiting the confirm popup
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({}); // what is wrong with one field, shown beside it
  const [listError, setListError] = useState("");
  const [voiding, setVoiding] = useState(null); // entry awaiting void confirmation
  const [viewing, setViewing] = useState(null); // entry whose details popup is open
  // Which page of the log is on screen. The server sends one page at a time, so this is
  // a request parameter, not a slice of something already held.
  const [entriesPage, setEntriesPage] = useState(1);
  // What the log is narrowed to. The server does the searching, because it does the
  // paging: a filter in the browser would only ever see the page on screen.
  const [entriesSearch, setEntriesSearch] = useState("");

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
      const [p, d] = await Promise.all([
        api.listProducts(),
        api.listDamagedItems({ ...pageRequest(entriesPage, LOG_PAGE_SIZE), q: entriesSearch })
      ]);
      setProducts(p);
      setEntries(d.items);
      setEntriesTotal(d.total);
    } catch (err) {
      const message = handleApiError(err, "Couldn't load damaged items.");
      if (message) setLoadError(message);
    } finally {
      setLoading(false);
    }
  }

  // Refetch both lists after a write so displayed stock and the log match the server.
  async function refresh() {
    try {
      const [p, d] = await Promise.all([
        api.listProducts(),
        api.listDamagedItems({ ...pageRequest(entriesPage, LOG_PAGE_SIZE), q: entriesSearch })
      ]);
      setProducts(p);
      setEntries(d.items);
      setEntriesTotal(d.total);
    } catch (err) {
      handleApiError(err, "");
    }
  }

  // Both the pager and the search come through here: a search is a different list, so it
  // starts at page 1, and turning the page keeps the term it was found with.
  async function loadLog(page, q) {
    setEntriesPage(page);
    setEntriesSearch(q);
    setLoading(true);
    try {
      const result = await api.listDamagedItems({ ...pageRequest(page, LOG_PAGE_SIZE), q });
      setEntries(result.items);
      setEntriesTotal(result.total);
    } catch (err) {
      const message = handleApiError(err, "Couldn't load damaged items.");
      if (message) setLoadError(message);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const product = selected ? products.find((p) => p.id === selected.product_id) : null;
  // Only a stocked item can be written off; the full list above still resolves the selection.
  const stocked = products.filter(isStocked);
  const qtyOk = !!selected && !!product && isQuarterStep(selected.qty) && selected.qty >= QUARTER && selected.qty <= product.stock_qty;
  // Staff may void only entries they recorded; admin may void any (the server enforces this too).
  const canVoid = (entry) => isAdmin || entry.user_id === Number(user?.id);

  function handlePick(picked) {
    setFormError("");
    if (selected && selected.product_id === picked.id) {
      if (selected.qty + 1 > picked.stock_qty) {
        toast(`Only ${picked.stock_qty} ${picked.unit} of ${picked.name} in stock`);
        return;
      }
      setSelected({ ...selected, qty: selected.qty + 1 });
      clearField("qty");
    } else {
      // A reason fits the item it was written for, so a different item starts without one.
      setReason("");
      setSelected({ product_id: picked.id, qty: 1 });
      setFieldErrors({});
    }
  }

  function setQty(next) {
    setFormError("");
    clearField("qty");
    if (product && Number.isFinite(next) && next > product.stock_qty) {
      toast(`Only ${product.stock_qty} ${product.unit} of ${product.name} in stock`);
      setSelected({ ...selected, qty: product.stock_qty });
      return;
    }
    setSelected({ ...selected, qty: next });
  }

  function clearField(name) {
    setFieldErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }

  function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    // Collected together, not one at a time, so a form with two problems says both at once.
    const problems = {};
    if (!qtyOk) problems.qty = `At least ¼ in quarter steps, up to the ${product.stock_qty} on hand.`;
    if (!reason.trim()) {
      problems.reason = `Add a reason for ${product.name}. A write-off without one can't be audited later.`;
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;

    setConfirming(true);
  }

  async function submit() {
    setConfirming(false);
    setSubmitting(true);
    try {
      await api.createDamagedItem({ product_id: selected.product_id, qty_damaged: selected.qty, reason: reason.trim() });
      toast("Damaged item recorded");
      setSelected(null);
      setReason("");
      setListError("");
      setFieldErrors({});
      await refresh();
    } catch (err) {
      const message = handleApiError(err, "Couldn't record the damaged item. Check the details and try again.");
      if (message) setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoid(entry) {
    setVoiding(null);
    setListError("");
    try {
      await api.voidDamagedItem(entry.id);
      voidedToast("Damaged item voided", { isAdmin, navigate, group: "damaged_items" });
      await refresh();
    } catch (err) {
      const message = handleApiError(err, "Couldn't void the entry. Try again.");
      if (message) setListError(message);
      // A 409 means someone already voided it: the list is stale, so reload it.
      if (err instanceof ApiError && err.status === 409) await refresh();
    }
  }

  return (
    <div>
      <PageHeader
        title="Damaged Items"
        description="Track and log damaged inventory"
        icon={TriangleAlert}
        tone="warning"
      />

      {loading && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" aria-busy="true" aria-label="Loading damaged items">
          <Skeleton className="h-64 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      )}

      {loadError && <LoadError message={loadError} onRetry={load} />}

      {!loading && !loadError && (
        <>
          <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-lg bg-surface p-5">
              <h2 className="text-headline text-label">Report damage</h2>

              <div className="space-y-1.5">
                <Label htmlFor="dmg-item-search">Add item</Label>
                <SalesItemPicker
                  id="dmg-item-search"
                  products={stocked}
                  onPick={handlePick}
                  blockedReason={blockedReason}
                  note={onHandNote}
                />
                <p className="text-footnote text-label-2">
                  Type to search, then click an item or press Enter to select it.
                </p>
              </div>
            </section>

            <section className="overflow-hidden rounded-lg bg-surface" aria-labelledby="current-report-heading">
              <div className="flex items-center justify-between gap-3 px-5 pt-5">
                <h2 id="current-report-heading" className="text-headline text-label">
                  Current report
                </h2>
                <Button
                  type="button"
                  variant="tertiary"
                  size="dense"
                  onClick={() => {
                    setFormError("");
                    setSelected(null);
                    setReason("");
                  }}
                  disabled={!selected}
                >
                  Clear
                </Button>
              </div>

              {!selected || !product ? (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <IconTile icon={TriangleAlert} tone="warning" size="lg" />
                  <p className="text-callout text-label-2">No item selected yet.</p>
                  <p className="text-footnote text-label-2">Search for the damaged item to start the report.</p>
                </div>
              ) : (
                <div className="mt-3 space-y-2 border-t border-separator px-5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-body text-label">{product.name}</p>
                      <p className="tabular text-footnote text-label-2">
                        {product.stock_qty} {product.unit} on hand
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      className="-mr-2 -mt-1.5"
                      onClick={() => {
                        setSelected(null);
                        setReason("");
                        setFieldErrors({});
                      }}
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
                      onClick={() => setQty(Math.max(QUARTER, (Number.isFinite(selected.qty) ? selected.qty : QUARTER) - 1))}
                      disabled={!(selected.qty > QUARTER)}
                      aria-label="Decrease quantity"
                    >
                      <Minus size={18} strokeWidth={1.75} />
                    </Button>
                    <Input
                      type="number"
                      step="0.25"
                      min="0.25"
                      max={product.stock_qty}
                      inputMode="decimal"
                      value={Number.isFinite(selected.qty) ? selected.qty : ""}
                      onChange={(e) => setQty(e.target.value === "" ? NaN : Number(e.target.value))}
                      className="tabular h-9 w-16 min-w-0 text-center"
                      aria-label={`Quantity damaged of ${product.name}`}
                      aria-invalid={fieldErrors.qty ? "true" : undefined}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="size-9"
                      onClick={() => setQty((Number.isFinite(selected.qty) ? selected.qty : 0) + 1)}
                      aria-label="Increase quantity"
                    >
                      <Plus size={18} strokeWidth={1.75} />
                    </Button>
                  </div>
                  <FieldError>{fieldErrors.qty}</FieldError>

                  {/* key: picking a different item starts a fresh box, with the cursor in it */}
                  <div key={product.id} className="space-y-1.5 pt-1">
                    <Label htmlFor="dmg-reason">Reason for {product.name}</Label>
                    <Input
                      id="dmg-reason"
                      value={reason}
                      onChange={(e) => {
                        setFormError("");
                        clearField("reason");
                        setReason(e.target.value);
                      }}
                      placeholder="e.g., Breakage, Expiration"
                      autoComplete="off"
                      autoFocus
                      aria-invalid={fieldErrors.reason ? "true" : undefined}
                    />
                    <FieldError>{fieldErrors.reason}</FieldError>
                  </div>
                </div>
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
                  <p className="text-footnote text-label-2">Stock written off</p>
                  <p className="tabular text-title-2 text-label">
                    {qtyOk ? selected.qty : 0} {product ? product.unit : "units"}
                  </p>
                </div>
                <Button type="submit" loading={submitting} disabled={!selected}>
                  Report damage
                </Button>
              </div>
            </section>
          </form>

          <section className="mt-8">
            <div className="mb-2 flex items-center justify-between gap-3 px-4">
              <h2 className="text-footnote font-semibold uppercase tracking-wide text-label">Damage log</h2>
            </div>

            <ListSearch
              search={entriesSearch}
              onSearch={(q) => loadLog(1, q)}
              label="Search damage log"
              placeholder="Search item"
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

            {entries.length === 0 ? (
              <EmptyState
                icon={TriangleAlert}
                tone="warning"
                title={entriesSearch ? `No entries match "${entriesSearch}".` : "No damaged items recorded yet."}
                hint={entriesSearch ? "Try an item's name or a reason." : "Use the form to report a damaged item."}
              />
            ) : (
              <ul className="space-y-2">
                {entries.map((d) => (
                  <RecentRow
                    key={d.id}
                    title={d.product_name}
                    detail={d.reason}
                    meta={`${formatDateTime(d.created_at)}${d.user_id === Number(user?.id) ? " · You" : ""}`}
                    amount={`×${d.qty_damaged}`}
                    onView={() => setViewing(d)}
                    viewLabel={`View damaged item ${d.product_name}`}
                    onVoid={canVoid(d) ? () => setVoiding(d) : undefined}
                    voidLabel={`Void damaged item ${d.product_name}`}
                  />
                ))}
              </ul>
            )}

            <Pager
              page={entriesPage}
              total={entriesTotal}
              onPage={(next) => loadLog(next, entriesSearch)}
              noun="entries"
              pageSize={LOG_PAGE_SIZE}
            />

            {!isAdmin && entries.some((d) => !canVoid(d)) && (
              <p className="mt-2 px-4 text-footnote text-label-2">You can void only the entries you recorded.</p>
            )}
          </section>
        </>
      )}

      <TransactionDetails
        open={!!viewing}
        onOpenChange={(open) => !open && setViewing(null)}
        title={viewing?.product_name ?? "Damaged item"}
        details={
          viewing
            ? [
                ["Quantity damaged", String(viewing.qty_damaged)],
                ["Reason", viewing.reason || "—"],
                ["Date", formatDateTime(viewing.created_at)],
                ["Recorded by", recordedBy(viewing.recorded_by_role)]
              ]
            : []
        }
        onVoid={
          viewing && canVoid(viewing)
            ? () => {
                setVoiding(viewing);
                setViewing(null);
              }
            : undefined
        }
        voidLabel="Void entry"
      />

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Report this damage?"
        description={`1 item, ${selected?.qty ?? ""} ${product?.unit ?? "units"} of ${product?.name ?? "item"} will be written off and taken out of stock. Reason: ${reason.trim()}`}
        confirmLabel="Report damage"
        confirmVariant="primary"
        onConfirm={submit}
      />

      <ConfirmDialog
        open={!!voiding}
        onOpenChange={(open) => !open && setVoiding(null)}
        title={`Void ${voiding?.product_name ?? ""} ×${voiding?.qty_damaged ?? ""}?`}
        description="The quantity is added back to stock, and the void is recorded in the audit log."
        confirmLabel="Void entry"
        onConfirm={() => handleVoid(voiding)}
      />
    </div>
  );
}
