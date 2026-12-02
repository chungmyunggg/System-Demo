import * as React from "react";
import { cn } from "@/lib/utils";

// `containerClassName` styles the scroll wrapper: give it a max-height and a sticky TableHead keeps its header in view.
const Table = React.forwardRef(({ className, containerClassName, ...props }, ref) => (
  <div className={cn("relative w-full overflow-auto", containerClassName)}>
    <table ref={ref} className={cn("w-full text-body-dense", className)} {...props} />
  </div>
));
Table.displayName = "Table";

// The header row takes no rule underneath. Its band is drawn by the cells and rounded at each end,
// while a row's border runs the full width, so the line showed past the band's curved corners.
// The band already marks where the header stops.
const TableHeader = React.forwardRef(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn("[&>tr]:border-b-0", className)} {...props} />
));
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef(({ className, ...props }, ref) => (
  <tbody ref={ref} className={cn("[&>tr:last-child]:border-b-0", className)} {...props} />
));
TableBody.displayName = "TableBody";

const TableRow = React.forwardRef(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "h-11 border-b border-separator transition-colors duration-press hover:bg-fill data-[state=selected]:bg-accent/8",
      className
    )}
    {...props}
  />
));
TableRow.displayName = "TableRow";

// Headers are small, tinted accent-colour labels on a grey band; cells are larger and neutral, so labels and data never match.
// Pass className="text-right" on numeric columns.
const TableHead = React.forwardRef(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-9 bg-fill px-3 text-left text-caption font-bold uppercase tracking-wider text-accent-text first:rounded-l-md last:rounded-r-md",
      className
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef(({ className, ...props }, ref) => (
  <td ref={ref} className={cn("px-3 align-middle font-normal text-label", className)} {...props} />
));
TableCell.displayName = "TableCell";

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell };
