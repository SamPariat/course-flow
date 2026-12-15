import { defineConfig } from "@playwright/test";

/** Where the app is served for the browser; it must equal the backend's PUBLIC_URL (Origin check). */
const BASE_URL: string = process.env["E2E_BASE_URL"] ?? "http://localhost:5180";

export default defineConfig({
  testDir: "./e2e",
  // The scenarios share one throwaway database and build on each other's settings, so they run in
  // file order, one at a time.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  // Written inside the container's own temp directory: the project mount is read-only.
  outputDir: "/tmp/e2e-results",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    // A stuck step fails with its own call log instead of eating the whole test timeout.
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
    locale: "en-IN",
    reducedMotion: "reduce",
    // Chromium's own sandbox needs user namespaces, which a container with every capability
    // dropped cannot create. The container (unprivileged user, no capabilities, no-new-privileges,
    // only our own dev server) is the boundary instead.
    launchOptions: { chromiumSandbox: false },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
