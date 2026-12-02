import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartNoAxesColumn, Play, Search } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime, formatPeso } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import ConfirmDialog from "../components/ConfirmDialog";
import PageHeader from "../components/PageHeader";
import PreviewBanner from "../components/PreviewBanner";
import { EmptyState, LoadError } from "../components/StateMessage";
import StatCard from "../components/StatCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

const TOP_N = 8;
const PAGE_SIZE = 10; // rows per page in "All products"
const toCents = (money) => Math.round(Number(money) * 100);

// Chart theming through tokens (design.md §6): hairline grid, 12px label-2 ticks, no gradients.
const tick = { fill: "var(--label-2)", fontSize: 12, style: { fontVariantNumeric: "tabular-nums" } };
const tooltipStyle = {
  background: "rgb(var(--surface-raised))",
  border: "none",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-popover)",
  color: "rgb(var(--label))",
  fontSize: 13
};

// null = never sold, or a row from before the features were stored: a dash either way, not 0.
function lastSale(days) {
  if (days === null || days === undefined) return "—";
  if (days === 0) return "Today";
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

// One muted line under the product name: when it last sold and how much moved in 90 days.
function activity(r) {
  const last =
    r.days_since_last_sale === null || r.days_since_last_sale === undefined
      ? "No sale recorded"
      : r.days_since_last_sale === 0
        ? "Sold today"
        : `Last sale ${lastSale(r.days_since_last_sale)}`;
  return r.total_sold_90d === null || r.total_sold_90d === undefined ? last : `${last} · ${r.total_sold_90d} sold in 90 days`;
}
const isAnswered = (item) => item.client_is_frozen !== null && item.client_is_frozen !== undefined;

// What a new run costs, said before it happens. A run writes a fresh set of rows with no review
// answers on them and the screen only ever shows the newest run, so the client's answers are not
// lost but do have to be given again. Written out in full rather than stitched around the count:
// the verb has to agree with it, and two ternaries mid-sentence read worse than three returns.
function runWarning(reviewed) {
  if (reviewed === 0) return "This replaces the results on screen with a fresh run.";
  if (reviewed === 1)
    return "This starts a new run. The one answer reviewed on this run stays in the records but leaves the screen, and that product comes back unreviewed.";
  return `This starts a new run. The ${reviewed} answers reviewed on this run stay in the records but leave the screen, and those products come back unreviewed.`;
}

// "Needs review" is the client's queue: products they have not answered yet.
const FILTERS = {
  all: { label: "All", test: () => true },
  frozen: { label: "Frozen", test: (r) => !!r.is_frozen },
  not_frozen: { label: "Not frozen", test: (r) => !r.is_frozen },
  review: { label: "Needs review", test: (r) => !isAnswered(r) }
};

// null days (never sold, or an older run) sort last rather than first.
const SORTS = {
  priority: {
    label: "Frozen first",
    compare: (a, b) => Number(!!b.is_frozen) - Number(!!a.is_frozen) || toCents(b.capital_tied) - toCents(a.capital_tied)
  },
  capital: { label: "Capital tied", compare: (a, b) => toCents(b.capital_tied) - toCents(a.capital_tied) },
  name: { label: "Name (A–Z)", compare: (a, b) => a.product_name.localeCompare(b.product_name) },
  stale: {
    label: "Longest since last sale",
    compare: (a, b) => (b.days_since_last_sale ?? -1) - (a.days_since_last_sale ?? -1)
  }
};

const shortName = (name, max) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);

// Product names drawn from the chart's left edge, so they share a line with the card heading.
// Recharts anchors category ticks at the bar side by default, which right-aligns them and leaves
// a ragged left edge however wide the gutter is.
function NameTick({ y, payload, max }) {
  return (
    <text x={0} y={y} dy={4} textAnchor="start" fill={tick.fill} fontSize={tick.fontSize}>
      {shortName(payload.value, max)}
    </text>
  );
}

function StatusBadge({ item }) {
  // Only Frozen is coloured, so the products that matter are the ones the eye lands on.
  return item.is_frozen ? (
    <Badge variant="frozen">Frozen</Badge>
  ) : (
    <span className="text-footnote text-label-2">Not frozen</span>
  );
}

// The client's answer, kept apart from the model's flag. An answer can be changed but not taken
// back (the API takes only 0 or 1), so "Not answered" is a placeholder, not a choice.
// `edge` is the side of its column the answer sits against: "start" in the desktop table, "end"
// in the phone list. A tertiary button carries px-4, so the label is pulled out onto that edge
// whenever the button is the outermost thing there.
function ClientAnswer({ item, canReview, saving, hint, onChange, edge = "start" }) {
  const [editing, setEditing] = useState(false);
  const answered = isAnswered(item);
  if (!canReview) {
    return answered ? (
      <StatusBadge item={{ is_frozen: item.client_is_frozen }} />
    ) : (
      <span className="text-footnote text-label-2">Not answered</span>
    );
  }
  // The dropdown only appears when asked for, so a page of rows is not a page of dropdowns.
  if (!editing) {
    // title on the wrapper: a disabled button gets no hover events, so it cannot carry the hint itself.
    return (
      <div className="flex items-center gap-2" title={(saving || item.id == null) && hint ? hint : undefined}>
        {answered && <StatusBadge item={{ is_frozen: item.client_is_frozen }} />}
        <Button
          variant="tertiary"
          size="dense"
          className={edge === "end" ? "-mr-4" : answered ? undefined : "-ml-4"}
          onClick={() => setEditing(true)}
          disabled={saving || item.id == null}
          aria-label={`${answered ? "Change" : "Review"} the client's answer for ${item.product_name}`}
        >
          {answered ? "Change" : "Review"}
        </Button>
      </div>
    );
  }
  return (
    <Select
      defaultOpen
      value={answered ? String(item.client_is_frozen) : ""}
      onValueChange={(v) => {
        setEditing(false);
        onChange(item, Number(v));
      }}
      onOpenChange={(open) => !open && setEditing(false)}
    >
      <SelectTrigger className="h-11 w-40 md:h-9" aria-label={`Client's answer for ${item.product_name}`}>
        <SelectValue placeholder="Not answered" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="1">Frozen</SelectItem>
        <SelectItem value="0">Not frozen</SelectItem>
      </SelectContent>
    </Select>
  );
}

export default function Analytics() {
  const { isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [asking, setAsking] = useState(false); // awaiting the confirm popup for a new run
  const [savingId, setSavingId] = useState(null); // result whose review is being saved
  const [query, setQuery] = useState("");
  const [pickedFilter, setFilter] = useState(null); // null = choose for them (see `filter` below)
  const [sort, setSort] = useState("priority");
  const [page, setPage] = useState(0);
  // The chart's name column gives way on a phone, where 150px left the bars almost no room.
  const wide = useMediaQuery("(min-width: 768px)");

  // 401 means the session is gone: send the user back to login. Otherwise show the server's sentence.
  function messageFor(err, fallback) {
    if (err instanceof ApiError && err.status === 401) {
      logout();
      navigate("/login");
      return null;
    }
    return err instanceof ApiError && typeof err.detail === "string" ? err.detail : fallback;
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(await api.getFrozenCapital());
    } catch (err) {
      const message = messageFor(err, "Couldn't load Frozen Capital results.");
      if (message) setError(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRun() {
    setAsking(false);
    setRunning(true);
    try {
      setData(await api.runFrozenCapital());
      toast("Analysis complete");
    } catch (err) {
      // Until the model is trained the server answers 503 with an explanation; show it as written.
      const message = messageFor(err, "Couldn't run the analysis. Try again.");
      if (message) toast(message);
    } finally {
      setRunning(false);
    }
  }

  async function handleReview(item, value) {
    if (value === item.client_is_frozen) return;
    setSavingId(item.id);
    try {
      // The server returns the updated row in the list's own shape, so it drops straight in.
      const updated = await api.reviewFrozenCapital(item.id, value);
      setData((d) => ({ ...d, results: d.results.map((r) => (r.id === updated.id ? updated : r)) }));
      toast("Answer saved");
    } catch (err) {
      const message = messageFor(err, "Couldn't save the answer. Try again.");
      if (message) toast(message);
    } finally {
      setSavingId(null);
    }
  }

  const results = data ? [...data.results].sort(SORTS.capital.compare) : [];
  const frozen = results.filter((r) => r.is_frozen);
  const frozenCents = frozen.reduce((sum, r) => sum + toCents(r.capital_tied), 0);
  // The chart answers "where is the money stuck": the biggest frozen items, not the biggest items.
  const chartRows = frozen.slice(0, TOP_N).map((r) => ({ name: r.product_name, capital: Number(r.capital_tied) }));

  // The table: search + filter, then sort, then one page. The stat cards and chart above use all results.
  // An admin with unanswered products starts on the review queue; everyone else on the full list.
  const toReview = results.filter(FILTERS.review.test).length;
  const filter = pickedFilter ?? (isAdmin && data?.source !== "sample" && toReview > 0 ? "review" : "all");
  const needle = query.trim().toLowerCase();
  const matching = results.filter(
    (r) => FILTERS[filter].test(r) && (!needle || r.product_name.toLowerCase().includes(needle))
  );
  const sorted = [...matching].sort(SORTS[sort].compare);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = sorted.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const filtering = filter !== "all" || needle !== "";
  const reviewedCount = results.filter(isAnswered).length;
  // Why the Review button is off, shown as a hover hint.
  const reviewHint = (r) =>
    data.source === "sample"
      ? "Sample data. Run the analysis first to review products."
      : savingId === r.id
        ? "Saving…"
        : undefined;

  return (
    <div>
      <PageHeader
        title="Analytics"
        icon={ChartNoAxesColumn}
        tone="frozen"
        description="Stock that is tying up capital"
        actions={
          (isAdmin || data?.generated_at) && (
            <div className="flex flex-wrap items-center gap-3">
              {/* When the figures below were produced. It was a stat card, but it is not a
                  figure, and its date wrapped onto two lines and broke the row of cards. */}
              {data?.generated_at && (
                <p className="tabular text-footnote text-label-2">Last run {formatDateTime(data.generated_at)}</p>
              )}
              {isAdmin && (
                <Button size="dense" onClick={() => setAsking(true)} loading={running} disabled={loading || !!error}>
                  {!running && <Play />} Run analysis
                </Button>
              )}
            </div>
          )
        }
      />

      {data?.source === "sample" && (
        <PreviewBanner>
          Sample data. The Frozen Capital model hasn't been trained yet, so the Frozen flags below are placeholders, not
          predictions. Capital figures and sales activity are real.
        </PreviewBanner>
      )}

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading analytics">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Skeleton className="col-span-2 h-[88px] rounded-lg sm:col-span-1" />
            <Skeleton className="h-[88px] rounded-lg" />
            <Skeleton className="h-[88px] rounded-lg" />
          </div>
          <Skeleton className="h-72 rounded-lg" />
          <Skeleton className="h-48 rounded-lg" />
        </div>
      )}

      {error && <LoadError message={error} onRetry={load} />}

      {!loading && !error && data && results.length === 0 && (
        <EmptyState
          icon={ChartNoAxesColumn}
          tone="frozen"
          title="No products to analyse yet."
          hint="Add items in Inventory first."
        />
      )}

      {!loading && !error && data && results.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-1">
              <StatCard label="Capital tied in frozen items" value={formatPeso(frozenCents / 100)} />
            </div>
            <StatCard label="Items flagged" value={`${frozen.length} of ${results.length}`} />
            <StatCard
              label="Reviewed by client"
              value={data.source === "sample" ? "—" : `${results.filter(isAnswered).length} of ${results.length}`}
            />
          </div>

          <section className="rounded-lg bg-surface p-5">
            <h2 className="text-headline text-label">Frozen capital by product</h2>
            {chartRows.length === 0 ? (
              <p className="mt-2 text-callout text-label-2">No items are flagged as frozen.</p>
            ) : (
              <>
                <p className="text-footnote text-label-2">
                  Pesos (₱), top {chartRows.length} of {frozen.length} frozen {frozen.length === 1 ? "product" : "products"}
                </p>
                <div
                  className="mt-4"
                  role="img"
                  aria-label="Bar chart of capital tied in the largest frozen products. The full figures are in the table below."
                >
                  <ResponsiveContainer width="100%" height={Math.max(120, chartRows.length * 40)}>
                    {/* No value axis or grid: each bar is labelled with its own figure, and on a
                        phone the axis ticks ran into one another. */}
                    <BarChart data={chartRows} layout="vertical" margin={{ left: 0, right: 80, top: 0, bottom: 0 }}>
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        dataKey="name"
                        axisLine={false}
                        tickLine={false}
                        width={wide ? 168 : 116}
                        tick={(props) => <NameTick {...props} max={wide ? 24 : 15} />}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        cursor={{ fill: "var(--fill)" }}
                        formatter={(value) => [formatPeso(value), "Capital tied"]}
                      />
                      <Bar dataKey="capital" fill="rgb(var(--frozen))" radius={[0, 4, 4, 0]}>
                        <LabelList dataKey="capital" position="right" formatter={formatPeso} style={tick} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </section>

          <section className="rounded-lg bg-surface">
            <div className="space-y-4 px-5 pb-4 pt-5">
              <div>
                <h2 className="text-headline text-label">All products</h2>
                <p className="tabular text-footnote text-label-2">
                  {filtering ? `${sorted.length} of ${results.length} products` : `${results.length} products`}
                  {isAdmin && data.source !== "sample" && toReview > 0 && ` · ${toReview} still ${toReview === 1 ? "needs" : "need"} an answer`}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_15rem_15rem]">
                <div className="relative sm:col-span-2 lg:col-span-1">
                  <Search
                    size={16}
                    strokeWidth={1.75}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-label-2"
                    aria-hidden="true"
                  />
                  <Input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Search products"
                    aria-label="Search products"
                    autoComplete="off"
                    className="pl-9"
                  />
                </div>
                <Select
                  value={filter}
                  onValueChange={(v) => {
                    setFilter(v);
                    setPage(0);
                  }}
                >
                  <SelectTrigger aria-label="Show products" className="whitespace-nowrap">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(FILTERS).map(([value, f]) => (
                      <SelectItem key={value} value={value}>
                        Show: {f.label} ({results.filter(f.test).length})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={sort}
                  onValueChange={(v) => {
                    setSort(v);
                    setPage(0);
                  }}
                >
                  <SelectTrigger aria-label="Sort products by" className="whitespace-nowrap">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(SORTS).map(([value, o]) => (
                      <SelectItem key={value} value={value}>
                        Sort: {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Desktop: table */}
            <div className="hidden px-5 pb-2 md:block">
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-[34%]">Product</TableHead>
                    <TableHead className="w-[18%] pr-8 text-right">Capital tied</TableHead>
                    <TableHead className="w-[20%] pl-8">Model says</TableHead>
                    <TableHead className="w-[28%]">Client says</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((r) => (
                    <TableRow key={r.product_id} className="h-14">
                      <TableCell>
                        <p className="font-semibold text-label">{r.product_name}</p>
                        <p className="text-footnote text-label-2">{activity(r)}</p>
                      </TableCell>
                      <TableCell className="tabular pr-8 text-right text-label">{formatPeso(r.capital_tied)}</TableCell>
                      <TableCell className="pl-8">
                        <StatusBadge item={r} />
                      </TableCell>
                      <TableCell>
                        <ClientAnswer
                          item={r}
                          canReview={isAdmin}
                          saving={savingId === r.id || data.source === "sample"}
                          hint={reviewHint(r)}
                          onChange={handleReview}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile: grouped list */}
            <ul className="mt-2 md:hidden">
              {pageRows.map((r) => (
                <li
                  key={r.product_id}
                  className="min-h-14 space-y-2 border-t border-separator px-4 py-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body text-label">{r.product_name}</p>
                      <p className="tabular truncate text-footnote text-label-2">{formatPeso(r.capital_tied)} tied</p>
                      <p className="truncate text-footnote text-label-2">{activity(r)}</p>
                    </div>
                    <StatusBadge item={r} />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-footnote text-label-2">Client says</span>
                    <ClientAnswer
                      item={r}
                      canReview={isAdmin}
                      saving={savingId === r.id || data.source === "sample"}
                      hint={reviewHint(r)}
                      onChange={handleReview}
                      edge="end"
                    />
                  </div>
                </li>
              ))}
            </ul>

            {pageRows.length === 0 && (
              <div className="flex flex-col items-center gap-3 p-8 text-center">
                <p className="text-callout text-label-2">No products match.</p>
                {filtering && (
                  <Button
                    variant="secondary"
                    size="dense"
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                      setPage(0);
                    }}
                  >
                    Clear search and filter
                  </Button>
                )}
              </div>
            )}

            {sorted.length > PAGE_SIZE && (
              <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-separator px-5 py-3">
                <p className="tabular text-footnote text-label-2">
                  {currentPage * PAGE_SIZE + 1}–{Math.min((currentPage + 1) * PAGE_SIZE, sorted.length)} of {sorted.length}
                </p>
                <div className="flex gap-2">
                  <Button variant="secondary" size="dense" className="h-11 md:h-9" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 0}>
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="dense"
                    className="h-11 md:h-9"
                    onClick={() => setPage(currentPage + 1)}
                    disabled={currentPage >= pageCount - 1}
                  >
                    Next
                  </Button>
                </div>
              </nav>
            )}

            <p className="px-5 pb-5 pt-3 text-footnote text-label-2">
              Capital tied is stock on hand × cost per unit. Results are indicative: they are based on a small number of
              products.
            </p>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={reviewedCount ? "Run the analysis again?" : "Run the analysis?"}
        description={runWarning(reviewedCount)}
        confirmLabel="Run analysis"
        confirmVariant="primary"
        onConfirm={handleRun}
      />
    </div>
  );
}
