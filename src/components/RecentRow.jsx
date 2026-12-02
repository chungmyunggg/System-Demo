import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// One row of a "recent" list (sales, purchases, returns, damaged items), so they all read the same:
// title, one muted detail line, a small date line, an optional amount, then Void.
//   title:  a string, or spans when the title has parts (e.g. receipt number + customer)
//   detail: one-line summary of the items or reason
//   meta:   the date line, with " · You" already added by the caller when it applies
//   onVoid: omit it when this person may not void the row
//   voidDisabled: the row may be voided, but not from here yet (offline: a void is never queued)
export default function RecentRow({
  title,
  detail,
  meta,
  amount,
  onView,
  viewLabel,
  onVoid,
  voidLabel,
  voidDisabled = false,
  // Each record is its own card; a list that wants them joined passes its own classes.
  className = "rounded-lg bg-surface"
}) {
  return (
    <li className={cn("flex min-h-16 items-center gap-3 py-3 pl-4 pr-2", className)}>
      <button
        type="button"
        onClick={onView}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-sm text-left"
        aria-label={viewLabel}
      >
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-baseline gap-2 text-body text-label">
            {typeof title === "string" ? <span className="truncate">{title}</span> : title}
          </p>
          <p className="truncate text-footnote text-label-2">{detail}</p>
          <p className="tabular text-caption text-label-2">{meta}</p>
        </div>
        {amount != null && <p className="tabular text-body text-label">{amount}</p>}
        <ChevronRight size={16} strokeWidth={1.75} className="shrink-0 text-label-3" aria-hidden="true" />
      </button>
      {onVoid && (
        <Button
          variant="destructive"
          size="dense"
          onClick={onVoid}
          disabled={voidDisabled}
          aria-label={voidLabel}
        >
          Void
        </Button>
      )}
    </li>
  );
}
