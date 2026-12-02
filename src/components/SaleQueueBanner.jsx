import { CircleAlert, CloudUpload } from "lucide-react";
import { Button } from "@/components/ui/button";

// What the service worker is still holding. Two different things, deliberately worded
// differently: one is waiting and will send itself, the other needs the cashier.
export default function SaleQueueBanner({ waiting, rejected, onDismiss }) {
  if (!waiting && rejected.length === 0) return null;

  return (
    <div className="mb-4 space-y-2">
      {waiting > 0 && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg bg-warning/12 px-4 py-2 text-footnote text-warning-text"
        >
          <CloudUpload size={16} strokeWidth={1.75} aria-hidden="true" />
          {waiting === 1
            ? "1 sale is saved on this device and will send when you are back online."
            : `${waiting} sales are saved on this device and will send when you are back online.`}
        </div>
      )}

      {rejected.map((sale) => (
        <div
          key={sale.key}
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-danger/12 px-4 py-3 text-footnote text-danger-text"
        >
          <CircleAlert size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {sale.receipt_no ? `Receipt ${sale.receipt_no}` : "A sale"} could not be sent.
            </p>
            {/* The server's own words: stock gone, price changed, session expired. */}
            <p>{sale.detail || `The server refused it (${sale.status}).`}</p>
            <p className="mt-1">Ring it up again from the paper receipt. Nothing was recorded.</p>
          </div>
          <Button type="button" variant="tertiary" size="dense" onClick={() => onDismiss(sale.key)}>
            Dismiss
          </Button>
        </div>
      ))}
    </div>
  );
}
