import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/** Where `/api` is proxied while the backend runs outside this container. */
const API_TARGET: string = process.env["API_PROXY_TARGET"] ?? "http://host.docker.internal:8000";

export default defineConfig({
  plugins: [tailwindcss(), react()],
  server: {
    host: "0.0.0.0",
    port: 5180,
    strictPort: true,
    // The screenshots container reaches the dev server as http://devserver:5180.
    allowedHosts: ["localhost", "127.0.0.1", "web", "devserver"],
    // The server is the only source of truth: nothing may be cached by the browser.
    headers: { "Cache-Control": "no-store" },
    proxy: { "/api": { target: API_TARGET, changeOrigin: true } },
  },
  preview: { headers: { "Cache-Control": "no-store" } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    // Vitest blanks CSS by default; the contrast test reads theme.css as raw text.
    css: { include: [/\.css\?raw$/] },
  },
});
