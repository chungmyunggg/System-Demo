import { CircleAlert } from "lucide-react";

// What is wrong with one field, shown directly under it. Renders nothing when there is no
// message, so it can sit in the markup unconditionally.
export function FieldError({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-1.5 text-footnote text-danger-text">
      <CircleAlert size={14} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}
