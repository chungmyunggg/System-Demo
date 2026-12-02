import { Button } from "@/components/ui/button";

export const RECENT_LIMIT = 3;

// "Show all" / "Show fewer" under a recent-items list. Renders nothing when the list already fits.
export default function ShowAllToggle({
  total,
  expanded,
  onToggle,
  noun,
  className = "mt-2",
  limit = RECENT_LIMIT,
  variant = "tertiary"
}) {
  if (total <= limit) return null;
  return (
    <Button variant={variant} size="dense" className={className} onClick={onToggle} aria-expanded={expanded}>
      {expanded ? "Show fewer" : `Show all ${total} ${noun}`}
    </Button>
  );
}
