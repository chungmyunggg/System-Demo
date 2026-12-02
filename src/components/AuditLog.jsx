import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronRight, CircleAlert, ClipboardList } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import IconTile from "./IconTile";
import Pager, { LOG_PAGE_SIZE, pageRequest } from "./Pager";
import ListSearch from "./ListSearch";
import TransactionDetails from "./TransactionDetails";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

// Admin-only view of voided records, read from the void ledger (GET /api/audit/voided).
// Each row: { source_table, record_id, label, detail, recorded_by, voided_by, voided_at }.
// `source_table` is sales | purchases | damaged_items | returns. Products are not voidable.
const GROUPS = [
  { value: "sales", label: "Sales", heading: "Voided sales", kind: "Sale" },
  { value: "purchases", label: "Purchases", heading: "Voided purchases", kind: "Purchase" },
  { value: "damaged_items", label: "Damaged Items", heading: "Voided damaged items", kind: "Damaged item" },
  { value: "returns", label: "Returns", heading: "Voided returns", kind: "Return" }
];

export default function AuditLog() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [group, setGroup] = useState(GROUPS.some((g) => g.value === params.get("group")) ? params.get("group") : "sales");
  const [records, setRecords] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // The ledger is a server page now, narrowed to the tab being read, so these are request
  // parameters rather than a slice and a filter over something already held.
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState(null); // log entry whose details popup is open

  // The tabs, the pager and the search all come through here. A different tab or a new
  // search is a different list, so both start at page 1.
  async function load(nextPage = page, nextGroup = group, nextSearch = search) {
    setPage(nextPage);
    setGroup(nextGroup);
    setSearch(nextSearch);
    setLoading(true);
    setError("");
    try {
      const result = await api.listVoided({ ...pageRequest(nextPage, LOG_PAGE_SIZE), q: nextSearch }, nextGroup);
      setRecords(result.items);
      setTotal(result.total);
    } catch (err) {
      // 401 means the session is gone: send the user back to login.
      if (err instanceof ApiError && err.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      setError(err instanceof ApiError && typeof err.detail === "string" ? err.detail : "Couldn't load the audit log.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const current = GROUPS.find((g) => g.value === group);
  // The server sent this tab's entries, already paged.
  const rows = records;
  const kindOf = (row) => GROUPS.find((g) => g.value === row.source_table)?.kind ?? "Record";

  return (
    <section>
      <Tabs value={group} onValueChange={(next) => load(1, next, "")} className="mb-4 overflow-x-auto">
        <TabsList aria-label="Voided records">
          {GROUPS.map((g) => (
            <TabsTrigger key={g.value} value={g.value}>
              {g.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {loading && (
        <div className="space-y-2" aria-busy="true" aria-label="Loading audit log">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}

      {error && (
        <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center">
          <CircleAlert size={28} strokeWidth={1.75} className="text-danger-text" aria-hidden="true" />
          <p className="text-callout text-label-2">{error}</p>
          <Button variant="secondary" size="dense" onClick={load}>
            Try again
          </Button>
        </div>
      )}

      {!loading && !error && (
        <>
          <div className="mb-2 flex items-center justify-between gap-3 px-4">
            <h2 className="text-footnote font-semibold uppercase tracking-wide text-label">{current.heading}</h2>
          </div>

          <ListSearch
            key={group}
            search={search}
            onSearch={(q) => load(1, group, q)}
            label="Search the audit log"
            placeholder="Search record"
            className="mb-3 w-full sm:w-80"
          />

          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center">
              <IconTile icon={ClipboardList} tone="neutral" size="lg" />
              <p className="text-callout text-label-2">
                {search ? `Nothing voided here matches "${search}".` : "Nothing has been voided here."}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {rows.map((r) => (
                <li
                  key={`${r.source_table}-${r.record_id}-${r.voided_at}`}
                  className="overflow-hidden rounded-lg bg-surface"
                >
                  <button
                    type="button"
                    onClick={() => setViewing(r)}
                    className="flex w-full items-center gap-3 rounded-sm px-4 py-3 text-left"
                    aria-label={`View audit log for ${r.label}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-body text-label">{r.label}</p>
                      <p className="truncate text-footnote text-label-2">{r.detail}</p>
                      <p className="text-footnote text-label-2">
                        Recorded by {r.recorded_by} · Voided by {r.voided_by} · {formatDateTime(r.voided_at)}
                      </p>
                    </div>
                    <ChevronRight size={16} strokeWidth={1.75} className="shrink-0 text-label-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Pager
            page={page}
            total={total}
            onPage={(next) => load(next, group, search)}
            noun="audit entries"
            pageSize={LOG_PAGE_SIZE}
          />
        </>
      )}

      <TransactionDetails
        open={!!viewing}
        onOpenChange={(open) => !open && setViewing(null)}
        title={viewing ? `Voided ${kindOf(viewing).toLowerCase()}` : "Audit log"}
        details={
          viewing
            ? [
                ["Record", viewing.label],
                ["Details", viewing.detail],
                ["Record no.", `#${viewing.record_id}`],
                ["Recorded by", viewing.recorded_by],
                ["Voided by", viewing.voided_by],
                ["Voided on", formatDateTime(viewing.voided_at)]
              ]
            : []
        }
      />
    </section>
  );
}
