import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

// How long the typing has to settle before the list is asked for. These lists live on the
// server, so without this "cement" would be six requests and the answers could arrive out
// of order — the fourth letter's list landing after the sixth's.
const SETTLE_MS = 300;

// The search box above a server-paged list. `search` is the term the list is currently
// showing; `onSearch` is given a new one once the typing settles, and the screen is
// expected to go back to page 1 with it — a search is a different list, not a filter on
// the page in hand.
export default function ListSearch({ search, onSearch, label, placeholder, className = "" }) {
  const inputId = useId();
  const [text, setText] = useState(search);
  // Held in a ref so a parent that passes a fresh arrow each render cannot keep restarting
  // the timer, which would stop the search ever being sent.
  const commit = useRef(onSearch);
  commit.current = onSearch;

  useEffect(() => {
    // Equal on first render, and again as soon as a term is committed, so neither the
    // mount nor the answer coming back sends a second request.
    if (text.trim() === search) return undefined;
    const timer = setTimeout(() => commit.current(text.trim()), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [text, search]);

  return (
    <div className={`relative ${className}`}>
      <Search
        size={16}
        strokeWidth={1.75}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-label-2"
        aria-hidden="true"
      />
      <Input
        id={inputId}
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="h-9 pl-9"
      />
    </div>
  );
}
