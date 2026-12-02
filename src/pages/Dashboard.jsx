import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Snowflake, CircleAlert, CircleCheck, LayoutDashboard, TriangleAlert } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { formatPeso } from "../lib/format";
import StatCard from "../components/StatCard";
import PageHeader from "../components/PageHeader";
import IconTile from "../components/IconTile";
import ShowAllToggle from "../components/ShowAllToggle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

// Lists on the dashboard show this many rows; the rest are behind "Show all".
const LIST_LIMIT = 5;

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const [showAllLow, setShowAllLow] = useState(false);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Frozen Capital loads on its own so a failure here never hides the rest of the dashboard.
  const [frozenData, setFrozenData] = useState(null);
  const [frozenFailed, setFrozenFailed] = useState(false);

  function load() {
    setLoading(true);
    setError("");
    setFrozenFailed(false);
    api
      .listProducts()
      .then(setProducts)
      .catch(() => setError("Couldn't load inventory figures."))
      .finally(() => setLoading(false));
    api
      .getFrozenCapital()
      .then(setFrozenData)
      .catch(() => setFrozenFailed(true));
  }

  useEffect(load, []);

  const totalStockValue = products.reduce(
    (sum, p) => sum + Number(p.cost_per_unit) * p.stock_qty,
    0
  );
  const lowStock = products.filter((p) => p.stock_qty <= p.reorder_point);

  const frozenItems = (frozenData?.results ?? [])
    .filter((r) => r.is_frozen)
    .sort((a, b) => Number(b.capital_tied) - Number(a.capital_tied));
  // Sum in whole centavos so the total never picks up float error.
  const frozenCents = frozenItems.reduce((sum, r) => sum + Math.round(Number(r.capital_tied) * 100), 0);
  const frozenSample = frozenData?.source === "sample";

  return (
    <div>
      <PageHeader
        title="Dashboard"
        icon={LayoutDashboard}
        tone="accent"
        actions={
          <>
            <Button asChild size="dense">
              <Link to="/sales">New sale</Link>
            </Button>
            {/* Purchases are admin-only, so staff get no link to a page that refuses them. */}
            {isAdmin && (
              <Button asChild variant="secondary" size="dense">
                <Link to="/purchases">New purchase</Link>
              </Button>
            )}
          </>
        }
      />

      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Skeleton className="h-[88px] rounded-lg" />
            <Skeleton className="h-[88px] rounded-lg" />
            <Skeleton className="h-[88px] rounded-lg" />
          </div>
          <Skeleton className="h-40 rounded-lg" />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center">
          <CircleAlert size={28} strokeWidth={1.75} className="text-danger-text" aria-hidden="true" />
          <p className="text-callout text-label-2">{error}</p>
          <Button variant="secondary" size="dense" onClick={load}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Total stock value" value={formatPeso(totalStockValue)} />
            <Link to="/inventory?filter=low" className="block rounded-lg" aria-label={`Low stock items: ${lowStock.length}. View in Inventory`}>
              <StatCard
                label="Low stock items"
                value={lowStock.length}
                badge={lowStock.length > 0 ? { label: "Needs attention", variant: "warning" } : undefined}
              />
            </Link>
            <StatCard
              label="Frozen capital"
              value={frozenData ? formatPeso(frozenCents / 100) : "—"}
              badge={
                frozenFailed
                  ? { label: "Unavailable", variant: "neutral" }
                  : frozenSample
                    ? { label: "Sample data", variant: "warning" }
                    : undefined
              }
            />
          </div>

          <section className="rounded-lg bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconTile icon={TriangleAlert} tone="warning" size="sm" />
                <h2 className="text-headline text-label">Low stock</h2>
              </div>
              <ShowAllToggle
                total={lowStock.length}
                limit={LIST_LIMIT}
                expanded={showAllLow}
                onToggle={() => setShowAllLow((v) => !v)}
                noun="items"
                className="-mr-3 mt-0"
              />
            </div>
            {lowStock.length === 0 ? (
              <p className="mt-3 flex items-center gap-2 text-callout text-label-2">
                <IconTile icon={CircleCheck} tone="success" size="sm" />
                Everything is above its reorder point.
              </p>
            ) : (
              <ul className="mt-2">
                {(showAllLow ? lowStock : lowStock.slice(0, LIST_LIMIT)).map((p) => (
                  <li
                    key={p.id}
                    className="flex min-h-11 items-center justify-between gap-3 border-b border-separator last:border-b-0"
                  >
                    <span className="min-w-0 py-2">
                      <span className="block text-body-dense text-label">{p.name}</span>
                      <span className="tabular block text-footnote text-label-2">
                        {p.stock_qty} left · reorder at {p.reorder_point}
                      </span>
                    </span>
                    <Badge variant={p.stock_qty <= 0 ? "danger" : "warning"} className="shrink-0">
                      {p.stock_qty <= 0 ? "Out of stock" : "Low stock"}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-lg bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconTile icon={Snowflake} tone="frozen" size="sm" />
                <h2 className="text-headline text-label">Frozen capital</h2>
              </div>
              <Button asChild variant="tertiary" size="dense">
                <Link to="/analytics">View analytics</Link>
              </Button>
            </div>
            {frozenFailed ? (
              <p className="mt-2 text-callout text-label-2">Couldn't load Frozen Capital results.</p>
            ) : !frozenData ? (
              <Skeleton className="mt-3 h-11 w-full" />
            ) : (
              <>
                {frozenSample && (
                  <p className="mt-2 text-footnote text-warning-text">
                    Sample data. The model hasn't been trained yet, so these flags are placeholders.
                  </p>
                )}
                {frozenItems.length === 0 ? (
                  <p className="mt-2 text-callout text-label-2">No items are flagged as frozen.</p>
                ) : (
                  <ul className="mt-2">
                    {frozenItems.slice(0, LIST_LIMIT).map((r) => (
                      <li
                        key={r.product_id}
                        className="flex min-h-11 items-center justify-between gap-3 border-b border-separator last:border-b-0"
                      >
                        <span className="text-body-dense text-label">{r.product_name}</span>
                        <span className="flex items-center gap-2">
                          <span className="tabular text-footnote text-label-2">{formatPeso(r.capital_tied)}</span>
                          <Badge variant="frozen">Frozen</Badge>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
