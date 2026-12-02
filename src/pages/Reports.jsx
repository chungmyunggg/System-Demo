import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleAlert, FileText, Printer } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatDateTime, formatPeso, formatQty } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/PageHeader";
import StatCard from "../components/StatCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

const TYPES = {
  inventory_valuation: "Inventory valuation",
  sales_summary: "Sales summary",
  frozen_capital: "Frozen capital"
};

const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDay(new Date());
const firstOfMonth = () => isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
// The server echoes the range back as YYYY-MM-DD; show it as a date without going through a timezone.
const formatDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-PH", { dateStyle: "medium" });

const FlagBadge = ({ frozen }) => (frozen ? <Badge variant="frozen">Frozen</Badge> : <Badge>Not frozen</Badge>);

// One report, read now. The rows are not stored on the server, so this page is "run it and read it",
// not an archive: the result stays here until the next run.
function ReportResult({ report }) {
  const right = "text-right";
  let stats;
  let columns;
  let body;

  if (report.report_type === "inventory_valuation") {
    stats = [
      ["Products", String(report.product_count)],
      ["Total stock value (at cost)", formatPeso(report.total_stock_value)]
    ];
    columns = [["Product"], ["In stock", right], ["Cost per unit", right], ["Stock value", right]];
    body = report.rows.map((r) => [
      r.product_name,
      [formatQty(r.stock_qty), right],
      [formatPeso(r.cost_per_unit), right],
      [formatPeso(r.stock_value), right]
    ]);
  } else if (report.report_type === "sales_summary") {
    stats = [
      ["Products sold", String(report.product_count)],
      ["Units sold", formatQty(report.total_units_sold)],
      ["Revenue", formatPeso(report.total_revenue)]
    ];
    columns = [["Product"], ["Units sold", right], ["Revenue", right]];
    body = report.rows.map((r) => [r.product_name, [formatQty(r.units_sold), right], [formatPeso(r.revenue), right]]);
  } else {
    stats = [
      ["Products", String(report.product_count)],
      ["Flagged frozen", String(report.frozen_count)],
      ["Capital tied", formatPeso(report.total_capital_tied)],
      ["Model run", formatDateTime(report.generated_at)]
    ];
    columns = [["Product"], ["Capital tied", right], ["Model says"], ["Client says"]];
    body = report.rows.map((r) => [
      r.product_name,
      [formatPeso(r.capital_tied), right],
      <FlagBadge key="m" frozen={r.is_frozen} />,
      r.client_is_frozen == null ? (
        <span key="c" className="text-footnote text-label-2">
          Not answered
        </span>
      ) : (
        <FlagBadge key="c" frozen={r.client_is_frozen} />
      )
    ]);
  }

  return (
    <div className="print-report space-y-4">
      <p className="hidden text-center text-body font-semibold print:block">
        Konztrak Mrchd &amp; Cons. Supplies
      </p>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-title-2 text-label">{TYPES[report.report_type]}</h2>
          <p className="text-footnote text-label-2">
            {report.report_type === "sales_summary" &&
              `${formatDay(report.date_from)} to ${formatDay(report.date_to)} · `}
            Run by {report.generated_by_account} · {formatDateTime(report.created_at)}
          </p>
        </div>
        <Button variant="secondary" size="dense" onClick={() => window.print()} className="shrink-0 print:hidden">
          <Printer size={20} strokeWidth={1.75} aria-hidden="true" />
          Save as PDF
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <StatCard key={label} label={label} value={value} />
        ))}
      </div>

      <section className="rounded-lg bg-surface p-2">
        {report.rows.length === 0 ? (
          <p className="p-6 text-center text-callout text-label-2">Nothing to report for this range.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {columns.map(([name, cls]) => (
                  <TableHead key={name} className={cls}>
                    {name}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.rows.map((r, i) => (
                <TableRow key={r.product_id}>
                  {body[i].map((cell, j) => {
                    const [content, cls] = Array.isArray(cell) ? cell : [cell];
                    return (
                      <TableCell key={j} className={j === 0 ? "font-medium text-label" : cls}>
                        {content}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}

export default function Reports() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [type, setType] = useState("inventory_valuation");
  const [dateFrom, setDateFrom] = useState(firstOfMonth());
  const [dateTo, setDateTo] = useState(today());
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);

  async function handleRun(e) {
    e.preventDefault();
    setError("");
    if (type === "sales_summary") {
      if (!dateFrom || !dateTo) return setError("Choose both dates.");
      if (dateFrom > dateTo) return setError("The start date can't be after the end date.");
    }
    setRunning(true);
    try {
      const body = type === "sales_summary" ? { report_type: type, date_from: dateFrom, date_to: dateTo } : { report_type: type };
      setReport(await api.runReport(body));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        navigate("/login");
        return;
      }
      // A 409 means no model run yet; its detail tells the admin to run the model first.
      setError(err instanceof ApiError && typeof err.detail === "string" ? err.detail : "Couldn't run the report. Try again.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      {/* The controls are not part of the document the admin files: only the result prints. */}
      <div className="print:hidden">
        <PageHeader title="Reports" description="Run a report and read it now" icon={FileText} tone="accent" />

        <form onSubmit={handleRun} noValidate className="mb-6 space-y-4 rounded-lg bg-surface p-5">
          <Tabs
            value={type}
            onValueChange={(v) => {
              setType(v);
              setError("");
            }}
            className="overflow-x-auto"
          >
            <TabsList aria-label="Report type">
              {Object.entries(TYPES).map(([value, label]) => (
                <TabsTrigger key={value} value={value}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          {type === "sales_summary" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rep-from">From</Label>
                <Input id="rep-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rep-to">To</Label>
                <Input id="rep-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} />
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="flex items-start gap-2 text-footnote text-danger-text">
              <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <Button type="submit" loading={running}>
            Run report
          </Button>
        </form>
      </div>

      {report && <ReportResult report={report} />}
    </div>
  );
}
