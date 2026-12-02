import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { FloatingList } from "./floating-list";

// Searchable select: type to filter, arrow keys + Enter to pick, Esc to close.
// options: [{ value: string, label: string }]. value / onChange work in strings, like Select.
// allowCustom: the typed text itself becomes the value (used for free-text fields such as category).
const Combobox = React.forwardRef(
  ({ id, value, onChange, options, placeholder, invalid, allowCustom = false, className, disabled }, ref) => {
    const listId = React.useId();
    const anchorRef = React.useRef(null);
    const [query, setQuery] = React.useState(null); // null = not editing: show the chosen label
    const [open, setOpen] = React.useState(false);
    const [active, setActive] = React.useState(0);

    const selected = options.find((o) => o.value === value);
    const shown = query ?? (selected ? selected.label : allowCustom ? value ?? "" : "");
    const needle = (query ?? "").trim().toLowerCase();
    const visible = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;

    function choose(option) {
      onChange(option.value);
      setQuery(null);
      setOpen(false);
    }

    function handleKeyDown(e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setOpen(true);
        setActive((i) => Math.min(i + 1, Math.max(visible.length - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && open) {
        // Never let Enter submit the surrounding form while the list is open.
        e.preventDefault();
        if (visible[active]) choose(visible[active]);
      } else if (e.key === "Escape" && open) {
        e.stopPropagation();
        setQuery(null);
        setOpen(false);
      }
    }

    return (
      <div ref={anchorRef} className="relative">
        <input
          ref={ref}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && visible[active] ? `${listId}-${active}` : undefined}
          aria-invalid={invalid ? "true" : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          value={shown}
          onFocus={(e) => {
            setOpen(true);
            e.target.select();
          }}
          onBlur={() => {
            setOpen(false);
            setQuery(null);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
            if (allowCustom) onChange(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            "h-11 w-full rounded-sm bg-fill pl-3 pr-9 text-body text-label placeholder:text-label-2",
            "disabled:cursor-not-allowed disabled:opacity-40",
            "aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger",
            className
          )}
        />
        <ChevronsUpDown
          size={16}
          strokeWidth={1.75}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label-2"
          aria-hidden="true"
        />
        {open && (
          <FloatingList anchorRef={anchorRef} maxHeight={240} id={listId} role="listbox">
            {visible.length === 0 ? (
              <li className="flex h-11 items-center px-3 text-callout text-label-2">
                {allowCustom ? "Press Tab to use what you typed" : "No matches"}
              </li>
            ) : (
              visible.map((o, i) => (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={o.value === value}
                  // mousedown (not click) so the input keeps focus and blur doesn't close the list first
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(o);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    "relative flex h-11 cursor-pointer select-none items-center rounded-sm pl-8 pr-3 text-body",
                    i === active && "bg-fill"
                  )}
                >
                  {o.value === value && (
                    <Check size={16} strokeWidth={1.75} className="absolute left-2 text-accent" aria-hidden="true" />
                  )}
                  <span className="truncate">{o.label}</span>
                </li>
              ))
            )}
          </FloatingList>
        )}
      </div>
    );
  }
);
Combobox.displayName = "Combobox";

export { Combobox };
