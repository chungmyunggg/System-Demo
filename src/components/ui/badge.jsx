import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Tinted fill at ~12% of the status color, text in the AA-safe -text variant (design.md §3.1).
// Always render a text label: status is never conveyed by color alone.
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-caption whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "bg-fill text-label-2",
        success: "bg-success/12 text-success-text",
        warning: "bg-warning/12 text-warning-text",
        danger: "bg-danger/12 text-danger-text",
        frozen: "bg-frozen/12 text-frozen-text",
        accent: "bg-accent/12 text-accent-text"
      }
    },
    defaultVariants: { variant: "neutral" }
  }
);

function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
