import { defineConfig } from "@playwright/test";

// Browser-level tests, for what jsdom cannot see: it has no layout, so getBoundingClientRect
// returns zeros there. Every /api call is stubbed in the browser (see e2e/support.js), so these
// need no backend and no database - only Chrome, which `channel: "chrome"` uses as installed
// rather than downloading a browser of its own.
//
// Not covered, on purpose: the offline sale queue. It needs a real service worker (a production
// build, not this dev server) and the real backend, and is checked by hand - see "How to test
// offline" in the handoff.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:5174", channel: "chrome" },
  webServer: {
    // node + the script, not npx: one process fewer to start, and nothing to resolve first.
    // --host 127.0.0.1 because vite's default "localhost" is IPv6-only on some machines, and then
    // the readiness check below never reaches it and the run hangs without printing anything.
    command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort",
    url: "http://127.0.0.1:5174",
    reuseExistingServer: true,
    timeout: 60_000,
    // .env.development points the app at http://localhost:8000. Empty here, so calls stay on this
    // origin, where the tests answer them, and need no CORS handling.
    env: { VITE_API_URL: "" }
  }
});
