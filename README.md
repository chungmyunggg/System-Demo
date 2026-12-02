# CapitaLock Frontend

## Setup
```bash
npm install
npm run dev
```
Requires the backend running on http://localhost:8000 (see repo root CLAUDE.md / GROUP_INSTRUCTIONS.md).
`.env.development` already points the dev server there; copy `.env.example` to `.env` only to use a
different backend address. A production build calls `/api` on whatever origin it is served from, so it
needs no address at all.

Test logins: admin/admin123 (admin), staff/staff123 (staff).

## Tests
- `npm test` - unit tests (vitest, jsdom). No backend needed.
- `npm run test:e2e` - browser tests (Playwright) for what jsdom cannot see, which is layout: where the
  item list opens, names cut off on a phone, a screen scrolling sideways. Needs Chrome installed. It starts
  its own dev server on 127.0.0.1:5174 and answers every `/api` call itself (`e2e/support.js`), so it needs
  no backend and no database. The offline sale queue is not covered: it needs a production build and the
  real backend, so it is checked by hand (see the handoff, "How to test offline").

## What's built
Every screen talks to the real backend. Login stores the JWT in localStorage and reads the role from it;
the server re-checks the role on every request.

- **Dashboard, Inventory, Sales, Purchases, Returns, Damaged items** - the transactional core. Voiding is
  soft: it reverses the stock movement and writes the void ledger.
- **Analytics** - Frozen Capital results. Its "Sample data" banner stays until the model is trained on the
  client's real data.
- **Reports, Admin** - admin only (accounts, roles, reports).
- **Settings** - Appearance, System, Suppliers (admins add, edit and switch suppliers off), and for admins
  Receipts (where automatic receipt numbering continues from) and the Audit Log.
- **Installable PWA** with a hand-written service worker (`src/sw/sw.js`, via vite-plugin-pwa's
  `injectManifest`). A sale rung up with no signal is kept on the device and sent when the connection is
  back; the item list and recent sales are saved for offline reading.

Known limits, on purpose: only sales are queued offline (purchases, returns and damaged items are not), and
nothing can be voided offline.

## Structure
```
src/
  lib/         API client (api.js) - every fetch() lives here - plus the JWT helper, formatting, pricing
  context/     AuthContext (current user/role), and the sale and purchase carts
  hooks/       useOnlineStatus, useSaleQueue, useMediaQuery
  components/  Layout, forms and dialogs shared across screens; ui/ holds the shadcn-style primitives
  pages/       one file per screen, matching the routes in App.jsx
  sw/          the service worker
e2e/           Playwright browser tests and their stubbed API
```
