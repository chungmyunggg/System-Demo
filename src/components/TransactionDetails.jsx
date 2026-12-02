import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatPeso } from "../lib/format";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogClose } from "@/components/ui/dialog";

// Read-only popup for one record from a "recent" list: a sale, a purchase or a damage entry.
//   details: [[label, value], ...]  header facts (receipt, date, reason, ...)
//   lines:   [{ key, name, qty, price, total }]  optional item rows; money values are API strings.
//            A line without a price (a return) shows just its quantity.
//   total:   optional grand total (API string)
//   note:    optional [label, text] shown under the items as a wrapped block (e.g. a reason)
//   onVoid:  optional; shows a Void button when the person is allowed to void this record
//   printable: optional; shows a Print button. Only the popup prints (see @media print in index.css)
export default function TransactionDetails({
  open,
  onOpenChange,
  title,
  details = [],
  lines,
  totalLabel = "Total",
  total,
  note,
  onVoid,
  voidLabel = "Void",
  printable = false
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const units = (lines ?? []).reduce((sum, l) => sum + l.qty, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent variant={isDesktop ? "dialog" : "sheet"} aria-describedby={undefined} className="print-area">
        <p className="mb-2 hidden text-center text-body font-semibold print:block">
          Konztrak Mrchd &amp; Cons. Supplies
        </p>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <dl className="space-y-1.5">
          {details.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 text-callout">
              <dt className="shrink-0 text-label-2">{label}</dt>
              <dd className="min-w-0 break-words text-right text-label">{value}</dd>
            </div>
          ))}
        </dl>

        {lines && (
          <ul className="mt-4 border-t border-separator">
            {lines.map((l) => (
              <li key={l.key} className="flex items-start justify-between gap-3 border-b border-separator py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-body text-label">{l.name}</p>
                  {l.price != null && (
                    <p className="tabular text-footnote text-label-2">
                      {l.qty} × {formatPeso(l.price)}
                    </p>
                  )}
                </div>
                <p className="tabular shrink-0 text-body text-label">
                  {l.price != null ? formatPeso(l.total) : `× ${l.qty}`}
                </p>
              </li>
            ))}
          </ul>
        )}

        {lines && (
          <div className="mt-3 flex items-end justify-between gap-3">
            <p className="tabular text-footnote text-label-2">
              {lines.length} {lines.length === 1 ? "item" : "items"} · {units} {units === 1 ? "unit" : "units"}
            </p>
            {total != null && (
              <div className="text-right">
                <p className="text-footnote text-label-2">{totalLabel}</p>
                <p className="tabular text-title-2 text-label">{formatPeso(total)}</p>
              </div>
            )}
          </div>
        )}

        {note && (
          <div className="mt-4 rounded-md bg-fill p-3">
            <p className="text-footnote text-label-2">{note[0]}</p>
            <p className="mt-0.5 break-words text-callout text-label">{note[1]}</p>
          </div>
        )}

        <DialogFooter className="print:hidden">
          {printable && (
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
          )}
          {onVoid && (
            <Button variant="destructive" onClick={onVoid}>
              {voidLabel}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="secondary">Close</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
