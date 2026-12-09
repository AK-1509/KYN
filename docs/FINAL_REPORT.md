# KYN: final implementation report

Date: 2026-12-09 · Branch `claude/optimistic-cray-fwdmo3`

## 1. Summary

KYN is built end to end: all six modules, the forecasting engine, a source-linked sponsor catalog, an isolated demo workspace, security controls, documentation, and automated tests at four levels. Every result below comes from a run in this repository.

**Deployed.** Production: https://kyn.double-agent.workers.dev. Staging: https://kyn-staging.double-agent.workers.dev. Both go out through the GitHub Actions Deploy workflow and pass the smoke test; the e2e suite passes against staging. Some routes still exceed the free plan's 10 ms CPU per request at p50 (§10).

## 2. Completed functionality

| Module | Delivered |
| --- | --- |
| Sponsor Discovery | Catalog search with filters and paging; recommendations grouped by conversion family; sponsor detail with sources, published contact pathways and a per-sponsor forecast; private sponsor submission, including URL extraction (SSRF-guarded); comparison |
| Sponsor Hitlist | Ranking within each family by expected sales (default), earnings, conservative earnings, EPM, evidence, accessibility or recency; a separate *Needs more data* section; recalculation with explanations for each change; CSV export |
| Audience Intelligence | Manual onboarding, YouTube Studio CSV import, optional YouTube OAuth; explainable classification with user corrections; audience distributions |
| Sponsor Valuation | Funnel with evidence per stage; editable assumptions with instant updates; arbitrary offers (commission, flat payout, fixed fee, hybrid); break-even; CTR × CVR sensitivity heatmap; seeded Monte Carlo; negotiation calculators; offer comparison; immutable snapshots |
| Outreach CRM | Pipeline board and list, drag-and-drop stages; template drafts that include projections only when the creator approves; edit and copy; `mailto:` and Gmail compose links; explicit sent confirmation; follow-ups at 5 and then 7 business days; replies, notes, terms, opt-out, close reasons |
| Campaign Performance | Convert a secured deal (original forecast frozen with the agreed terms and currency); manual or CSV results (daily or running totals); forecast vs actual; Beta-Binomial recalibration and hitlist refresh; leave-one-out validation on the creator's own campaigns |
| Platform | Accounts, sessions, CSRF, rate limits, security headers, data export and deletion, a daily expired-row purge, an in-browser demo workspace with every record labelled fictional |

## 3. Research findings

- **No open creator-level conversion data exists.** Every candidate source fails on licence, on validity, or on not matching creator traffic (`research/DATASET_DISCOVERY.md`, `LICENSE_AUDIT.md`, `DATASET_COMPARISON.csv`).
- **REES46** (a multi-category store, about 17 GB of event logs from October 2019 to April 2020) is the largest usable log. Its licence covers free use with attribution, and commercial use is not addressed. It is therefore used only for **derived aggregate statistics**: on-site view → purchase and cart → purchase rates by category, with Wilson intervals. It is registered as a *broad proxy*. No model was trained on it.
- **CASCADE** has an acceptable licence (Apache-2.0), but its refund-heavy users were deliberately upsampled. It was used only to exercise the pipeline.
- **Published aggregates** (Agentio's YouTube integration CVR by creator tier, Unbounce, AppTweak, ChartMogul, impact.com AOV) give weak priors for the stages the logs can't cover.
- **Stages with no defensible open benchmark**: exposure → click, approval rate, lead → sale and install → qualified. The product treats these as explicit user assumptions or as *Unavailable*.

## 4. Datasets used

| Source | Role | Records in the registry |
| --- | --- | --- |
| REES46 (multi-category store, plus the cosmetics store) | Broad proxy (view → purchase, cart → purchase by category) | 10 |
| Agentio 2026 YouTube creator playbook | Comparable benchmark (click → purchase, by creator tier) | 3 |
| Unbounce 2024 | Broad proxy (click → lead) | 3 |
| AppTweak 2025 | Broad proxy (click → install) | 2 |
| ChartMogul 2026 | Broad proxy (trial → paid) | 1 |
| impact.com 2025 | Broad proxy (average order value) | 1 |

The raw data is not committed (`research/datasets/` is gitignored and reproducible with `scripts/acquire-datasets/`, which records checksums). Derived outputs and the registry are committed.

## 5. Methodology

A transparent funnel model: hits from comparable videos × eligible exposure × CTR × CVR × (second stage) × approval rate. Each stage resolves through a fixed evidence hierarchy, and the creator's own mature results personalise it through a Beta-Binomial update (m = 200 by default). Economics are exact integer arithmetic. Uncertainty comes from a seeded Monte Carlo over the Beta posteriors. See `docs/ANALYTICS_ENGINE.md`.

**No supervised model was trained.** `research/model-cards/NO_SUPERVISED_MODEL.md` documents why, and the conditions that would justify training one later.

## 6. Validation

- **Statistical correctness** is unit-tested: posterior formula, Beta CDF and quantiles against known values, numpy-compatible quantiles, seeded bootstrap and Monte Carlo reproducibility, probability bounds, monotone sensitivity.
- **Financial correctness**: every item on the spec's financial test list has a named test (`docs/IMPLEMENTATION_STATUS.md`).
- **Predictive accuracy on real creator sponsorships has not been measured.** No such outcome data was available. The back-test (`GET /campaigns/validation/:creatorId`) and the metrics (log loss, Brier, ECE, coverage, Spearman, NDCG) are implemented and tested, ready for when creators import their own results.
- **Demo consistency**: the demo hitlist is reproduced by the real engine from fictional inputs, with no hardcoded ordering (demo test).

## 7. Tests (all run on 2026-12-09)

| Suite | Result |
| --- | --- |
| Vitest: engine 40, outreach 5, API 17, demo 7, free-plan limits 5, maintenance 1 | **75 / 75 passed** |
| Playwright e2e against the local Worker on D1 | **13 / 13 passed** |
| Playwright visual QA at 390, 768, 1280, 1440 and 1920 px | **10 / 10 passed**, no page overflow; screenshots in `docs/screenshots/` |
| pytest (research registry) | **12 / 12 passed** |
| Typecheck and ESLint | Pass |

The 30 acceptance tests are mapped to evidence in `docs/IMPLEMENTATION_STATUS.md`. Tests 1–29 pass, locally and against staging. Test 30 (production smoke) passes.

## 8. Limitations

- Sales forecasts for most real catalog sponsors are **scenarios**, because no vertical-specific creator conversion benchmarks exist. The UI labels them that way, and they improve as creators import results.
- Earnings show as *Unavailable* where sponsors don't publish terms (87 of 144 sponsors don't).
- MANSCAPED and Scentbird are `prospective`, because bot protection blocked verification. They need a manual check.
- YouTube OAuth needs the operator's own Google OAuth client. Without it, CSV import covers the same analysis.
- The YouTube connection is tied to the account's first creator profile. That's fine for the single-profile MVP.
- Single-sponsor forecasts, the per-user discovery context and hitlist recalculation still exceed the free plan's 10 ms CPU at p50 on a low-traffic staging probe (12–34 ms; §10). The catalog-wide forecast routes, previously 33–52 ms, now run in the browser.
- The main JS chunk is 467 kB (144 kB gzipped). Routes and charts are already split.

## 9. Costs

**$0.** Everything runs on free tiers: Cloudflare Workers, Static Assets, D1 and Cron Triggers. No paid APIs, LLM inference, datasets, email services or hosting are used. If a free quota runs out, the Worker returns 503 rather than enabling anything billable.

## 10. Deployment status and blockers

| Item | Status |
| --- | --- |
| Deploy pipeline | `.github/workflows/deploy.yml`, dispatched by hand per environment: tests, build, migrations, deploy, seed, smoke test. Runs from GitHub because this session's network proxy rewrites the `Authorization` header that Wrangler's asset upload needs |
| Staging | **Deployed** (run 48346081328, commit 015c991). D1 `kyn-db-staging` migrated (0000–0002) and seeded with 2,828 rows. Smoke test 11/11. e2e 13/13 with `E2E_BASE_URL` set to staging |
| Production | **Deployed** (run 48355896582, commit 9015b44). D1 `kyn-db` migrated and seeded. Smoke 11/11. Browser check: production D1 matches the shipped catalog, and Discover is answered in the browser |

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

All of them succeeded, and all 1,000 videos were stored and classified. Classification costs about 0.1 ms per video, so imports of more than a few dozen videos still exceed 10 ms. Imports are occasional and these succeeded, but nothing guarantees that a large import will: on the free plan it could fail with error 1102. 

Classification then moved to the browser (commit 941379e): the import dialog runs the same classifier and sends the results; the Worker validates and stores them (SECURITY.md). Measured on staging as an A/B on one deployment, with the same rows sent with and without browser classifications (2026-12-09 19:55–19:58 UTC):

| Video import | Classified on the Worker | Classified in the browser |
| --- | --- | --- |
| 1,000 videos (3 requests each) | p50 163.5 ms, max 223.6 ms | p50 101.2 ms, max 108.7 ms |
| 300 videos (4 requests each) | p50 31.9 ms, max 99.5 ms | p50 51.7 ms, max 72.0 ms |

At 1,000 videos that is about 40% less; at 300 the two overlap within this probe's noise. The classifications make a 1,000-video request about 1 MB, and what remains is proportional to that size: reading the body, validating it and building the insert payloads (locally about 51 ms of JavaScript per 1,000 videos under a profiler; the rest of a local run is sql.js, which on Workers is D1's work). A 30-video import measured 7.9 ms. Large imports therefore still exceed 10 ms. Fitting them would mean uploading in chunks of a few dozen videos and committing them together, which has not been built. These figures come from a low-traffic probe, so most requests ran on isolates whose code was not yet optimised. Cloudflare tolerates occasional overruns on the free plan; a sustained overrun returns error 1102, and the Worker then answers 503 only for that request.

Two changes brought the Worker close to the free plan's budget: password stretching moved into the browser (PBKDF2-SHA-256 at 600,000 iterations; `docs/SECURITY.md`), and so did listing, search and recommendations, which forecast the whole catalog (`docs/ARCHITECTURE.md`). A test checks that the browser and the Worker return identical results.
