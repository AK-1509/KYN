import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against the real Worker (`wrangler dev --local`) serving the
 * built SPA from apps/web/dist, with a local D1 database migrated and seeded from the
 * committed catalog. Build the web app first (`pnpm --filter @kyn/web build`).
 *
 * Development sign-in is enabled only through explicit `--var` flags here: the
 * deployed configuration (wrangler.jsonc) is production and refuses it.
 */
const PORT = Number(process.env.E2E_PORT ?? 8787);
const BASE = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE,
    trace: "off",
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm db:migrate:local && pnpm --filter @kyn/api exec wrangler dev --local --port ${PORT} --var KYN_ENV:development --var DEV_AUTH:1`,
        url: `${BASE}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});
