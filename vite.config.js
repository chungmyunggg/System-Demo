import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Our own worker (src/sw/sw.js), not a generated one: queuing offline sales needs a
      // background-sync route for POSTs, which generateSW cannot express.
      strategies: "injectManifest",
      srcDir: "src/sw",
      filename: "sw.js",
      registerType: "autoUpdate",
      selfDestroying: true, // demo: no service worker, nothing cached or queued
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "CapitaLock",
        short_name: "CapitaLock",
        description: "Inventory & sales for Konztrak Mrchd & Cons. Supplies",
        theme_color: "#F2F2F7",
        background_color: "#F2F2F7",
        display: "standalone",
        start_url: "/",
        // Two 512s on purpose: the maskable one is a full-bleed square because Android crops
        // it to the phone's own icon shape, while the "any" icons carry their own rounded
        // corners for the surfaces that draw them uncropped, such as the launch splash.
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "pwa-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      },
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"]
      }
    })
  ],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") }
  },
  server: {
    port: 5173
  },
  // The production build calls /api on its own origin, so previewing it needs the API
  // served from the same place. Without this the preview build has no backend, and it
  // is the only way to exercise the service worker.
  preview: {
    proxy: {
      "/api": "http://localhost:8000"
    }
  }
});
