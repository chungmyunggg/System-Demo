import { Toaster as Sonner } from "sonner";

// Top-center, small, translucent, one line, 3s (design.md §4).
const Toaster = (props) => (
  <Sonner
    position="top-center"
    duration={3000}
    toastOptions={{
      unstyled: true,
      classNames: {
        toast:
          "flex items-center gap-2 rounded-md border border-separator material px-4 py-2.5 text-callout text-label shadow-popover",
        description: "text-footnote text-label-2"
      }
    }}
    {...props}
  />
);

export { Toaster };
