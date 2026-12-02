import { Info } from "lucide-react";

// Visible "preview / sample data" notice. Required on every screen still using mock data (CLAUDE.md §16).
export default function PreviewBanner({ children }) {
  return (
    <p className="mb-4 flex w-fit max-w-full items-start gap-2 rounded-md bg-warning/12 px-3 py-2 text-footnote text-warning-text">
      <Info size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
