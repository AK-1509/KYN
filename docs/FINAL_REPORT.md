# KYN: final implementation report

Date: 2026-12-09 · Branch `claude/optimistic-cray-fwdmo3`

## 1. Summary

KYN is built end to end: all six modules, the forecasting engine, a source-linked sponsor catalog, an isolated demo workspace, security controls, documentation, and automated tests at four levels. Every result below comes from a run in this repository.

Staging and production are **not yet deployed**. Deploying needs a Cloudflare API token, which only the account owner can provide (§10). Everything else is ready: the configuration, migrations, seed, deploy scripts and smoke test.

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

The 30 acceptance tests are mapped to evidence in `docs/IMPLEMENTATION_STATUS.md`. Tests 1–29 pass. Test 30 (production smoke) is blocked on deployment.

## 8. Limitations

- Sales forecasts for most real catalog sponsors are **scenarios**, because no vertical-specific creator conversion benchmarks exist. The UI labels them that way, and they improve as creators import results.
- Earnings show as *Unavailable* where sponsors don't publish terms (87 of 144 sponsors don't).
- MANSCAPED and Scentbird are `prospective`, because bot protection blocked verification. They need a manual check.
- YouTube OAuth needs the operator's own Google OAuth client. Without it, CSV import covers the same analysis.
- The YouTube connection is tied to the account's first creator profile. That's fine for the single-profile MVP.
- CPU time per request has not been measured on Workers yet. In Node, forecasting the full catalog costs about 5 ms against the 10 ms free limit.
- The main JS chunk is 467 kB (144 kB gzipped). Routes and charts are already split.

## 9. Costs

**$0.** Everything runs on free tiers: Cloudflare Workers, Static Assets, D1 and Cron Triggers. No paid APIs, LLM inference, datasets, email services or hosting are used. If a free quota runs out, the Worker returns 503 rather than enabling anything billable.

## 10. Deployment status and blockers

| Item | Status |
| --- | --- |
| Worker configuration (`apps/api/wrangler.jsonc`, staging and production environments, cron) | Ready; the dry-run build passes (247 KiB gzipped) |
| Migrations and seed | Ready; applied locally and exercised by the e2e suite |
| Smoke test (`scripts/smoke-test.mjs`) | Ready |
| Staging and production | **Not deployed.** Blocked on a Cloudflare API token (Workers Scripts: Edit, D1: Edit, Account Settings: Read) |

Once the token is available, the steps are in `docs/DEPLOYMENT.md`: create the two D1 databases, put their IDs in `wrangler.jsonc`, set `TOKEN_ENCRYPTION_KEY`, run `pnpm deploy:staging`, seed, smoke test, then repeat for production.
