# KYN

**Find sponsors your audience will actually buy from.**
**Know what your audience is worth.**

KYN is a creator sponsorship intelligence platform. For each sponsor, it estimates how many of a creator's viewers would actually click, buy, sign up or install. It then turns that estimate into expected earnings under the sponsor's real terms, and tracks the deal from first email to final campaign results.

Every number shows where it came from. Where the evidence is missing, KYN says *needs more data* instead of guessing.

## Modules

| Module | What it does |
| --- | --- |
| **Sponsor Discovery** | Search a source-linked catalog of 144 sponsor programs; filter it; see recommendations matched to your content |
| **Sponsor Hitlist** | Rank saved sponsors by projected sales or by expected earnings, only against sponsors with the same kind of conversion |
| **Audience Intelligence** | Import analytics (CSV or manual entry; YouTube OAuth is optional) and get explainable content classification |
| **Sponsor Valuation** | Funnel forecasts with evidence labels, editable assumptions, sensitivity analysis, a Monte Carlo range and offer comparison |
| **Outreach CRM** | Pipeline, personalized drafts, `mailto:`/Gmail compose links, an explicit "I sent this" confirmation and follow-up tasks. KYN never sends email |
| **Campaign Performance** | Turn secured deals into campaigns, import results, and recalibrate forecasts with a Beta-Binomial update |

There is also a **demo workspace** with a fictional creator. It runs entirely in the browser, never writes to the server, and labels every figure as fictional.

## Quick start

Requirements: Node ≥ 20 and pnpm 10. Python 3.11 or newer is needed only for the research scripts.

```bash
pnpm install
pnpm build            # builds the sponsor seed, the web app and the Worker bundle
pnpm db:migrate:local # local D1 schema and sponsor seed
pnpm --filter @kyn/api exec wrangler dev --local --port 8787 --var KYN_ENV:development --var DEV_AUTH:1
```

Open http://localhost:8787. Use `/demo` for the fictional workspace, or sign up to create a real one.

## Tests

```bash
pnpm test        # 75 unit and integration tests (engine, outreach, API, demo, free-plan limits, maintenance)
pnpm test:e2e    # Playwright e2e against the local Worker (starts it if needed)
pnpm test:py     # research registry tests
pnpm typecheck && pnpm lint
VISUAL=1 pnpm test:e2e e2e/visual.spec.ts   # screenshots at 390–1920 px, written to visual-qa/
```

## Repository map

```
apps/api            Hono Worker: REST API, D1 via Drizzle, static assets, security headers
apps/web            React 19 + Vite + Tailwind v4 single-page app
packages/intelligence  Forecasting engine: classification, retrieval, funnel, economics, ranking, validation
packages/outreach   Outreach templates, compose links, follow-up scheduling, content checks
packages/database   Drizzle schema, SQL migrations, generated sponsor seed
packages/shared     Domain types and Zod schemas shared by the API and web
packages/sponsor-catalog  Source-linked sponsor records and the catalog build
research/           Dataset discovery, licence audit, preprocessing, model card
scripts/            Dataset acquisition, seed build, catalog verification, smoke test
e2e/                Playwright tests
docs/               Product, architecture, engine, security, deployment and status
```

## Documentation

- [Product](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data model](docs/DATA_MODEL.md)
- [API contract](docs/API_CONTRACT.md)
- [Analytics engine](docs/ANALYTICS_ENGINE.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Security](docs/SECURITY.md)
- [Deployment and maintenance](docs/DEPLOYMENT.md)
- [Implementation status](docs/IMPLEMENTATION_STATUS.md)
- [Final report](docs/FINAL_REPORT.md)
- [Model card: why no supervised model ships](research/model-cards/NO_SUPERVISED_MODEL.md)

## What KYN does not claim

- No supervised conversion model is trained or shipped. Forecasts come from published benchmarks, transparent proxies, explicit assumptions and the creator's own outcomes. See the model card.
- No predictive accuracy has been measured on real creator sponsorships. The back-test tooling exists, but no such outcome data was available.
- Demo figures, sponsors and commercial terms are fictional and labelled that way everywhere.

## Licence

GPL-3.0-only. See [LICENSE](LICENSE).
