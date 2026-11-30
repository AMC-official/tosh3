import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// The sandbox page lives in public/sandbox/ and is served as-is (classic scripts, no bundling).
export default defineConfig({
  plugins: [react(), tailwindcss()],
})
