# Architecture

## Overview

KYN deploys as a single Cloudflare Worker that serves both the API and the static web app, backed by one D1 (SQLite) database. Everything runs on Cloudflare's free tier: no paid inference, no paid email, and no paid data.

```
Browser (React SPA)
   │  same origin: cookie session, CSRF header
   ▼
Cloudflare Worker  (apps/api/src/index.ts)
   ├── /api/*  → Hono app (createApp)  ──► D1 via Drizzle
   │               └── @kyn/intelligence (pure TS engine)
   │               └── @kyn/outreach    (templates, scheduling)
   └── everything else → Static Assets (apps/web/dist, SPA fallback, _headers)
```

`run_worker_first: ["/api/*"]` sends only API calls through the Worker code. Other paths are served from Static Assets, and unknown paths fall back to `index.html`.

## One app, three database drivers

`createApp(getDb, config)` in `apps/api/src/app.ts` is the whole API. Each environment passes it a different database:

| Where | Database | Entry |
| --- | --- | --- |
| Production / staging | D1 (`drizzle-orm/d1`) | `apps/api/src/index.ts` |
| Unit and integration tests | sql.js through `drizzle-orm/sqlite-proxy` | `apps/api/tests/harness.ts` |
| In-browser demo | sql.js running in the page | `apps/web/src/lib/demo.ts` |

The demo runs the real API and the real engine inside the browser, using an in-memory database seeded with fictional records (`apps/api/src/demo/seed.ts`). The web client's `api` module sends requests to that in-page app instead of the network. That is why the demo can never write to the server, which e2e test 27 checks.

## Packages

| Package | Responsibility | Depends on |
| --- | --- | --- |
| `@kyn/shared` | Domain enums, labels and Zod request schemas | zod |
| `@kyn/intelligence` | Classification, benchmark retrieval, hits and eligibility, funnel, economics, Monte Carlo, ranking, validation metrics | shared |
| `@kyn/outreach` | Template rendering, compose links, follow-up schedule, deceptive-subject and opt-out checks | shared |
| `@kyn/database` | Drizzle schema, SQL migrations, generated sponsor seed SQL | drizzle-orm |
| `@kyn/sponsor-catalog` | Source-linked sponsor JSON and its validation schema | zod |
| `@kyn/api` | Hono routes, auth, security, services, integrations (URL extraction, YouTube) | all of the above |
| `@kyn/web` | SPA: routes, feature modules, design system components | shared, intelligence, outreach; api, database and sponsor-catalog for the in-browser demo |

## Request lifecycle

1. `securityHeaders` sets CSP, HSTS, `nosniff`, the frame policy and `no-store` for the API.
2. `sessionMiddleware` reads the `kyn_session` cookie, hashes it with SHA-256 and loads the session row.
3. `csrfMiddleware` runs on state-changing requests. It requires a same-origin `Origin` header, plus the `X-CSRF-Token` header for signed-in users.
4. `requireUser` guards every workspace route. Each query is scoped to `c.var.user.id`.
5. Zod validates every body and query. Errors come back as `{ error: { code, message } }`.

## Free-plan constraints and how they're met

These come from Cloudflare's documentation for the Workers free plan and D1:

| Limit | Mitigation | Test |
| --- | --- | --- |
| 50 D1 queries per invocation (a `batch()` counts once) | Bulk writes go through `runBatch` (chunks of 200). Forecast snapshots and hitlist updates are batched. Program versions load in a single query | `apps/api/tests/limits.test.ts` checks query counts for import, listing, recommend, hitlist recalculation, campaign recalibration and the GET routes |
| 100 bound parameters per statement | `inIds()` passes id lists as a single JSON parameter (`json_each`) instead of `IN (?, ?, …)` | limits: "never binds more than 100 parameters" |
| 10 ms CPU per request | The engine is pure arithmetic. Forecasting all 144 sponsors costs about 5 ms extra in Node. **Not yet measured on Workers** | Measure after deploy (see DEPLOYMENT.md) |
| No paid inference | Classification is a lexicon plus TF-IDF over the creator's own corpus | engine classification tests |

## Front end

React 19, React Router 7, TanStack Query for server state and Zustand for session and UI state. Tailwind v4 provides the tokens in `apps/web/src/styles/index.css`. Overlays use radix-ui primitives, motion comes from `motion/react`, charts from Recharts (split into their own chunk), drag and drop from dnd-kit and CSV parsing from Papa Parse. Each route is code-split.

## Data flow for a forecast

```
creator profile + content records + audience snapshot
        │
        ▼
estimateHits (comparable videos) × estimateEligibility (market share)
        │
        ▼
for each funnel stage: resolveRate (override → creator outcomes → merchant → vertical → proxy → assumption → unavailable)
        │
        ▼
chainConversions → approval → payout (resolvePayout) → earnings (fee + performance − costs)
        │
        ▼
Forecast { status, stages[], evidence labels, assumptions[], limitations[], missing[] }
        │
        ├── saved as an immutable forecast_snapshot (DB trigger blocks UPDATE)
        └── ranked within its conversion family (rankHitlist)
```

The engine is described in detail in [ANALYTICS_ENGINE.md](ANALYTICS_ENGINE.md).
