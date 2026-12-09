# KYN implementation status

Last updated: 2026-12-09 · Branch `claude/optimistic-cray-fwdmo3`

This page records what actually exists and what was actually run. Anything not run is marked as **not run**.

## Test evidence at a glance

| Suite | Command | Result (last run 2026-12-09) |
| --- | --- | --- |
| Unit and integration (Vitest): engine, outreach, API, demo, free-plan limits, maintenance | `pnpm test` | **75 passed**, 0 failed |
| End-to-end (Playwright, Chromium, local Worker on D1) | `pnpm test:e2e` | **13 passed**, 0 failed; the 10 visual tests skip unless `VISUAL=1` |
| Visual QA at 390, 768, 1280, 1440 and 1920 px | `VISUAL=1 pnpm test:e2e e2e/visual.spec.ts` | **10 passed**; no horizontal overflow at any width. Screenshots are in `docs/screenshots/` |
| Research registry (pytest) | `pnpm test:py` | **12 passed** |
| Typecheck, all packages | `pnpm typecheck` | Passes |
| GitHub Actions CI (lint, typecheck, unit, research, build, Worker dry-run, e2e) | `.github/workflows/ci.yml` | **Passing** since commit `9b3fa6a`. All earlier runs failed at checkout because this repo uses SHA-256 object IDs, which `actions/checkout` cannot fetch; the workflow now checks out explicitly |
| Lint | `pnpm lint` | Passes |
| Post-deploy smoke test | `SMOKE_BASE_URL=… pnpm smoke` | Staging: 11/11 pass, in the Deploy workflow (run 48346081328) and from this session. Production: not deployed yet. |

The e2e suite runs against `wrangler dev --local`. That is the real Worker code on a local D1 (SQLite) database, not a mock.

## Acceptance tests (spec §32)

| # | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Creator can onboard without OAuth | Pass | e2e `public.spec.ts` "1. a creator signs up and onboards manually without OAuth" |
| 2 | Creator can import analytics | Pass | e2e journey, step 2; API `POST /audience/import`, `POST /content`; limits test "imports 1,000 videos within the budget" |
| 3 | Content classification returns explainable categories | Pass | engine "returns explainable categories" and "distinguishes fitness entertainment from supplement reviews"; e2e journey, step 3 |
| 4 | Sponsor catalog contains source-linked records | Pass | e2e journey, step 4; `packages/sponsor-catalog/generated/CATALOG_REPORT.md` (144 sponsors, 0 rejected) |
| 5 | Discovery supports search and filters | Pass | e2e journey, step 5; API "lists the verified catalog and returns forecasts per family" |
| 6 | Hitlist ranks comparable opportunities by projected sales | Pass | engine "ranks by expected approved sales within a family…"; e2e journey, steps 6/7 |
| 7 | Ranking can switch to expected earnings | Pass | engine "can switch to expected earnings"; e2e `pages.spec.ts` "7/12…" |
| 8 | Unsupported forecasts are clearly identified | Pass | engine "routes to needs_more_data…" (two tests); e2e journey, step 8 |
| 9 | Arbitrary sponsorship offers can be evaluated | Pass | API "evaluates an arbitrary offer with its flat fee (acceptance 9)"; the Analyze page offer panel |
| 10 | Forecasts display evidence and assumptions | Pass | engine "uses comparable videos for hits and keeps every stage traceable"; e2e journey, steps 10/11 |
| 11 | Forecast assumptions can be edited | Pass | engine "applies explicit overrides and labels them as user assumptions"; e2e journey, steps 10/11 |
| 12 | Financial calculations update immediately | Pass | e2e `pages.spec.ts` "7/12… analysis updates when an assumption changes" |
| 13 | Multiple sponsors can be compared | Pass | e2e journey, step 13 (`POST /forecasts/compare`); Compare sheets on Discover, Hitlist and Analyze |
| 14 | Forecast snapshots remain immutable | Pass | API "rejects updates to saved forecast snapshots at the database level" (trigger in migration `0001_immutable_forecasts.sql`); e2e journey, step 14 |
| 15 | Sponsors can be added to the outreach pipeline | Pass | e2e journey, steps 15–21; API "runs the outreach CRM flow without auto-sending" |
| 16 | Personalized outreach drafts can be generated | Pass | outreach "generates every template kind without inventing facts"; e2e journey |
| 17 | Drafts can be edited and copied | Pass | e2e `pages.spec.ts` "17/18/19…" |
| 18 | Email-client compose links function | Pass | outreach "builds mailto links"; e2e "17/18/19…" (mailto and Gmail links) |
| 19 | Outreach requires explicit sent confirmation | Pass | e2e "17/18/19…" ("I sent this", then "Confirm sent"); API CRM test (no state change without confirm-sent) |
| 20 | Follow-up tasks function | Pass | outreach "5 then 7 business days, then stops"; e2e journey |
| 21 | Pipeline stage changes persist | Pass | e2e journey (PATCH stage, then re-read) |
| 22 | Secured opportunities become campaigns | Pass | e2e journey, step 22 |
| 23 | Actual campaign results can be imported | Pass | e2e journey, steps 23–25; limits "records final campaign results…" |
| 24 | Comparable historical outcomes update forecasts | Pass | engine "same-merchant outcomes update CTR and CVR…" and "comparable-product outcomes update other sponsors in the same vertical only"; demo "personalises Everyday Dose… (m = 200)" |
| 25 | Hitlist rankings refresh after calibration | Pass | engine "explains ranking changes after calibration"; e2e journey, steps 23–25 |
| 26 | Private records cannot be accessed by other accounts | Pass | e2e "26. private records are not readable by another account; CSRF is enforced"; API "isolates creator profiles…" and "keeps user-submitted sponsors private…" |
| 27 | Demo records remain isolated | Pass | e2e "27. demo records never reach real workspaces" (the demo makes no server writes); demo "labels every demo sponsor and program fictional and keeps them private to the demo user" |
| 28 | Account data can be exported | Pass | e2e "28/29. account export and deletion"; API "exports account data and deletes the account" |
| 29 | Account data can be deleted | Pass | Same tests. Deletion also revokes and removes any YouTube connection first |
| 30 | Production deployment passes smoke tests | **Partial** | The smoke test passes 11/11 on staging. Production is held until the forecast routes fit the free plan's CPU limit (see Deployment) |

## Financial tests (spec checklist)

All of these are in `packages/intelligence/tests/engine.test.ts`.

| Requirement | Test |
| --- | --- |
| Correct denominators | "calculates commission on order value with correct denominators" |
| Probabilities stay in [0, 1] | "probabilities stay within [0,1]" |
| Commission | "calculates commission on order value…", "recurring commission uses a finite horizon and declared retention" |
| Fixed fee | "fixed-fee: guaranteed compensation minus costs" |
| Hybrid | "hybrid: fee + performance − costs" |
| Refunds | "refunds are not deducted twice: approval applies once to attributed conversions" |
| Break-even | "computes break-even conversions and required rates", "fee covering costs => zero break-even" |
| Currencies kept separate | "does not mix currencies" |
| Missing data | "marks earnings unavailable when terms are unknown…", "routes to needs_more_data…" (×2), "chainConversions returns null when a stage is unavailable" |
| Bayesian posterior | "computes the Beta-Binomial posterior (m·p0 + k)/(m + n)", "same-merchant outcomes update CTR and CVR with explicit prior strength" |
| Reproducible simulations | "bootstrap is reproducible with a seed", "same seed => same result; probability of break-even only when defensible" |

## Workstreams

| Workstream | Status | Depends on | Main files | Tests | Known defects / blockers |
| --- | --- | --- | --- | --- | --- |
| Research and datasets | Done | — | `research/*.md`, `research/preprocessing/`, `scripts/acquire-datasets/` | pytest (12) | No licensed creator-level conversion data exists. No supervised model was trained (`research/model-cards/NO_SUPERVISED_MODEL.md`) |
| Benchmark registry | Done | Research | `packages/intelligence/benchmarks/registry.json` (20 records: 10 published aggregates, 10 REES46 broad proxies) | engine "rejects records with fabricated or inconsistent counts" | Vertical-specific creator conversion benchmarks are not available, so real-catalog sales forecasts are mostly *scenarios* |
| Intelligence engine | Done | Registry | `packages/intelligence/src/**` | engine (40) | — |
| Sponsor catalog | Done | — | `packages/sponsor-catalog/seed-data/*.json`, `scripts/seed-sponsors/` | `pnpm verify:catalog`, catalog report | MANSCAPED and Scentbird are listed as `prospective` (search-result evidence only, because bot protection blocked the fetch). A manual browser check is needed before they count as open |
| Database and migrations | Done | — | `packages/database/src/schema.ts`, `migrations/0000–0002` | API tests (sql.js) and e2e (local D1) | D1 `kyn-db-staging` and `kyn-db` created; all three migrations applied to staging and seeded; production not yet migrated |
| API (Hono Worker) | Done | Engine, database | `apps/api/src/**` | API (17), demo (7), limits (5) | YouTube status is tied to the first creator profile (fine for the single-profile MVP) |
| Web app | Done | API | `apps/web/src/**` | e2e (13), visual (10) | The main JS chunk is 467 kB (144 kB gzip); the charts chunk is split out |
| Outreach package | Done | — | `packages/outreach/src/**` | outreach (5) | No automatic sending, by design |
| In-browser demo | Done | API, engine | `apps/api/src/demo/seed.ts`, `apps/web/src/lib/demo.ts` | demo (7), e2e 27 | — |
| Motion and visual polish | Done | Web | `docs/animation-plans/` | Visual QA and e2e | — |
| Deployment | **Staging done; production held** | Everything above | `apps/api/wrangler.jsonc`, `.github/workflows/deploy.yml`, `docs/DEPLOYMENT.md`, `scripts/smoke-test.mjs` | Smoke test 11/11 and e2e 13/13 on staging | Forecast routes use 33–52 ms CPU at p50 against the 10 ms free limit |

## Deployment

Staging: https://kyn-staging.double-agent.workers.dev, deployed by the GitHub Actions Deploy workflow. The e2e suite was also run against it (`E2E_BASE_URL=https://kyn-staging.double-agent.workers.dev pnpm test:e2e`): 13 passed, 10 visual checks skipped as designed.

| Route (staging, 2026-12-09 16:15–16:23 UTC, Workers Analytics per minute) | Requests | CPU p50 | CPU max |
| --- | --- | --- | --- |
| `GET /health` | 20 | 1.3 ms | 18.3 ms (a cold isolate just after the deploy) |
| Sign-up and sign-in (with `/me`), after browser-side key stretching | 9 | 16.9 ms | 49.5 ms |
| `GET /sponsors?creatorId` (forecasts all 144 sponsors) | 10 | 33.5 ms | 94.7 ms |
| `POST /discovery/recommend` | 4 | 33.1 ms | 80.9 ms |
| `POST /discovery/search` | 6 | 51.8 ms | 97.3 ms |
| `POST /hitlist` (one forecast and a snapshot each) | 24 | 13.8 ms | 45.3 ms |
| `POST /hitlist/recalculate` (25 entries) | 3 | 21.1 ms | 29.6 ms |
| `GET /overview` and `GET /hitlist` | 10 | 13.5 ms | 48.6 ms |

No request failed, but the free plan allows 10 ms of CPU per request, and Cloudflare only tolerates occasional overruns. Before the change, server-side PBKDF2 alone cost 56 ms per sign-up. Locally, with a warm JIT in Node, `GET /sponsors?creatorId` costs about 14 ms. The time is spread across forecasting every sponsor, Drizzle row mapping and serialising a 192 KB response; there is no single hot spot.
