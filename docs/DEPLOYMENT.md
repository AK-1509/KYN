# Deployment, maintenance and rollback

KYN deploys as one Cloudflare Worker (API plus static assets) with one D1 database per environment. Everything here fits within Cloudflare's **free** Workers and D1 plans. Nothing in this guide turns on a billable service. If a free-tier quota runs out, the Worker returns `503 unavailable` instead of upgrading, and the in-browser demo keeps working.

## Environments

| Environment | Worker name | D1 database | `KYN_ENV` |
| --- | --- | --- | --- |
| Local | `kyn` (wrangler dev) | local SQLite (`.wrangler/`) | `development` (dev auth is optional) |
| Staging | `kyn-staging` | `kyn-db-staging` | `staging` |
| Production | `kyn` | `kyn-db` | `production` |

## Prerequisites (one time)

1. A Cloudflare account on the free plan.
2. An API token with **Account → Workers Scripts: Edit**, **Account → D1: Edit** and **Account → Account Settings: Read**. Use it as `CLOUDFLARE_API_TOKEN` (plus `CLOUDFLARE_ACCOUNT_ID` if the token can see more than one account).
3. Create the databases and copy each returned `database_id` into `apps/api/wrangler.jsonc` (`env.staging` and `env.production`):

```bash
pnpm --filter @kyn/api exec wrangler d1 create kyn-db-staging
```

```bash
pnpm --filter @kyn/api exec wrangler d1 create kyn-db
```

4. Set secrets for each environment:

```bash
openssl rand -base64 32 | pnpm --filter @kyn/api exec wrangler secret put TOKEN_ENCRYPTION_KEY --env staging
```

```bash
openssl rand -base64 32 | pnpm --filter @kyn/api exec wrangler secret put TOKEN_ENCRYPTION_KEY --env production
```

YouTube OAuth is optional. Without it, the Connect YouTube option says "not configured" and CSV import provides the same analysis. To enable it, create a Google OAuth client (web application, redirect `https://<host>/api/integrations/youtube/callback`), then `wrangler secret put` each of `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REDIRECT_URI` for the environment.

**Never** set `DEV_AUTH` outside local development. The Worker ignores it unless `KYN_ENV=development`, `createApp` throws if dev auth reaches it in staging or production, and the smoke test checks that dev login returns 404.

## Deploy

```bash
pnpm deploy:staging
```

This runs `pnpm build` (sponsor seed → web build → Worker dry-run), then applies D1 migrations to `kyn-db-staging`, then runs `wrangler deploy --env staging`. Next, seed or refresh the catalog. It's idempotent: an upsert that never deletes anything.

```bash
pnpm --filter @kyn/api exec wrangler d1 execute kyn-db-staging --remote --env staging --file=../../packages/database/seed/sponsors.sql
```

Then run the smoke test:

```bash
SMOKE_BASE_URL=https://kyn-staging.<subdomain>.workers.dev pnpm smoke
```

The smoke test checks the SPA shell, the SPA deep-link fallback, the CSP and frame headers, API health, that the Worker isn't running in development mode, that the API isn't cached, that anonymous `/me` has no dev auth, that workspace routes require sign-in, that dev login returns 404, and that cross-origin POSTs are blocked. It creates no accounts.

When staging passes, repeat with `pnpm deploy:production`, the production seed (`kyn-db`, `--env production`) and the smoke test against the production URL.

### After the first production deploy

- In Workers Observability, check the **CPU time** for `/api/discovery/recommend` and `/api/hitlist/recalculate`. The free plan allows 10 ms of CPU per request. The engine needed about 5 ms for 144 sponsors in Node, but that hasn't been measured on Workers.
- The D1 query budget (50 per request on free) is enforced by `apps/api/tests/limits.test.ts`, and it should hold in production too. If you add a route, add it to that test.

## Rollback

| What | How |
| --- | --- |
| Worker code | `pnpm --filter @kyn/api exec wrangler deployments list --env production`, then `wrangler rollback <version-id> --env production`. This rolls back code and assets together. It does **not** roll back D1 |
| Database | D1 Time Travel (point-in-time restore, available on free for the last 7 days): `wrangler d1 time-travel info kyn-db --env production` to find a bookmark, then `wrangler d1 time-travel restore kyn-db --bookmark=<bookmark> --env production`. **This is destructive**: everything written after that point is lost. Ask the product owner first |
| A bad migration | Migrations only move forward. Write a new migration that reverses the change, test it on staging, then deploy. Don't edit a migration that has already been applied |
| The catalog | Revert the seed-data JSON in git, rebuild (`pnpm seed:sponsors`) and re-run the seed. Removed sponsors are *not* deleted automatically, because user hitlists may reference them. Mark them `unavailable` instead |

## Maintenance

| Task | Cadence | How |
| --- | --- | --- |
| Expired sessions, OAuth states and rate-limit rows | Automatic, daily at 04:17 UTC | Cron Trigger → `purgeExpired` (`apps/api/src/services/maintenance.ts`) |
| Re-verify sponsor programs | Monthly | `pnpm verify:catalog`, then update `packages/sponsor-catalog/seed-data/*.json`, rebuild and reseed. MANSCAPED and Scentbird need a manual browser check (bot protection blocks automated checks) |
| Benchmark registry | When new *licensed* aggregates are published | Edit `packages/intelligence/benchmarks/registry.json`, then run `pnpm test:py` and `pnpm test`. Never add a record without a source and licence note |
| Dependencies | Monthly | `pnpm up -r --latest` on a branch, then `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e` |
| Schema change | As needed | Edit the schema, run `pnpm db:generate`, renumber the generated file if it collides (see DATA_MODEL.md), apply to staging, then production |
| Free-tier usage | Weekly glance | Cloudflare dashboard → Workers & Pages → Usage, and D1 → Metrics |

## Local development notes

- `pnpm db:migrate:local` applies migrations and the seed to the local D1.
- Changes under `apps/api/src` reload automatically. If static assets start returning 404 after you rebuild `apps/web/dist` while `wrangler dev` is running, stop it, make sure port 8787 is free (`fuser -k 8787/tcp`), and start it again.
- `pnpm test:e2e` starts its own server when none is running. Its global setup clears the *local* rate-limit table, so repeated sign-ups during tests don't hit 429.
