import { execSync } from "node:child_process";

/**
 * Local runs only: the durable auth rate limiter (10 sign-ups per hour per IP) persists in the
 * local D1 file between runs. Reset that one table so repeated local runs start clean. Never runs
 * against a remote target (E2E_BASE_URL) — production limits are untouched.
 */
export default function globalSetup() {
  if (process.env.E2E_BASE_URL) return;
  try {
    execSync(`pnpm --filter @kyn/api exec wrangler d1 execute kyn-db --local --command "DELETE FROM rate_limits"`, { stdio: "ignore" });
  } catch {
    /* table may not exist before the first migration; the web server migrates on start */
  }
}
