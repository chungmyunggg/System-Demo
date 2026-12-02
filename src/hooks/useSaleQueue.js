import { useCallback, useEffect, useState } from "react";

// What the service worker is holding: sales rung up with no signal, and sales it has since
// sent and the server refused. Both live in the worker, not here, so they survive a reload
// and a closed tab.
const STATUS = "capitalock-queue-status";
const CHANGED = "capitalock-queue-changed";
const DISMISS = "capitalock-dismiss-rejected";
const REPLAY = "capitalock-replay";

function ask() {
  navigator.serviceWorker?.controller?.postMessage({ type: STATUS });
}

// Background Sync only exists on Chromium, so the page asks the worker to send what it is
// holding rather than leaving it to a sync event that may never arrive.
function nudge() {
  navigator.serviceWorker?.controller?.postMessage({ type: REPLAY });
}

export function useSaleQueue() {
  const [waiting, setWaiting] = useState(0);
  const [rejected, setRejected] = useState([]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return undefined;

    function onMessage(event) {
      if (event.data?.type === STATUS) {
        setWaiting(event.data.waiting ?? 0);
        setRejected(event.data.rejected ?? []);
      }
      // The worker finished a sync run; ask what is left rather than trusting a count
      // that was true when the message was sent.
      if (event.data?.type === CHANGED) ask();
    }

    function backOnline() {
      nudge();
      ask();
    }

    navigator.serviceWorker.addEventListener("message", onMessage);
    // `ready` first: on a cold load the worker may not be controlling the page yet.
    navigator.serviceWorker.ready
      .then(() => {
        ask();
        // Anything left from a previous session goes now, not at the next outage.
        if (navigator.onLine) nudge();
      })
      .catch(() => {});
    window.addEventListener("online", backOnline);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
      window.removeEventListener("online", backOnline);
    };
  }, []);

  const dismiss = useCallback((key) => {
    navigator.serviceWorker?.controller?.postMessage({ type: DISMISS, key });
    setRejected((all) => all.filter((r) => r.key !== key));
  }, []);

  return { waiting, rejected, refresh: ask, dismiss };
}
