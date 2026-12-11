# KYN implementation status

Last updated: 2026-12-11 · Branch `main`

This page records what actually exists and what was actually run. Anything not run is marked as **not run**.

## Test evidence at a glance

| Suite | Command | Result (last run 2026-12-11) |
| --- | --- | --- |
| Unit and integration (Vitest): engine, import interpreter, browser file decoding, channel lookup, consent and pooled dataset, established and new-creator journeys, engine CPU budget, outreach, API, demo, free-plan limits, maintenance | `pnpm test` | **183 passed**, 0 failed (2026-12-11, after merging main; Vitest 4.1.12) |
| End-to-end (Playwright, Chromium, local Worker on D1) | `pnpm test:e2e` | **18 passed**, 0 failed (2026-12-11, after merging main); the 10 visual tests skip unless `VISUAL=1` (visual suite **not re-run** for the Terms, consent, Beta or import screens) |
| Visual QA at 390, 768, 1280, 1440 and 1920 px | `VISUAL=1 pnpm test:e2e e2e/visual.spec.ts` | **10 passed**; no horizontal overflow at any width. Screenshots are in `docs/screenshots/` |
| Research registry (pytest) | `pnpm test:py` | **12 passed** (2026-12-10; not re-run, nothing under `research/` changed) |
| Typecheck, all packages | `pnpm typecheck` | Passes |
| GitHub Actions CI (lint, typecheck, unit, research, build, Worker dry-run, e2e) | `.github/workflows/ci.yml` | **Passing** since commit `9b3fa6a`. All earlier runs failed at checkout because this repo uses SHA-256 object IDs, which `actions/checkout` cannot fetch; the workflow now checks out explicitly |
| Lint | `pnpm lint` | Passes |
| Dependency audit | `pnpm audit` | No known vulnerabilities (2026-12-10, after upgrading Vitest to 4.1.12 and overriding `@esbuild-kit/core-utils`' esbuild to ^0.25) |
| Post-deploy smoke test | `SMOKE_BASE_URL=… pnpm smoke` | Staging: passed in Deploy runs 48690373419 (`b420e64`, migration `0003` applied) and 48691583417 (`0f853b5`), 2026-12-11; earlier 11/11 (Deploy run 48352724934). Production: passed in Deploy run 48701604724 (2026-12-11, `main` at `7f13f14`, migration `0003` applied); earlier 11/11 (Deploy run 48355896582, attempt 2; on attempt 1 the deep-link check failed seconds after the Worker was first created and passed when re-run). |

The e2e suite runs against `wrangler dev --local`. That is the real Worker code on a local D1 (SQLite) database, not a mock.

## Terms, data-sharing consent, new creators (Beta) and the established-creator budgets (2026-12-11)

| Change | Evidence |
| --- | --- |
| Terms of Service at `/terms`; sign-up requires ticking "I agree" (`acceptTerms: true`); the accepted version and time are stored (migration `0003`). Accounts without the current version are asked to accept it (`PUT /account/terms`) before using the app. **The Terms text is a plain-language draft and has not had legal review** | `consent.test.ts` (refused without acceptance, version recorded, old accounts re-asked, only the current version accepted); e2e "1b" (the form refuses without the box ticked) |
| Data-sharing opt-in: a dialog right after onboarding creates the profile ("No, keep it private" and "Yes, share my analytics" are equally prominent), a switch in Settings → Data, `PUT /account/data-sharing`. Unanswered counts as no; consent is tied to a version | `consent.test.ts`; e2e "1" (yes, then off in Settings), "1b" (no), established journey |
| Pooled dataset (`apps/api/src/services/dataset.ts`, `pnpm dataset:export`): opted-in accounts only, creator-supplied data only (never YouTube data; YouTube-derived profile numbers are nulled), salted pseudonyms, month-level dates, no names, emails, links, titles, notes or sponsor names | `consent.test.ts` "includes only opted-in creators' own data…" and an SQL-injection guard. The export script has **not** been run against staging or production |
| New-creator path (Beta): "Just starting out?" in onboarding, and a channel link with fewer than five videos with views suggests it. `stage: "new"` makes hits a *User assumption* (so the forecast is a Scenario), capped by the first videos' median when that is lower. The Beta badge shows in onboarding, the top bar, Overview and Discover; the stage can be changed in the profile | `new-creator.test.ts` (6), `established-creator.test.ts` "new-creator path", e2e "new creator (Beta)…" and "a channel link with too little history…" |
| Fixed: a one-field `PATCH /creators/:id` wiped geography, secondary niches and saved campaign assumptions, and a partial forecast assumption reset placement, window and fee (Zod 4 applies `.default()` inside `.partial()`). Patch schemas are now built from fields without defaults | `established-creator.test.ts` "never resets other settings when one field is edited" (reproduced first with a temporary test: geography `{US:0.7, OTHER:0.3}` became `{}`) |
| Fixed: after "Create my profile", onboarding could land on Overview instead of Discover (the profiles refetch re-armed the "already has a profile" redirect before the navigation committed) | e2e "new creator (Beta)…" asserts the URL |
| Faster pages: routes now load their code through the router's `lazy` instead of `React.lazy` + Suspense, which React 19 holds back for 300 ms after a fallback shows. Time to the main heading, measured in the page on the local Worker: app pages **~420 ms → 117–210 ms**, `/terms` 387 → 85 ms, `/signup` 436 → 149 ms | e2e established journey, `PRINT_BUDGET=1` output |
| Faster engine: publish dates are parsed once per video, not once per sponsor. One forecast on a 460-video channel: **0.152 → 0.065 ms** (hits 0.112 → 0.029 ms), so a 40-sponsor hitlist recalculation needs about 2.6 ms of the Workers Free plan's 10 ms CPU | `cpu-budget.test.ts` (fresh objects each run, median of 7, under 10 ms; it failed under parallel load before the change) |
| Accessibility: `ink-2` and `ink-3` darkened to `#536176` and `#606e83` (both now at least 4.5:1 on every surface); sign-in, sign-up, onboarding and methodology gained a `<main>` landmark | axe (WCAG 2.1 A/AA, serious and critical) on every page of the established journey and the Beta path: 0 violations. Before: colour-contrast failures on sign-up and onboarding |

**Quality budgets** (`e2e/established.spec.ts`, local Worker; a failing budget means fix the page, not the number):

| Budget | Limit | Measured 2026-12-11 |
| --- | --- | --- |
| Main heading in the DOM after navigation | 600 ms | 85–210 ms on all 16 pages visited |
| JavaScript decoded for the first app page (Discover) | 1.2 MB | 0.97 MB |
| Console errors and uncaught exceptions | 0 | 0 |
| axe serious or critical violations (WCAG 2.1 AA) | 0 | 0 |
| D1 queries per request (every route in the journey, 60-video channel plus a 400-video import) | 50 | 18 at most (`POST /campaigns/:id/observations`) |
| Bound parameters per query | 100 | 22 at most |
| Engine CPU for a 40-sponsor recalculation, 460 videos | 10 ms | about 2.6 ms |

The realistic channel lives in `apps/api/tests/fixtures/established-channel.ts` (60 long-form videos over 18 months, seeded): the API journey checks that hits equal the median of the mature comparable videos, that the qualified share equals the audience in the sponsor's markets, that the browser's local engine gives the same forecast as the API, and that a mature campaign result turns the click stage into *Creator observed*. `PRINT_BUDGET=1` prints the per-route query table and the page timings.

**On staging** (2026-12-11, Deploy run 48690373419 from `main` at `b420e64`: tests, build, remote migration including `0003`, seed and smoke all passed). A browser probe with one throwaway account, deleted at the end, against `kyn-staging.double-agent.workers.dev`: **29 of 30 checks passed** on the first run.

- Passed: `/terms` renders; sign-up is refused until the Terms box is ticked, and the API returns 400 without `acceptTerms`; the Terms version is recorded and data sharing starts unanswered.
- Passed: a real channel lookup (`@YouTube`, keyless public feed) reached the confirm step. The feed had too few long-form videos, so the Beta path was suggested, and declining the suggestion worked.
- Passed: onboarding landed on Discover, the consent dialog appeared, and "No" was stored. The Settings switch turned sharing on and off again.
- Passed: a one-field PATCH kept secondary niches, saved assumptions and geography.
- Passed: a Beta profile showed the badge and notice, and its forecast labelled hits *User assumption* (1,500 expected hits, status *needs more data*).
- Passed: no console errors, and the probe account was deleted (200).
- Time to the main heading over the network was 0.6–1.1 s. That is not comparable with the local budget.
- **Failed, now fixed:** axe flagged `/app/outreach` for a creator with no opportunities (`aria-valid-attr-value`, critical). With the pipeline empty, the Board/List tab's `aria-controls` pointed at a panel that wasn't rendered. The local journey had only visited Outreach after adding an opportunity.
  - The fix: both tab panels now always render, and the loading, empty and no-match states sit inside them.
  - The established journey now visits the empty pipeline first. It failed against the old page and passes with the fix: `pnpm test` 183 passed, `pnpm test:e2e` 18 passed, typecheck and lint clean.
  - Redeployed to staging in Deploy run 48691583417 (`main` at `0f853b5`; every step passed). The same probe, with a fresh throwaway account deleted at the end, then passed **30 of 30**. Pages reached their main heading in 0.54–0.98 s over the network.

**On production** (2026-12-11, Deploy run 48701604724 from `main` at `7f13f14`, after the user approved it). Every step passed: tests, build, remote migration including `0003`, seed and smoke.
- Read-only checks passed:
  - health reports `production`;
  - dev auth is off;
  - `/terms`, `/signup`, `/app/outreach` and `/methodology` return 200;
  - the CSP header matches staging's;
  - production serves the same JavaScript bundle (`index-kL_FaHn_.js`) as the staging build that passed 30 of 30.
- The browser probe was **not** run on production, because it creates a throwaway account there.

## Onboarding from a channel link (2026-12-10)

| Change | Evidence |
| --- | --- |
| Sign-up now lands on onboarding. Before, staging sent a new account from `/onboarding` straight back to `/signup`, because the landing page's cached signed-out `/me` was served to onboarding. Sign-up and sign-in now reset the query cache, and signed-in visitors to `/signup` or `/login` skip ahead | Reproduced on staging (2026-12-10): `POST /auth/signup` 201 with a session cookie, then `/onboarding` → `/signup`. The probe account was deleted. e2e "1b" starts on the landing page and checks the redirect. The bounce did not reproduce against the local Worker with the old code. **Confirmed fixed on staging** after Deploy run 48655071466 and **on production** after Deploy run 48680865128 (2026-12-11; tests, build, migrate, seed and smoke passed in both): sign-up → `/onboarding` and stays there, and a keyless lookup of `@YouTube` returns a preview. Both probe accounts were deleted |
| Onboarding asks for one channel link: Channel → Confirm → Audience. Typical views, upload rate and niches come from the channel's own videos (`summarizeVideos`, the engine's 30–400-day comparable rule; the classifier runs in the browser). Manual entry and CSV are secondary links | e2e "1b"; unit "derives typical views from mature videos" |
| `POST /integrations/youtube/lookup`: Data API with `YOUTUBE_API_KEY`, otherwise the public channel page and RSS feed; `{ mine: true }` reads the OAuth-connected channel and YouTube Analytics countries | `youtube-lookup.test.ts` (fake `fetch`, host allow-list asserted). The keyless fallback was run once against real YouTube through staging (2026-12-10): `@YouTube` resolved and its feed was read (2 long videos; 13 Shorts left out; no avatar, because the channel page didn't yield one). The Data API and OAuth paths have **not** been run against real YouTube: neither deployed Worker has `YOUTUBE_API_KEY` or OAuth secrets set |
| Audience geography offers every country (ISO 3166-1, 250 codes) instead of six | e2e "1" adds Japan and the United States |

## Acceptance tests (spec §32)

| # | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Creator can onboard without OAuth | Pass | e2e `public.spec.ts` "1. a creator signs up and onboards manually without OAuth" (manual path, any of 250 countries) and "1b. … pastes a channel link and lands in the app" (link path, lookup response stubbed in the browser) |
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
| 30 | Production deployment passes smoke tests | **Pass** | https://kyn.double-agent.workers.dev: smoke 11/11 in the Deploy workflow and from this session. A browser check with a throwaway account (deleted afterwards) confirmed production D1 matches the shipped catalog (144 sponsors) and that Discover calls only `/me`, `/creators` and `/discovery/context` |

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
| Intelligence engine | Done | Registry | `packages/intelligence/src/**` | engine (41), sponsorship (11), ingest (12) | — |
| Existing-channel onboarding and file import | Done (local); not deployed or checked on staging | Engine, API, web | `packages/intelligence/src/ingest/`, `apps/web/src/lib/ingest/decode.ts`, `apps/web/src/features/import/`, `apps/web/src/features/onboarding/OnboardingPage.tsx`, `POST /campaigns/history`, `GET /sponsors/brands`, `yourNumbers` in `GET /campaigns/summary`, retrieval tier 2b | ingest (12), decode (7), engine "other-category outcomes…", API "imports past sponsorships…", limits (200 deals and the brand list within the D1 budget), e2e 1 (both onboarding paths) | Files are read in the browser, so a large import costs the browser, not the Worker; the write route was not timed on staging. PDFs and legacy .xls/.doc are not read (the creator is asked to export or paste). Text extraction is rule-based: it needs a metric word next to each number and marks every text-derived deal for review |
| Repeat-sponsorship signals | Engine and API done; no UI yet | Engine, classifier | `packages/intelligence/src/sponsorship/`, `GET /audience/:creatorId/sponsorships` | sponsorship (11), API "reports repeat sponsorships…", limits (route within the D1 budget) | No cross-creator niche corpus: no lawful source has been chosen (ANALYTICS_ENGINE.md §10), so the brand-adjusted index needs two of the user's own channels. Locally, 50 videos take about 4 ms and a worst case of 1,000 sponsored videos about 25 ms, so large corpora will exceed the Worker's 10 ms CPU, as large video imports do. Not measured on staging |
| Sponsor catalog | Done | — | `packages/sponsor-catalog/seed-data/*.json`, `scripts/seed-sponsors/` | `pnpm verify:catalog`, catalog report | MANSCAPED and Scentbird are listed as `prospective` (search-result evidence only, because bot protection blocked the fetch). A manual browser check is needed before they count as open |
| Database and migrations | Done | — | `packages/database/src/schema.ts`, `migrations/0000–0002` | API tests (sql.js) and e2e (local D1) | D1 `kyn-db-staging` and `kyn-db` created; all three migrations applied and the catalog seeded on both |
| API (Hono Worker) | Done | Engine, database | `apps/api/src/**` | API (21), demo (7), limits (6) | YouTube status is tied to the first creator profile (fine for the single-profile MVP) |
| Web app | Done | API | `apps/web/src/**` | decode (7), e2e (14), visual (10) | The main JS chunk is 469 kB (145 kB gzip); the charts chunk is split out |
| Outreach package | Done | — | `packages/outreach/src/**` | outreach (5) | No automatic sending, by design |
| In-browser demo | Done | API, engine | `apps/api/src/demo/seed.ts`, `apps/web/src/lib/demo.ts` | demo (7), e2e 27 | — |
| Motion and visual polish | Done | Web | `docs/animation-plans/` | Visual QA and e2e | — |
| Deployment | **Done (staging and production)** | Everything above | `apps/api/wrangler.jsonc`, `.github/workflows/deploy.yml`, `docs/DEPLOYMENT.md`, `scripts/smoke-test.mjs` | Smoke test 11/11 and e2e 13/13 on staging | Catalog-wide forecasting moved to the browser; remaining routes 1–16 ms at p50, recalculation 34 ms (see Deployment) |

## Deployment

Staging: https://kyn-staging.double-agent.workers.dev, deployed by the GitHub Actions Deploy workflow. The e2e suite was also run against it (`E2E_BASE_URL=https://kyn-staging.double-agent.workers.dev pnpm test:e2e`): 14 passed (after commit a8002cf), 10 visual checks skipped as designed.

CPU per request on staging after both fixes (commit a8002cf, 2026-12-09 16:46–16:56 UTC, Workers Analytics per-minute quantiles; the free plan allows 10 ms):

| Route | Requests | CPU p50 | CPU max |
| --- | --- | --- | --- |
| `GET /health` | 20 | 1.4 ms | 15.0 ms |
| `GET /me` | 20 | 4.5 ms | 10.8 ms |
| `GET /discovery/context` without a creator, before | 15 | 5.7 ms | 28.7 ms |
| `GET /discovery/context` with a creator (no videos), before | 15 | 15.7 ms | 29.2 ms |
| `GET /discovery/context` without a creator, after (commit 000a873, 18:18 UTC) | 15 | 4.5 ms | 27.9 ms |
| `GET /discovery/context` with a creator (30 videos, one saved sponsor), after (commit 000a873, 18:17 UTC) | 15 | 4.5 ms | 15.6 ms |
| Sign-up and sign-in (with `/me`) | 9 | 9.9 ms | 33.8 ms |
| `GET /hitlist` | 15 | 9.5 ms | 30.7 ms |
| `GET /overview` | 15 | 9.4 ms | 30.4 ms |
| `GET /sponsors/:id` and `POST /forecasts/estimate` (one forecast each) | 16 | 12.6 ms | 24.9 ms |
| `POST /hitlist` (one forecast and a snapshot each) | 15 | 14.3 ms | 39.5 ms |
| `POST /hitlist/recalculate` (15 entries), before batching | 5 | 34.3 ms | 79.6 ms |
| `POST /hitlist/recalculate` (15 entries), after batching (commit dd72cbb), nothing changed | 5 | 15.4 ms | 36.6 ms |
| `POST /hitlist/recalculate` (15 entries), after batching, all 15 changed | 10 | 26.7 ms, then 17.5 ms | 34.4 ms |
| `PATCH /creators/:id`, same run, for comparison | 5 | 9.2 ms | 19.7 ms |

The routes that forecast the whole catalog no longer run on the Worker: the browser answers them (ARCHITECTURE.md, "Discovery runs in the browser"). Before, they measured 33.5 ms (`GET /sponsors?creatorId`), 33.1 ms (`/discovery/recommend`) and 51.8 ms (`/discovery/search`) at p50, and a sign-up 56 ms. No request failed in either run. What remains above 10 ms at p50 is single-sponsor forecasting and the hitlist recalculation (a deliberate, occasional action). Recalculation now writes all its snapshots in one statement per 50 rows (the rows travel as one JSON parameter and SQLite expands them), relinks the hitlist in one statement, reads old snapshots as text and keeps identical forecasts' existing snapshots. Locally that cut its JavaScript time per request from 9.6 to 6.3 ms when every forecast changes and to 4.1 ms when none does. The engine itself accounts for about 0.15 ms; the rest is the per-request overhead every route pays (Drizzle-built reads and, on quiet isolates, code that is not yet optimised). The per-user context dropped from 15.7 to 4.5 ms in two steps. First, the benchmark registry, 37 KB of its 37.5 KB response, moved into the static catalog under the same version hash: 11.9 ms (commit 7aca944). Second, the creator's six reads became one statement: 4.5 ms (commit 000a873). The probe also confirmed on D1 that this statement returns the creator's videos in insertion order, with their content verticals, saved sponsors and geography. The minute of that probe that included a 30-video import peaked at 126 ms.

Video imports were then optimised (commit 8ddfcd6). The classifier had built a new regular expression for every term, field and video. Terms are now indexed by their first token and checked against each field's token set (an exact pre-check), before the unchanged whole-word expression, compiled once, counts the matches. Its output is byte-identical to before on the demo and synthetic corpora, and it runs about 7 times faster. The writes went from two Drizzle inserts per video to a few JSON-payload statements in one atomic batch (`content-import.test.ts` checks the stored rows against Drizzle's, value and type). Locally a 30-video import went from 40 to 8.2 ms and a 1,000-video import from 1,083 to 170 ms. On staging (2026-12-09 18:50–18:52 UTC):

| Video import (each replaces the previous one) | Requests | CPU p50 | CPU max |
| --- | --- | --- | --- |
| 30 videos | 10 | 8.5 ms | 32.2 ms |
| 300 videos | 3 | 52.8 ms | 57.9 ms |
| 1,000 videos (the minute also has one small `GET`) | 3 | 133.9 ms | 197.7 ms |

All of them succeeded, and all 1,000 videos were stored and classified. Classification costs about 0.1 ms per video, so imports of more than a few dozen videos still exceed 10 ms. Imports are occasional and these succeeded, but nothing guarantees that a large import will: on the free plan it could fail with error 1102. Moving classification to the browser would remove this; it has not been done. These figures come from a low-traffic probe, so most requests ran on isolates whose code was not yet optimised. Cloudflare tolerates occasional overruns on the free plan; a sustained overrun returns error 1102, and the Worker then answers 503 only for that request.
