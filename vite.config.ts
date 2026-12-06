import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { VitePWA } from "vite-plugin-pwa"

// The sandbox page lives in public/sandbox/ and is served as-is (classic scripts, no bundling).
export default defineConfig(({ mode }) => ({
  base: mode === "production" ? "/tosh3/" : "/",
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["tosh3-logo.svg", "tosh-sheet.svg"],
      manifest: {
        name: "Tosh3",
        short_name: "Tosh3",
        description: "A text-first Scratch IDE",
        theme_color: "#1c1c24",
        background_color: "#15151b",
        display: "standalone",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff,woff2}"],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        // The app is a single page with no client-side router, and /docs/ and
        // /sandbox/ are separate static pages that must not be shadowed by the
        // cached app shell.
        navigateFallback: null,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom"],
          codemirror: [
            "codemirror",
            "@codemirror/commands",
            "@codemirror/language",
            "@codemirror/state",
            "@codemirror/view",
            "@codemirror/autocomplete",
          ],
        },
      },
    },
  },
}))
