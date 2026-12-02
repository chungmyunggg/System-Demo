// The CapitaLock service worker.
//
// Written out by hand rather than generated, because queuing offline sales (CLAUDE.md §13)
// needs a background-sync route for POSTs, and `generateSW` has no way to express one.
//
// `self.__WB_MANIFEST` is replaced at build time by vite-plugin-pwa with the precache list.

import { Queue } from "workbox-background-sync";
import { clientsClaim } from "workbox-core";
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

precacheAndRoute(self.__WB_MANIFEST);

// Drops precaches left by earlier versions of the worker.
cleanupOutdatedCaches();

// Single-page app: every navigation is served the cached shell, so the app opens offline.
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// What the Sales screen needs in order to work with no signal: the item list to sell from,
// and the recent sales to look at. Network first, like the sales route below — the saved copy
// is a fallback, never preferred, so what is on screen is the server's whenever the server
// can be reached.
//
// Hand-written rather than workbox-strategies' NetworkFirst, which is not a dependency here
// and would be a package for nine lines.
//
// The cache key is the URL alone, so a saved list outlives the session that fetched it and is
// readable by whoever next opens the app on this device. That is the shop's own records on the
// shop's own till, which is why this is a cache and not a decision.
const READ_CACHE = "capitalock-reads";

function serveFromNetworkThenDevice(pathname) {
  registerRoute(
    ({ url, request }) => request.method === "GET" && url.pathname === pathname,
    async ({ request }) => {
      const cache = await caches.open(READ_CACHE);
      try {
        const response = await fetch(request);
        // Only a good answer replaces the saved one: a 401 or a 500 body is not a list.
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (offline) {
        const saved = await cache.match(request);
        if (saved) return saved;
        // Nothing saved yet — the first visit to this device was already offline. The page's
        // own "can't reach the server" handling is the right answer, so let it through.
        throw offline;
      }
    }
  );
}

serveFromNetworkThenDevice("/api/products");
serveFromNetworkThenDevice("/api/sales");

// Sales the server took but refused. Kept where the cashier can be shown them, because a
// refusal is final — retrying a sale whose stock has gone will be refused for ever.
const REJECTED = "capitalock-rejected-sales";

const STATUS = "capitalock-queue-status";
const CHANGED = "capitalock-queue-changed";
const DISMISS = "capitalock-dismiss-rejected";
const REPLAY = "capitalock-replay";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

async function readJson(source) {
  try {
    return await source.json();
  } catch {
    return null;
  }
}

async function recordRejection(request, response) {
  const sale = await readJson(request);
  const body = await readJson(response);
  const cache = await caches.open(REJECTED);
  // Keyed by the sale's own id so one refused sale cannot be listed twice.
  const key = `/__rejected-sale/${sale?.client_ref ?? Date.now()}`;
  await cache.put(
    new Request(key),
    jsonResponse({
      key,
      client_ref: sale?.client_ref ?? null,
      receipt_no: sale?.receipt_no ?? null,
      items: sale?.items?.length ?? 0,
      status: response.status,
      detail: typeof body?.detail === "string" ? body.detail : "",
      at: new Date().toISOString()
    })
  );
}

async function listRejected() {
  const cache = await caches.open(REJECTED);
  const out = [];
  for (const key of await cache.keys()) {
    const hit = await cache.match(key);
    if (hit) out.push(await hit.json());
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

async function tellEveryone(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true });
  for (const client of clients) client.postMessage(message);
}

// Sends everything waiting, oldest first. Throws if the signal is still down, which is
// what tells the browser's sync event to try again later.
async function drain(queue) {
  {
    let entry;
    while ((entry = await queue.shiftRequest())) {
      let response;
      try {
        // A clone, never entry.request itself: fetch consumes the body, and a consumed
        // request cannot be written back to the queue — unshiftRequest would throw and
        // the sale would be destroyed by the first attempt made while still offline.
        response = await fetch(entry.request.clone());
      } catch (stillOffline) {
        // Back to the front, and stop: sales replay in the order they were rung up.
        await queue.unshiftRequest(entry);
        throw stillOffline; // asks the browser to run the sync again later
      }
      if (!response.ok) {
        await recordRejection(entry.request.clone(), response);
      }
    }
  }
  await tellEveryone({ type: CHANGED });
}

// Background Sync is Chromium-only, so the sync event cannot be the only way this drains:
// on other browsers nothing would ever send. The page nudges it as soon as it is back
// online, and this stays as the belt-and-braces path where it is supported.
const salesQueue = new Queue("capitalock-sales", { onSync: ({ queue }) => drain(queue) });

// Offline sales. Tried against the network first; only a request that never got an answer
// is queued, so a sale the server actually refuses still fails in front of the cashier.
registerRoute(
  ({ url, request }) => request.method === "POST" && url.pathname === "/api/sales",
  async ({ request }) => {
    const queued = request.clone();
    try {
      return await fetch(request);
    } catch {
      try {
        await salesQueue.pushRequest({ request: queued });
      } catch {
        // Could not even keep it on this device. Say so: a cashier who is told the sale
        // is safe will not write it down again, and then it is gone for good.
        return jsonResponse(
          { detail: "Couldn't save this sale on the device. Write it down and enter it again." },
          503
        );
      }
      // 202, not an error: the sale is safe on this device and will go when the signal
      // returns. The Sales screen says so rather than claiming the sale was recorded.
      return jsonResponse({ queued: true }, 202);
    }
  },
  "POST"
);

self.addEventListener("message", (event) => {
  const type = event.data?.type;
  if (type === STATUS) {
    event.waitUntil(
      (async () => {
        const waiting = (await salesQueue.getAll()).length;
        event.source?.postMessage({ type: STATUS, waiting, rejected: await listRejected() });
      })()
    );
  }
  if (type === REPLAY) {
    // Nudged by the page. Still being offline is not an error here: the sales simply
    // stay queued and the next nudge or sync event tries again.
    event.waitUntil(drain(salesQueue).catch(() => {}));
  }
  if (type === DISMISS && event.data.key) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(REJECTED);
        await cache.delete(new Request(event.data.key));
        await tellEveryone({ type: CHANGED });
      })()
    );
  }
});

// `registerType: "autoUpdate"` expects the new worker to take over at once instead of
// waiting for every tab to close. generateSW did both of these for us.
self.skipWaiting();
clientsClaim();
