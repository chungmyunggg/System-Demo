import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Rows on screen at once. The cost of a long list is laying out its rows, so this is the
// number that matters — not how many rows the server holds. Inventory and the sales
// history use it.
export const PAGE_SIZE = 50;

// What the quieter logs — purchases, the damage log, returns and the void ledger — show
// instead. Thirty is what the shop asked for; nothing about the code needs the two to differ.
export const LOG_PAGE_SIZE = 30;

// Where page `page` starts and stops in a list of `total` rows. Shared so the pager's
// "Showing 51-100" can never disagree with the rows the screen actually shows.
export function pageBounds(total, page, pageSize = PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // A list that shrinks under a reader — rows voided away, a filter narrowed — must not
  // leave them on a page that no longer exists.
  const current = Math.min(page, pageCount);
  const from = (current - 1) * pageSize;
  return { pageCount, current, from, to: Math.min(from + pageSize, total) };
}

// What a screen that pages on the server sends with its request for page `page`.
export const pageRequest = (page, pageSize = PAGE_SIZE) => ({
  limit: pageSize,
  offset: (page - 1) * pageSize
});

// Previous / Next with a box to type a page into, under a list. Renders nothing while the
// whole list fits on one page. `onPage` is given the 1-based page wanted: a screen that
// holds the whole list slices it, and one that does not asks the server for that page.
export default function Pager({ page, total, onPage, noun = "items", pageSize = PAGE_SIZE }) {
  const inputId = useId();
  const { pageCount, current, from, to } = pageBounds(total, page, pageSize);
  // What is typed in the box, which is not the page until it is committed: binding the box
  // straight to `page` would jump to page 1 on the way to typing "10".
  const [draft, setDraft] = useState(String(current));
  const [draftOf, setDraftOf] = useState(current);
  if (draftOf !== current) {
    setDraftOf(current);
    setDraft(String(current));
  }

  if (pageCount <= 1) return null;

  // The pager sits under the list, so without this the next page opens with the viewport
  // at its foot. The window is the scroll container (see Layout's <main>).
  function go(next) {
    onPage(next);
    window.scrollTo({ top: 0 });
  }

  // Anything that is not a page of this list — empty, or past the end — snaps back to where
  // we are, which beats an error for a number that is only half typed. Nothing happens when
  // it is the page already shown, so clicking into the box and out again does not scroll.
  function jumpToDraft() {
    const wanted = Number(draft);
    if (Number.isInteger(wanted) && wanted >= 1 && wanted <= pageCount && wanted !== current) {
      go(wanted);
    } else {
      setDraft(String(current));
    }
  }

  return (
    <nav aria-label={`${noun} pages`} className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="tabular text-footnote text-label-2">
        {`Showing ${from + 1}–${to} of ${total} ${noun}`}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="dense" disabled={current === 1} onClick={() => go(current - 1)}>
          Previous
        </Button>
        {/* Its own form so Enter commits the jump without the Previous and Next buttons
            beside it becoming submit buttons for it. */}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            jumpToDraft();
          }}
        >
          <label htmlFor={inputId} className="text-footnote text-label-2">
            Page
          </label>
          <Input
            id={inputId}
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 5))}
            onBlur={jumpToDraft}
            inputMode="numeric"
            autoComplete="off"
            aria-label={`Page number, 1 to ${pageCount}`}
            className="tabular h-9 w-14 text-center"
          />
          <span className="text-footnote text-label-2">{`of ${pageCount}`}</span>
          {/* Enter in the box submits the form on its own only while the box is the form's
              one field, so this makes it explicit — and gives a keyboard user something to
              press rather than having to guess. */}
          <button type="submit" className="sr-only">
            Go to page
          </button>
        </form>
        <Button variant="secondary" size="dense" disabled={current === pageCount} onClick={() => go(current + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
