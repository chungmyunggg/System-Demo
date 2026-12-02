import { Badge } from "@/components/ui/badge";

// Quiet stat card: big tabular number, caption below, no icon circles (design.md §5).
// `badge` is an optional status chip, e.g. { label: "Needs attention", variant: "warning" }.
export default function StatCard({ label, value, badge }) {
  return (
    <div className="rounded-lg bg-surface p-5">
      <p className="tabular text-title-1 text-label">{value}</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="text-footnote text-label-2">{label}</p>
        {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
      </div>
    </div>
  );
}
