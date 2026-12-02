import { CircleAlert } from "lucide-react";
import IconTile from "./IconTile";
import { Button } from "@/components/ui/button";

// The two "nothing to show" cards every page uses, so a failed load and an empty list always look the same.

// A load failed: say so and offer a retry.
export function LoadError({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center">
      <CircleAlert size={28} strokeWidth={1.75} className="text-danger-text" aria-hidden="true" />
      <p className="text-callout text-label-2">{message}</p>
      <Button variant="secondary" size="dense" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

// Nothing here yet: an icon, one line, an optional hint and an optional action button.
export function EmptyState({ icon, tone, title, hint, children }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center">
      <IconTile icon={icon} tone={tone} size="lg" />
      <p className="text-callout text-label-2">{title}</p>
      {hint && <p className="text-footnote text-label-2">{hint}</p>}
      {children}
    </div>
  );
}
