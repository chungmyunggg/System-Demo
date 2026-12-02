import { memo, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Plus, Search, Ellipsis, PackageOpen, Package, ArrowUp, ArrowDown } from "lucide-react";
import { api, ApiError, DAMAGED_PAGE_LIMIT } from "../lib/api";
import { formatPeso, formatProductCode } from "../lib/format";
import { byRecency, isStocked } from "../lib/products";
import { useAuth } from "../context/AuthContext";
import ProductFormModal from "../components/ProductFormModal";
import PageHeader from "../components/PageHeader";
import ConfirmDialog from "../components/ConfirmDialog";
import { EmptyState, LoadError } from "../components/StateMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Combobox } from "@/components/ui/combobox";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import Pager, { pageBounds } from "../components/Pager";

const ALL_ITEMS = "All items";
const ALL_SUPPLIERS = ""; // Combobox value for "All suppliers"

const isLow = (p) => p.stock_qty <= p.reorder_point; // same rule as the Dashboard's Low stock card
const isUnpriced = (p) => p.selling_price == null;
const VIEWS = ["all", "low", "unpriced", "damaged", "off"];
// Inventory pages in the browser, unlike the history screens, which ask the server for one
// page at a time: the whole catalogue is fetched, and still filtered, sorted, counted and
// totalled in one piece, because the category totals, the chip counts and the search by
// product code all need every row. Only a page of them reaches the DOM, which is where the
// cost was — laying out 694 rows, not fetching or sorting them.

// What each sortable column compares. A missing selling price sorts last in either direction.
const SORT_VALUES = {
  name: (p) => p.name.toLowerCase(),
  stock: (p) => p.stock_qty,
  cost: (p) => Number(p.cost_per_unit),
  price: (p) => (p.selling_price == null ? null : Number(p.selling_price))
};
const SORT_OPTIONS = [
  { value: "", label: "Most recent first" },
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
  { value: "stock:asc", label: "Stock, lowest first" },
  { value: "stock:desc", label: "Stock, highest first" },
  { value: "cost:asc", label: "Cost, lowest first" },
  { value: "cost:desc", label: "Cost, highest first" },
  { value: "price:asc", label: "Selling price, lowest first" },
  { value: "price:desc", label: "Selling price, highest first" }
];

function compareBy(sort) {
  const [key, dir] = sort.split(":");
  const value = SORT_VALUES[key];
  const sign = dir === "desc" ? -1 : 1;
  return (a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return x < y ? -sign : x > y ? sign : 0;
  };
}

// A column header that sorts: first click ascending, second descending, third back to default.
function SortHead({ label, sortKey, sort, onSort, className }) {
  const [activeKey, dir] = sort.split(":");
  const active = activeKey === sortKey;
  return (
    <TableHead className={className} aria-sort={active ? (dir === "desc" ? "descending" : "ascending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(!active ? `${sortKey}:asc` : dir === "asc" ? `${sortKey}:desc` : "")}
        className="inline-flex items-center gap-1 rounded-sm uppercase tracking-wide"
      >
        {label}
        {active && (dir === "desc" ? <ArrowDown size={14} aria-hidden="true" /> : <ArrowUp size={14} aria-hidden="true" />)}
      </button>
    </TableHead>
  );
}

// How much of a category is on the shelf, broken down by unit: a category mixes units —
// Cement is sold by the bag and by the kilo — and one figure adding bags to kilos would mean
// nothing. Totals in cents, the way the Purchases cart does, so the pesos stay exact.
function categoryTotals(rows) {
  const byUnit = new Map();
  let cents = 0;
  for (const p of rows) {
    byUnit.set(p.unit, (byUnit.get(p.unit) ?? 0) + p.stock_qty);
    cents += Math.round(p.stock_qty * Number(p.cost_per_unit) * 100);
  }
  return { byUnit: [...byUnit], capitalTied: cents / 100 };
}

function StockBadge({ product }) {
  if (product.stock_qty <= 0) return <Badge variant="danger">Out of stock</Badge>;
  if (product.stock_qty <= product.reorder_point) return <Badge variant="warning">Low stock</Badge>;
  return <Badge variant="success">In stock</Badge>;
}

// Memoised because there is one of these per row: at 694 products, re-rendering every Radix
// dropdown on each sort or filter click cost ~15% of the click. Measured: with memo, a sort
// re-renders none of them. The props must stay referentially stable for that to hold —
// `product` is the same object across a re-sort, and onEdit/onDelete/onSwitch are setState
// functions. Pass an inline arrow here and this silently stops working.
//
// It is not the main cost of a re-sort: that was moving 694 row subtrees in the DOM, which
// is why only one layout is mounted now (see the table and list below).
const RowMenu = memo(function RowMenu({ product, onEdit, onRemove, onSwitch }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="tertiary" size="icon" className="size-9" aria-label={`Actions for ${product.name}`}>
          <Ellipsis size={20} strokeWidth={1.75} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onEdit(product)}>Edit</DropdownMenuItem>
        {/* Switching on blocks nothing, so it needs no confirming; switching off asks first.
            Same split as SupplierActions. */}
        <DropdownMenuItem onSelect={() => onSwitch(product)}>
          {isStocked(product) ? "Switch off" : "Switch on"}
        </DropdownMenuItem>
        {/* Remove is a real DELETE, so it is only offered where the server would allow one:
            an item with no sale, purchase, return, write-off or analysis row behind it —
            in practice one just added by mistake. Everything else is switched off instead.
            Offering it anyway is what made the old Delete look like it did nothing. */}
        {product.is_removable && (
          <DropdownMenuItem destructive onSelect={() => onRemove(product)}>
            Remove
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

export default function Products() {
  const { isAdmin } = useAuth();
  // Which layout React actually mounts. Same 768px line as the md: classes below.
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // product being edited, or "new"
  const [removing, setRemoving] = useState(null); // product awaiting Remove confirmation
  const [switchingOff, setSwitchingOff] = useState(null); // product awaiting Switch off confirmation
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState(ALL_ITEMS);
  const [supplier, setSupplier] = useState(ALL_SUPPLIERS);
  const [sort, setSort] = useState("");
  const [page, setPage] = useState(1);
  // The filters this page number belongs to; see the paging block below.
  const [pagedKey, setPagedKey] = useState("");
  // Cost and supplier are admin business, and rarely needed: the table hides them until asked.
  const [showMore, setShowMore] = useState(false);
  // The stock view lives in the URL so the Dashboard's Low stock card can link straight to it.
  const [params, setParams] = useSearchParams();
  const view = VIEWS.includes(params.get("filter")) ? params.get("filter") : "all";
  const setView = (next) => setParams(next === "all" ? {} : { filter: next }, { replace: true });
  // product id -> supplier names, built from purchase history (admin only; see supplierNamesOf)
  const [suppliersByProduct, setSuppliersByProduct] = useState({});
  const [suppliers, setSuppliers] = useState([]);
  const [supplierHint, setSupplierHint] = useState("");
  // product id -> units written off, summed from the damaged-item entries the server sends
  // (it leaves out voided ones, so a reversed write-off drops back out of the count).
  const [damagedByProduct, setDamagedByProduct] = useState({});
  const [damagedCapped, setDamagedCapped] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await api.listProducts();
      setProducts(data);
    } catch (err) {
      setError("Couldn't load products.");
    } finally {
      setLoading(false);
    }
    await Promise.all([loadSuppliers(), loadDamaged()]);
  }

  // The Damaged column. Open to staff as well as admins, unlike the supplier info, because
  // the write-off list is. A failure here must never break the inventory list either: the
  // column just reads as a dash throughout.
  async function loadDamaged() {
    try {
      const { items, total } = await api.listDamagedItems({ limit: DAMAGED_PAGE_LIMIT });
      const byProduct = {};
      for (const entry of items) {
        byProduct[entry.product_id] = (byProduct[entry.product_id] ?? 0) + entry.qty_damaged;
      }
      setDamagedByProduct(byProduct);
      setDamagedCapped(total > items.length);
    } catch {
      setDamagedByProduct({});
      setDamagedCapped(false);
    }
  }

  // A product names its own supplier, but only if someone set one, so the suppliers of the
  // (non-voided) purchases that include it still answer for the rest — see supplierNamesOf.
  // The registered list is also what the Add item form offers. Both are admin-only, and a
  // failure here must never break the inventory list: the filter just stays disabled and says why.
  async function loadSuppliers() {
    if (!isAdmin) {
      setSupplierHint("The supplier filter is available to admins.");
      return;
    }
    try {
      const [registered, { items: purchases }] = await Promise.all([api.listSuppliers(), api.listPurchases()]);
      setSuppliers(registered);
      const byProduct = {};
      for (const purchase of purchases) {
        for (const item of purchase.items) {
          (byProduct[item.product_id] ??= new Set()).add(purchase.supplier_name);
        }
      }
      setSuppliersByProduct(Object.fromEntries(Object.entries(byProduct).map(([id, names]) => [id, [...names].sort()])));
      setSupplierHint("No item names a supplier yet.");
    } catch {
      setSupplierHint("Couldn't load supplier info.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRemove(product) {
    setRemoving(null);
    try {
      await api.deleteProduct(product.id);
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      toast(`Removed ${product.name}`);
    } catch (err) {
      // A refused delete read as a success: the same grey one-line toast, gone in three seconds,
      // while the row stayed where it was. So it looked like the button did nothing. Held open
      // until dismissed, in the danger colour, because the admin has to read this one.
      const failed = {
        className: "text-danger-text",
        duration: Infinity,
        action: { label: "Dismiss", onClick: () => {} }
      };
      if (err instanceof ApiError && err.status === 409) {
        // Reachable only if the item gained a record since this list was loaded — someone
        // sold it on another till, or an analysis run finished. Says what to do instead.
        toast(`Can't remove ${product.name}: it now has records against it. Switch it off instead.`, failed);
      } else {
        toast(err instanceof ApiError && typeof err.detail === "string" ? err.detail : "Remove failed. Try again.", failed);
      }
    }
  }

  // Switching on goes straight through; switching off is confirmed first, so this is called
  // either from the dialog or directly from the menu.
  async function handleSetActive(product, isActive) {
    setSwitchingOff(null);
    try {
      const updated = await api.setProductActive(product.id, isActive);
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      toast(isActive ? `Switched on ${updated.name}` : `Switched off ${updated.name}`);
    } catch (err) {
      toast(
        err instanceof ApiError && typeof err.detail === "string" ? err.detail : "Couldn't update the item. Try again.",
        { className: "text-danger-text", duration: Infinity, action: { label: "Dismiss", onClick: () => {} } }
      );
    }
  }

  // Stable identity matters here: RowMenu is memoised and there is one per row.
  const handleSwitch = useCallback((product) => {
    if (isStocked(product)) setSwitchingOff(product);
    else handleSetActive(product, true);
  }, []);

  const categories = [ALL_ITEMS, ...new Set(products.map((p) => p.category))];
  // Suppliers of a product: the one it names, else whoever its purchases came from. An item
  // added before there was a supplier field names nobody, so the history still has to answer.
  const supplierNamesOf = (p) => {
    const named = suppliers.find((s) => s.id === p.supplier_id)?.name;
    return named ? [named] : suppliersByProduct[p.id] ?? [];
  };
  // 0 means none ever: a write-off is always more than nothing and a voided one is not sent.
  const damagedOf = (p) => damagedByProduct[p.id] ?? 0;
  // What each chip narrows the list to. `damaged` reads the write-off map, so this belongs
  // here rather than beside VIEWS. Same cap as the Damaged column it agrees with: an item
  // written off before the latest DAMAGED_PAGE_LIMIT entries is missing from both.
  const matchesView = {
    low: isLow,
    unpriced: isUnpriced,
    damaged: (p) => damagedOf(p) > 0
  };
  const supplierNames = [...new Set(products.flatMap(supplierNamesOf))].sort();
  const hasSupplierData = supplierNames.length > 0;
  // The everyday list is what the shop still stocks. A switched-off item is not a problem to
  // fix, so it would only be noise on every page of a 694-item inventory; it is reachable
  // through its own chip, which is the one view that shows nothing else.
  const stocked = products.filter(isStocked);
  const listed = view === "off" ? products.filter((p) => !isStocked(p)) : stocked;
  const filtered = listed.filter(
    (p) =>
      (activeCategory === ALL_ITEMS || p.category === activeCategory) &&
      (supplier === ALL_SUPPLIERS || supplierNamesOf(p).includes(supplier)) &&
      (view === "all" || view === "off" || matchesView[view](p)) &&
      // The padded form, so both "046" and "46" find item 46.
      (p.name.toLowerCase().includes(search.toLowerCase()) ||
        formatProductCode(p.product_code).includes(search.trim()))
  );
  // Sorted whatever the column, because the default order is a sort too: most recently
  // handled first, so Inventory opens on what the shop has been selling, buying and writing
  // off rather than on the top of the alphabet (same rule as the item pickers).
  filtered.sort(sort ? compareBy(sort) : byRecency);
  // Paging. Any change to what is being listed goes back to page 1: page 6 of a list that now
  // has two pages is an empty table, and after clicking Stock you want the lowest stock, not
  // the middle of the new order. Done during the render that notices the change rather than in
  // an effect, so the stale page is never painted. Math.min covers the counts changing on their
  // own — deleting the last item on the last page.
  const pagedNow = JSON.stringify([search, activeCategory, supplier, view, sort]);
  if (pagedNow !== pagedKey) {
    setPagedKey(pagedNow);
    setPage(1);
  }
  const { current, from, to } = pageBounds(filtered.length, page);
  const visible = filtered.slice(from, to);
  const lowCount = stocked.filter(isLow).length;
  const unpricedCount = stocked.filter(isUnpriced).length;
  // Items with a write-off against them, not the number of write-offs.
  const damagedCount = stocked.filter(matchesView.damaged).length;
  const switchedOffCount = products.length - stocked.length;
  const moreColumns = isAdmin && showMore;
  const sortOptions = SORT_OPTIONS.filter((o) => isAdmin || !o.value.startsWith("cost"));
  const filtering = search !== "" || activeCategory !== ALL_ITEMS || supplier !== ALL_SUPPLIERS || view !== "all";
  const { byUnit, capitalTied } = categoryTotals(filtered);
  // Capital tied up only while cost is on show: it is the one figure here the cashier's view
  // has no business with, and in that mode the per-item costs are already on screen.
  const summary = [
    `${filtered.length} item${filtered.length === 1 ? "" : "s"}`,
    ...byUnit.map(([unit, qty]) => `${qty} ${unit}`),
    ...(moreColumns ? [`${formatPeso(capitalTied)} tied up`] : [])
  ].join(" · ");

  function clearFilters() {
    setSearch("");
    setActiveCategory(ALL_ITEMS);
    setSupplier(ALL_SUPPLIERS);
    setView("all");
  }

  return (
    <div>
      <PageHeader
        title="Inventory"
        icon={Package}
        tone="warning"
        actions={
          isAdmin && (
            <Button size="dense" onClick={() => setEditing("new")}>
              <Plus /> Add item
            </Button>
          )
        }
      />

      <div className="mb-4 space-y-3">
        {/* Search sits in the same row as the filters. It had a row to itself running the
            full width of the page, which is a lot of box for "cement" and pushed the
            filters, the chips and the table itself further down. From md it takes what the
            filters leave instead; below that it still gets its own line, where a row of
            five controls would not fit anyway. Capped, because left to grow it reaches
            770px on a wide monitor, which is the same complaint again. */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full md:min-w-56 md:max-w-sm md:flex-1">
            <Search
              size={16}
              strokeWidth={1.75}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-label-2"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items"
              aria-label="Search items"
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-52">
            <Combobox
              id="category-filter"
              value={activeCategory}
              onChange={setActiveCategory}
              placeholder="All categories"
              options={[
                { value: ALL_ITEMS, label: "All categories" },
                ...categories.slice(1).map((c) => ({ value: c, label: c }))
              ]}
            />
          </div>
          {isAdmin && (
            // Wider than the other filters: a supplier's registered name is a good deal
            // longer than a category, and the list below copies this width.
            <div className="w-full sm:w-72">
              <Combobox
                id="supplier-filter"
                value={supplier}
                onChange={setSupplier}
                disabled={!hasSupplierData}
                placeholder="All suppliers"
                options={[
                  { value: ALL_SUPPLIERS, label: "All suppliers" },
                  ...supplierNames.map((n) => ({ value: n, label: n }))
                ]}
              />
            </div>
          )}
          <div className="w-full sm:w-52 md:hidden">
            <Combobox id="sort-by" value={sort} onChange={setSort} options={sortOptions} placeholder="Sort by" />
          </div>
          <Button variant="tertiary" size="dense" onClick={clearFilters} disabled={!filtering}>
            Clear filters
          </Button>
          {isAdmin && (
            <Button
              variant="tertiary"
              size="dense"
              className="hidden md:inline-flex"
              aria-pressed={showMore}
              onClick={() => {
                // A hidden column must not keep sorting the table.
                if (showMore && sort.startsWith("cost")) setSort("");
                setShowMore((v) => !v);
              }}
            >
              {showMore ? "Hide cost & supplier" : "Show cost & supplier"}
            </Button>
          )}
        </div>
        {/* Needs-attention chips: pressing one filters, pressing it again clears. Hidden when there is nothing to fix. */}
        {(lowCount > 0 || unpricedCount > 0 || damagedCount > 0 || switchedOffCount > 0 || view !== "all") && (
          <div role="group" aria-label="Needs attention" className="flex flex-wrap gap-2">
            {[
              ["low", "Low stock", lowCount],
              ["unpriced", "Needs pricing", unpricedCount],
              ["damaged", "Has damages", damagedCount],
              // Not something to fix, but it is the only way back to a switched-off item.
              ["off", "Switched off", switchedOffCount]
            ]
              .filter(([value, , count]) => count > 0 || view === value)
              .map(([value, label, count]) => (
                <Button
                  key={value}
                  type="button"
                  size="dense"
                  variant={view === value ? "primary" : "secondary"}
                  aria-pressed={view === value}
                  onClick={() => setView(view === value ? "all" : value)}
                >
                  {label} ({count})
                </Button>
              ))}
          </div>
        )}
        {isAdmin && !hasSupplierData && supplierHint && <p className="text-footnote text-label-2">{supplierHint}</p>}
      </div>

      {/* Counts every item the filters leave, which since paging is more than the table under
          it shows: picking Cement should say how much Cement capital is tied up, not how much of
          it landed on page 1. The pager's "Showing 1-50 of 120" is what squares the two. */}
      {!loading && !error && activeCategory !== ALL_ITEMS && filtered.length > 0 && (
        <p role="status" className="tabular mb-3 text-footnote text-label-2">
          <span className="font-semibold text-label">{activeCategory}</span> — {summary}
        </p>
      )}

      {loading && (
        <div className="space-y-2" aria-busy="true" aria-label="Loading products">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      )}

      {error && <LoadError message={error} onRetry={load} />}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState
          icon={PackageOpen}
          tone="warning"
          title={filtering ? "No items match your search." : "No items yet."}
        >
          {filtering ? (
            <Button variant="secondary" size="dense" onClick={clearFilters}>
              Clear search
            </Button>
          ) : (
            isAdmin && (
              <Button size="dense" onClick={() => setEditing("new")}>
                <Plus /> Add item
              </Button>
            )
          )}
        </EmptyState>
      )}

      {!loading && !error && filtered.length > 0 && (
        <>
          {/* Desktop: table. Gated in JS, not only by CSS: with both layouts mounted the page
              held 1,388 row subtrees for 694 products, and every re-sort had to move all of
              them. The breakpoint matches the md: class that still hides it. */}
          {isDesktop && (
          <div className="hidden rounded-lg bg-surface px-2 py-1 md:block">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {/* sortKey stays "name": the column sorts on the description, not the code. */}
                  <SortHead label="Item Description" sortKey="name" sort={sort} onSort={setSort} />
                  <TableHead>Category</TableHead>
                  {moreColumns && <TableHead>Supplier</TableHead>}
                  <SortHead label="Stock" sortKey="stock" sort={sort} onSort={setSort} className="text-right" />
                  <TableHead className="text-right">Damaged</TableHead>
                  {moreColumns && (
                    <SortHead label="Cost/unit" sortKey="cost" sort={sort} onSort={setSort} className="text-right" />
                  )}
                  <SortHead label="Selling price" sortKey="price" sort={sort} onSort={setSort} className="text-right" />
                  {moreColumns && <TableHead className="text-right">Reorder at</TableHead>}
                  <TableHead className="w-px whitespace-nowrap pl-12 text-right">Status</TableHead>
                  {isAdmin && (
                    <TableHead className="w-11">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-semibold text-label">
                      {/* Beside the description rather than in a column of its own: with
                          cost on show the table already runs to nine columns. */}
                      <span className="tabular font-normal text-label-2">
                        {formatProductCode(p.product_code)}
                        {" · "}
                      </span>
                      {p.name}
                    </TableCell>
                    <TableCell className="text-label-2">{p.category}</TableCell>
                    {moreColumns && (
                      <TableCell className="text-label-2">{supplierNamesOf(p).join(", ") || "—"}</TableCell>
                    )}
                    <TableCell className="text-right">
                      {p.stock_qty} <span className="text-label-2">{p.unit}</span>
                    </TableCell>
                    {/* The unit is in the cell to the left; repeating it here only adds noise. */}
                    <TableCell className="text-right">
                      {damagedOf(p) || <span className="text-label-2">—</span>}
                    </TableCell>
                    {moreColumns && <TableCell className="text-right">{formatPeso(p.cost_per_unit)}</TableCell>}
                    <TableCell className="text-right">
                      {p.selling_price != null ? (
                        formatPeso(p.selling_price)
                      ) : isAdmin ? (
                        <Button
                          type="button"
                          variant="tertiary"
                          size="dense"
                          // -mr-4 cancels the button's own px-4 so the label lands on the
                          // cell's right edge, under the peso figures. With no box to overhang,
                          // only the hover tint reaches into the gutter beside Status.
                          className="-mr-4 text-warning-text"
                          onClick={() => setEditing(p)}
                          aria-label={`Set selling price for ${p.name}`}
                        >
                          Set price
                        </Button>
                      ) : (
                        <span className="text-label-2">Not set</span>
                      )}
                    </TableCell>
                    {moreColumns && <TableCell className="text-right">{p.reorder_point}</TableCell>}
                    <TableCell className="whitespace-nowrap pl-12 text-right">
                      <StockBadge product={p} />
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right">
                        <RowMenu product={p} onEdit={setEditing} onRemove={setRemoving} onSwitch={handleSwitch} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          )}

          {/* Mobile: grouped list */}
          {!isDesktop && (
          <ul className="overflow-hidden rounded-lg bg-surface md:hidden">
            {visible.map((p) => (
              <li
                key={p.id}
                className="flex min-h-14 items-center gap-3 border-b border-separator py-2 pl-4 pr-2 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body text-label">
                    <span className="tabular text-label-2">
                      {formatProductCode(p.product_code)}
                      {" · "}
                    </span>
                    {p.name}
                  </p>
                  {/* Wraps rather than truncating: with a supplier on it the line ran past the
                      ellipsis, and whatever came last — the damaged count — was never read. */}
                  <p className="tabular text-footnote text-label-2">
                    {p.category}
                    {isAdmin && supplierNamesOf(p).length ? ` · ${supplierNamesOf(p).join(", ")}` : ""} · {p.stock_qty}{" "}
                    {p.unit}
                    {/* Right after the stock it came out of, and only when there is some: this line
                        truncates on a phone, and at the end of it the count was never seen. */}
                    {damagedOf(p) ? ` · ${damagedOf(p)} damaged` : ""}
                    {isAdmin ? ` · cost ${formatPeso(p.cost_per_unit)}` : ""} · sells{" "}
                    {p.selling_price == null ? "not set" : formatPeso(p.selling_price)}
                  </p>
                </div>
                <StockBadge product={p} />
                {isAdmin && <RowMenu product={p} onEdit={setEditing} onRemove={setRemoving} onSwitch={handleSwitch} />}
              </li>
            ))}
          </ul>
          )}

          <Pager page={current} total={filtered.length} onPage={setPage} />
        </>
      )}

      {/* Better to say the count is short than to let it quietly be wrong. */}
      {!loading && !error && damagedCapped && (
        <p className="mt-3 text-footnote text-label-2">
          {`Damaged counts only the latest ${DAMAGED_PAGE_LIMIT} write-offs, so an item written off before those reads low.`}
        </p>
      )}

      {editing && (
        <ProductFormModal
          product={editing === "new" ? null : editing}
          categories={[...new Set(products.map((p) => p.category))]}
          // The server refuses a switched-off supplier for a product with a 409 (CLAUDE.md §11),
          // so the picker does not offer one.
          suppliers={suppliers.filter((s) => s.is_active !== false)}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            setProducts((prev) => {
              const exists = prev.some((p) => p.id === saved.id);
              return exists
                ? prev.map((p) => (p.id === saved.id ? saved : p))
                : [...prev, saved];
            });
          }}
        />
      )}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove "${removing?.name ?? ""}"?`}
        description="Nothing has been recorded against it yet, so it goes for good. This can't be undone."
        confirmLabel="Remove"
        onConfirm={() => handleRemove(removing)}
      />

      <ConfirmDialog
        open={!!switchingOff}
        onOpenChange={(open) => !open && setSwitchingOff(null)}
        title={`Switch off "${switchingOff?.name ?? ""}"?`}
        description="It can't be sold, purchased or written off as damaged. Past records keep its name, returns still work, and you can switch it back on."
        confirmLabel="Switch off"
        confirmVariant="primary"
        onConfirm={() => handleSetActive(switchingOff, false)}
      />
    </div>
  );
}
