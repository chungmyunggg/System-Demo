import { cn } from "@/lib/utils";

// Neutral fill block, gentle opacity pulse, no shimmer gradient (design.md §4).
function Skeleton({ className, ...props }) {
  return <div aria-hidden="true" className={cn("animate-skeleton rounded-sm bg-fill", className)} {...props} />;
}

export { Skeleton };
