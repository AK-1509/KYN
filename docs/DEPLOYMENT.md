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

Onboarding starts from a pasted channel link. Recommended: give it a free YouTube Data API key, so lookups use the official API and report subscribers, video lengths (to tell Shorts apart) and 50 recent uploads. Create a Google Cloud project, enable **YouTube Data API v3**, create an API key restricted to that API, then `wrangler secret put YOUTUBE_API_KEY` for each environment. No billing account is needed; a lookup costs about 3 of the 10,000 free daily quota units. Without the key, lookups fall back to the channel's public page and RSS feed: 15 recent uploads, no subscriber count, Shorts left out, and dependent on YouTube serving those pages to Cloudflare.

YouTube OAuth is optional too. With it, onboarding also offers **Connect with Google**, which fills in audience countries from YouTube Analytics. Without it, the option is hidden and the link and CSV paths provide the same analysis. To enable it, create a Google OAuth client (web application, redirect `https://<host>/api/integrations/youtube/callback`), then `wrangler secret put` each of `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REDIRECT_URI` for the environment.

**Never** set `DEV_AUTH` outside local development. The Worker ignores it unless `KYN_ENV=development`, `createApp` throws if dev auth reaches it in staging or production, and the smoke test checks that dev login returns 404.

## Deploy from GitHub Actions (how staging is deployed)

`.github/workflows/deploy.yml` is a manually dispatched workflow with one input, `environment` (`staging` or `production`). It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (the token above) and `CLOUDFLARE_ACCOUNT_ID`. In order, it:

1. checks out the commit (the repository uses SHA-256 object IDs, which `actions/checkout` cannot fetch, so the workflow runs `git init --object-format=sha256` and fetches the ref itself);
2. installs and runs `pnpm test`;
3. builds, applies D1 migrations and deploys the Worker with its assets;
4. seeds the sponsor catalog (an idempotent upsert);
5. runs the smoke test against the URL the deploy printed.

Dispatch it from the Actions tab (Deploy → Run workflow), or with the GitHub API:

```bash
gh api -X POST repos/<owner>/<repo>/actions/workflows/deploy.yml/dispatches -f ref=main -f 'inputs[environment]=staging'
```

A workflow can only be dispatched once its file exists on the default branch; after that, `ref` can name any branch.

## Deploy from a workstation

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

- Check **CPU time** per request (Workers Analytics, `workersInvocationsAdaptive`, CPU quantiles by minute). The free plan allows 10 ms. See `docs/IMPLEMENTATION_STATUS.md` for the per-route table measured on staging and how it was collected.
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
| Re-verify sponsor programs | Monthly | `pnpm verify:catalog`, then update `packages/sponsor-catalog/seed-data/*.json`, run `pnpm seed:sponsors` (it regenerates both `sponsors.sql` and the browser catalog), commit both, and deploy with the workflow, which reseeds. Until the database and the shipped catalog match again, the browser falls back to the Worker for listings. MANSCAPED and Scentbird need a manual browser check (bot protection blocks automated checks) |
| Benchmark registry | When new *licensed* aggregates are published | Edit `packages/intelligence/benchmarks/registry.json`, then run `pnpm test:py` and `pnpm test`. Never add a record without a source and licence note |
| Dependencies | Monthly | `pnpm up -r --latest` on a branch, then `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e` |
| Schema change | As needed | Edit the schema, run `pnpm db:generate`, renumber the generated file if it collides (see DATA_MODEL.md), apply to staging, then production |
| Pooled research dataset | When needed | `DATASET_SALT=<secret, ≥16 chars, reuse it> pnpm dataset:export --env staging\|production`. Reads only opted-in accounts (current consent version) through `wrangler d1 execute --remote` and writes `research/datasets/pooled/kyn-dataset-<env>-<date>.json` (git-ignored; never commit it). Keep the salt out of the repository: with it, pseudonyms can be re-derived from ids |
| Free-tier usage | Weekly glance | Cloudflare dashboard → Workers & Pages → Usage, and D1 → Metrics |

## Local development notes

- `pnpm db:migrate:local` applies migrations and the seed to the local D1.
- Changes under `apps/api/src` reload automatically. If static assets start returning 404 after you rebuild `apps/web/dist` while `wrangler dev` is running, stop it, make sure port 8787 is free (`fuser -k 8787/tcp`), and start it again.
- `pnpm test:e2e` starts its own server when none is running. Its global setup clears the *local* rate-limit table, so repeated sign-ups during tests don't hit 429.
