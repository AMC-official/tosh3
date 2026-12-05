import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { VitePWA } from "vite-plugin-pwa"

// The sandbox page lives in public/sandbox/ and is served as-is (classic scripts, no bundling).
export default defineConfig({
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
        scope: "/",
        start_url: "/",
        icons: [
          { src: "tosh3-logo.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff,woff2}"],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
      },
    }),
  ],
})
