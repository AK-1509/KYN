# KYN: final implementation report

Date: 2026-12-09 · Branch `claude/optimistic-cray-fwdmo3`

## 1. Summary

KYN is built end to end: all six modules, the forecasting engine, a source-linked sponsor catalog, an isolated demo workspace, security controls, documentation, and automated tests at four levels. Every result below comes from a run in this repository.

**Staging is deployed** at https://kyn-staging.double-agent.workers.dev through the GitHub Actions Deploy workflow. The smoke test and the e2e suite pass against it. **Production is not deployed yet**: the forecast routes use more CPU than the Workers free plan allows per request (§10), and that has to be resolved first.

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

The 30 acceptance tests are mapped to evidence in `docs/IMPLEMENTATION_STATUS.md`. Tests 1–29 pass, locally and against staging. Test 30 (production smoke) waits on the production deploy; the same smoke test passes on staging.

## 8. Limitations

- Sales forecasts for most real catalog sponsors are **scenarios**, because no vertical-specific creator conversion benchmarks exist. The UI labels them that way, and they improve as creators import results.
- Earnings show as *Unavailable* where sponsors don't publish terms (87 of 144 sponsors don't).
- MANSCAPED and Scentbird are `prospective`, because bot protection blocked verification. They need a manual check.
- YouTube OAuth needs the operator's own Google OAuth client. Without it, CSV import covers the same analysis.
- The YouTube connection is tied to the account's first creator profile. That's fine for the single-profile MVP.
- Forecast routes exceed the free plan's 10 ms CPU per request on Workers: about 33–52 ms at p50 (§10).
- The main JS chunk is 467 kB (144 kB gzipped). Routes and charts are already split.

## 9. Costs

**$0.** Everything runs on free tiers: Cloudflare Workers, Static Assets, D1 and Cron Triggers. No paid APIs, LLM inference, datasets, email services or hosting are used. If a free quota runs out, the Worker returns 503 rather than enabling anything billable.

## 10. Deployment status and blockers

| Item | Status |
| --- | --- |
| Deploy pipeline | `.github/workflows/deploy.yml`, dispatched by hand per environment: tests, build, migrations, deploy, seed, smoke test. Runs from GitHub because this session's network proxy rewrites the `Authorization` header that Wrangler's asset upload needs |
| Staging | **Deployed** (run 48346081328, commit 015c991). D1 `kyn-db-staging` migrated (0000–0002) and seeded with 2,828 rows. Smoke test 11/11. e2e 13/13 with `E2E_BASE_URL` set to staging |
| Production | **Not deployed.** D1 `kyn-db` exists but is not migrated. Held because of CPU time, below |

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

Sign-up and sign-in were fixed by moving password stretching into the browser (PBKDF2-SHA-256 at 600,000 iterations; see `docs/SECURITY.md`). The forecast routes still need work before production is safe on the free plan.
