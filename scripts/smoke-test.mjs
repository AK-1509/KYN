#!/usr/bin/env node
/**
 * Post-deploy smoke test. Usage: SMOKE_BASE_URL=https://kyn.<account>.workers.dev pnpm smoke
 * Checks the SPA shell, API health, security headers, auth gating and CSRF protection. Read-only:
 * it creates no accounts and writes no data.
 */
const base = (process.env.SMOKE_BASE_URL || process.argv[2] || "http://localhost:8787").replace(/\/$/, "");
let failures = 0;
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

const home = await fetch(`${base}/`);
const html = await home.text();
check(home.ok && html.includes('<div id="root">'), "SPA shell served", `${home.status}`);
check(!!home.headers.get("content-security-policy"), "CSP header on HTML");
check(home.headers.get("x-frame-options") === "DENY", "X-Frame-Options DENY");

const deep = await fetch(`${base}/app/discover`);
check(deep.ok && (await deep.text()).includes('<div id="root">'), "SPA fallback for deep links");

const health = await fetch(`${base}/api/health`);
const hj = await health.json().catch(() => ({}));
check(health.ok && hj.ok === true, "API health", JSON.stringify(hj));
check(hj.mode !== "development", "Not running in development mode", hj.mode);
check(health.headers.get("cache-control") === "no-store", "API responses are not cached");

const me = await fetch(`${base}/api/me`).then((r) => r.json());
check(me.user === null && !me.devAuth, "Anonymous /me has no user and no dev auth");

const prot = await fetch(`${base}/api/creators`);
check(prot.status === 401, "Workspace routes require sign-in", `${prot.status}`);

const dev = await fetch(`${base}/api/auth/dev-login`, { method: "POST", headers: { origin: base } });
check(dev.status === 404 || dev.status === 401, "Development sign-in is not exposed", `${dev.status}`);

const csrf = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
check(csrf.status === 403, "Cross-origin POST blocked", `${csrf.status}`);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
process.exit(failures ? 1 : 0);
