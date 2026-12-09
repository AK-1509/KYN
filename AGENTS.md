# Working on KYN (for coding agents and contributors)

Read `README.md`, then `docs/ARCHITECTURE.md`. Status and evidence live in `docs/IMPLEMENTATION_STATUS.md`. Keep it current when you change behaviour.

## Commands

| Task | Command |
| --- | --- |
| Install | `pnpm install` |
| Unit and integration tests | `pnpm test` |
| E2E (starts a local Worker if none is running) | `pnpm test:e2e` |
| Research tests | `pnpm test:py` |
| Types and lint | `pnpm typecheck && pnpm lint` |
| Local app | `pnpm db:migrate:local` then `pnpm --filter @kyn/api exec wrangler dev --local --port 8787 --var KYN_ENV:development --var DEV_AUTH:1` |
| Rebuild the sponsor seed | `pnpm seed:sponsors` |
| New migration | `pnpm db:generate`, then renumber it if it collides with `0001_immutable_forecasts.sql` (see `docs/DATA_MODEL.md`) |

Run `pnpm test`, `pnpm typecheck` and `pnpm lint` before every commit. Run `pnpm test:e2e` for anything that touches the UI or routes.

## Rules that are not negotiable

These are product commitments, and tests enforce most of them.

1. **No fabricated numbers.** Never invent conversion rates, benchmarks, commission terms or accuracy claims. A missing rate makes the forecast *Needs more data*. Every rate carries an evidence label and a source.
2. **No training claims.** No supervised model is shipped (see `research/model-cards/NO_SUPERVISED_MODEL.md`). Don't describe the engine as trained or validated on creator sponsorships.
3. **Demo isolation.** Demo records live only in the browser's sql.js database, carry `is_fictional`, and are labelled fictional. Never hardcode demo ordering into the engine. Never let demo data reach a real workspace.
4. **No automatic email.** Drafts open in the user's mail client. A message becomes `sent` only through `confirm-sent`.
5. **Contacts.** Only published partnership pathways, each with a source. Never guess personal emails.
6. **Free infrastructure only.** No paid APIs, inference, hosting or email. Respect the D1 free-plan limits: at most 50 queries per request (use `runBatch`) and at most 100 bound parameters per statement (use `inIds`, never `inArray`). Add any new route to `apps/api/tests/limits.test.ts`. Read raw SQL with `db.values()`, never `db.all()` or `db.get()`: raw rows are objects on D1 but arrays on sqlite-proxy (tests and demo). Write raw SQL with parameters through `runRawBatch`.
7. **Security.** Never expose dev auth outside `KYN_ENV=development`. Keep the CSP in `apps/api/src/middleware/security.ts` and `apps/web/public/_headers` identical (a test checks this). Scope every query to the signed-in user, and return 404 for anything owned by someone else.
8. **Families.** Never rank or sum across conversion families (sales, subscriptions, leads, installs). Never add mutually exclusive opportunities into one revenue figure.
9. **Data in git.** Don't commit raw datasets (`research/datasets/` is ignored), private creator data or credentials.

## Code conventions

- Money is integer minor units plus a currency. Rates are probabilities in [0, 1].
- Request validation uses Zod: shared schemas go in `packages/shared/src/domain.ts`, route-local ones in the route file.
- The engine (`packages/intelligence`) stays pure, with no I/O and no `Date.now()` without an injectable `now`, and stays deterministic when given a seed.
- Front end: TanStack Query for server state, tokens from `styles/index.css` (no ad-hoc hex values for semantic colours), motion rules from `docs/DESIGN_SYSTEM.md#motion`.
- Don't run Prettier across files. The repo isn't formatted with Prettier's defaults, and a whole-file reformat buries the real diff.
