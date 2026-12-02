import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const GAP = 4;
const MARGIN = 8;

// The listbox for a combobox input, portalled into <body> and positioned from the anchor's
// bounding box. A card with backdrop-filter is a stacking context, so an `absolute z-50` list
// inside one can never rise above the next card; a portal escapes every ancestor.
// Opens below the anchor, or above it when there is more room there.
export function FloatingList({ anchorRef, maxHeight, className, style, ...props }) {
  const [box, setBox] = React.useState(null);

  React.useLayoutEffect(() => {
    let frame = 0;
    let last = "";
    function place() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - GAP - MARGIN;
      const above = rect.top - GAP - MARGIN;
      const flip = below < Math.min(maxHeight, 200) && above > below;
      const room = Math.max(flip ? above : below, 0);
      const next = {
        left: rect.left,
        width: rect.width,
        maxHeight: Math.min(maxHeight, room),
        ...(flip ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP })
      };
      // Only re-render when the box actually moves, so the loop below costs one
      // getBoundingClientRect a frame and nothing else.
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      setBox(next);
    }
    // Re-measure every frame while the list is open. Scroll and resize are not the only
    // things that move an input: anything rendering late above it (Sales fills in
    // "Numbered automatically." once the receipt number arrives) pushes it down, and the
    // list would otherwise stay behind and cover the input it belongs to.
    function tick() {
      place();
      frame = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [anchorRef, maxHeight]);

  if (!box) return null;
  return createPortal(
    <ul
      {...props}
      // `auto`: an open modal dialog sets pointer-events:none on <body>, which a portal inherits.
      style={{ position: "fixed", pointerEvents: "auto", ...box, ...style }}
      className={cn(
        "z-[100] overflow-auto rounded-md bg-raised p-1 text-label shadow-popover animate-fade-in",
        className
      )}
    />,
    document.body
  );
}
