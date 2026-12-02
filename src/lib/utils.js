import { clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge our type-role font sizes and radius so it doesn't mistake
// `text-body` etc. for text colors (which would drop `text-white`, `text-accent`, ...).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: ["large-title", "title-1", "title-2", "headline", "body", "body-dense", "callout", "footnote", "caption"]
        }
      ],
      rounded: [{ rounded: ["chip"] }]
    }
  }
});

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
