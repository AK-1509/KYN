# API contract

Base path: `/api`. Requests and responses are JSON unless stated otherwise. Request schemas are Zod definitions in `packages/shared/src/domain.ts` and in each route file under `apps/api/src/routes/`; the route files are authoritative.

## Conventions

- **Auth.** A `kyn_session` cookie (HttpOnly, SameSite=Lax, Secure outside local http). Workspace routes return `401` without it.
- **CSRF.** For `POST`, `PUT`, `PATCH` and `DELETE`, `Origin` must match the app origin. Signed-in requests must also send `X-CSRF-Token` (the value comes from `GET /me`). Failures return `403`.
- **Ownership.** Every workspace route is scoped to the signed-in user. Another user's record returns `404`, never `403`, so IDs don't reveal that a record exists.
- **Errors.** `{ "error": { "code": string, "message": string, "details"?: unknown } }`. Generic codes: `validation_error` (400, with `details[].path` and `details[].message`), `unauthenticated` (401), `csrf` and `forbidden` (403), `not_found` (404), `conflict` (409, unique constraint), `immutable` (409, when something tries to change a forecast snapshot), `rate_limited` (429) and `internal_error` (500). Route-specific codes include `invalid_credentials`, `email_taken`, `confirm_required`, `already_sent`, `not_draft`, `opted_out`, `invalid_observation`, `extraction_failed` (422), `demo` (an action unavailable in the demo), and the YouTube codes `not_connected`, `reconnect`, `youtube_error`, `integration_unavailable`, `invalid_channel_link` (400), `channel_not_found` (404), `youtube_unavailable` (502) and `youtube_quota` (503).
- **Money** is integer minor units plus `currency`. **Rates** are probabilities in [0, 1].
- **Caching.** API responses send `Cache-Control: no-store`.

## Public

| Method and path | Purpose |
| --- | --- |
| `GET /health` | `{ ok, mode }` |
| `GET /me` | Signed in: `{ user: { id, email, name, isDemo }, csrfToken, creators, mode, youtubeEnabled, terms: { accepted, current }, dataSharing }`. `terms.accepted` is the Terms version the account accepted (null for accounts from before the Terms); `dataSharing` is `true`/`false` once answered for the current consent version, otherwise `null`. Both are `null` in the demo. Signed out: `{ user: null, mode, devAuth }`; `devAuth` is always `false` outside development |
| `POST /auth/signup` | `{ email, name, authKey, acceptTerms: true }`. Create an account; without `acceptTerms: true` it's a `validation_error`. The accepted Terms version and time are stored. `authKey` is the browser-derived PBKDF2 key (`deriveAuthKey` in `@kyn/shared`), never the password; anything else is a `validation_error`. Rate limit: 10 per hour per IP |
| `POST /auth/login` | `{ email, authKey }`. Sign in. Rate limit: 10 per 15 minutes per IP |
| `POST /auth/logout` | End the session |
| `POST /auth/dev-login` | **Development mode only.** Returns 404 in staging and production |

## Creators, content and audience

| Method and path | Purpose |
| --- | --- |
| `GET /creators` · `POST /creators` · `PATCH /creators/:id` | Creator profiles. POST takes optional `videos` (up to 500), `videoSource` (`manual`, `csv_import`, `youtube_link` or `youtube`; `youtube` rows are deleted on disconnect) and `geographySource` (`manual` or `youtube`), and attaches an unassigned YouTube connection to the new profile. `stage` is `established` (default) or `new` (Beta: `medianViews` is the creator's own expectation, labelled as a user assumption in forecasts). PATCH changes only the fields sent (omitted fields are never reset to defaults) and merges `campaignAssumptions` |
| `POST /content` | Bulk-insert video records (CSV-parsed or manual) |
| `GET /content/:creatorId` · `DELETE /content/:id` | List or remove records |
| `POST /content/classify` | Classify arbitrary titles and descriptions; explainable output |
| `POST /content/:creatorId/reclassify` | Re-run classification over the creator's corpus |
| `POST /content/correct` | Store a user correction to a classification |
| `GET /audience/:creatorId` | Audience distributions and the classified content mix |
| `GET /audience/:creatorId/sponsorships` | Repeat-sponsorship signals from the creator's own video descriptions: detected placements with evidence, bookings, renewals, a brand-adjusted retention index (needs another channel the user manages), the four audience assumptions, and a CPM only from the user's own recorded fees. Optional `packageGapDays` (1–120) and `renewalWindowDays` (30–730). See ANALYTICS_ENGINE.md §10 |
| `POST /audience/import` | Import audience distributions (`kind: "audience"`) or up to 1,000 videos (`kind: "videos"`, optional `replace`). A video import is atomic: the import record, the replacement, the videos, their classifications and the profile's median are written together or not at all |
| `GET /audience/csv-aliases` | Column aliases the CSV importer accepts |

## Sponsors and discovery

| Method and path | Purpose |
| --- | --- |
| `GET /sponsors` | Catalog search with filters (industry, vertical, status, compensation model, market, `q`, …) |
| `GET /sponsors/recent` | Recently verified sponsors |
| `GET /sponsors/brands` | Id, name, website and vertical of every sponsor the user can see (catalog plus their private ones), for matching imported files in the browser |
| `GET /sponsors/:id` · `/sponsors/:id/programs` · `/sponsors/:id/contacts` | Detail, programs, and published contact pathways with their sources |
| `POST /discovery/search` | Search with a per-sponsor forecast for a creator |
| `POST /discovery/recommend` | Recommendations grouped by conversion family |
| `GET /discovery/context` | `?creatorId&catalogVersion&catalogCount`, all optional. The per-user inputs the web app needs to answer the three routes above in the browser: `{ catalog: { version, publicCount, matches }, own: { sponsors, programs, products, contacts }, creator: { creatorCtx, outcomes, campaignAssumptions, primaryNiche, secondaryNiches, contentVerticals, savedSponsorIds } | null }`. Only the caller's own rows. The benchmark registry is not included: it ships in the static catalog, and `matches` covers it, because the catalog version hashes the sponsors and the benchmarks together. See ARCHITECTURE.md |
| `POST /sponsors/extract` | Extract sponsor details from a public URL (https only; SSRF-guarded; 30 per hour per IP) |
| `POST /sponsors/submit` · `DELETE /sponsors/:id` | Add a private sponsor (visible only to you), or delete one you added |

## Forecasts and hitlist

| Method and path | Purpose |
| --- | --- |
| `GET /forecasts/context` | Defaults and benchmark context for the valuation UI |
| `POST /forecasts/estimate` | Forecast one creator × sponsor × program with optional overrides. Not saved |
| `POST /forecasts/compare` | Forecast several sponsors side by side |
| `POST /forecasts/save` | Save an immutable snapshot |
| `GET /forecasts` · `GET /forecasts/:id` | Saved snapshots |
| `GET /benchmarks` | The benchmark registry, with sources and evidence classes |
| `GET /hitlist` · `POST /hitlist` · `DELETE /hitlist/:id` | The hitlist, ranked within each conversion family |
| `POST /hitlist/recalculate` | Re-forecast every entry (batched) and explain ranking changes. Body: `{ creatorId, sort }` |
| `GET /hitlist/export` | CSV export, with spreadsheet formula injection neutralised |

## Outreach

| Method and path | Purpose |
| --- | --- |
| `GET /outreach/opportunities` · `POST /outreach/opportunities` · `PATCH /outreach/opportunities/:id` | Pipeline: stage, contact, terms, `agreedCurrency` |
| `GET /outreach/:id` | Opportunity detail: thread, tasks, notes, contacts, forecast |
| `POST /outreach/:id/generate-draft` | Render a template draft. It is never sent |
| `POST /outreach/:id/messages` · `PATCH /outreach/:id/messages/:messageId` | Save or edit drafts; log inbound replies |
| `POST /outreach/:id/confirm-sent` | **The only way** a message becomes `sent`. Schedules follow-ups |
| `POST /outreach/:id/follow-up` | Generate a follow-up draft |
| `GET /outreach/tasks` · `PATCH /outreach/tasks/:id` | Follow-up tasks (`?creatorId=`) |
| `POST /outreach/:id/notes` · `POST /outreach/:id/forecast` · `POST /outreach/:id/close` | Notes, attach a forecast, close with a reason (or an opt-out) |

## Campaigns

| Method and path | Purpose |
| --- | --- |
| `GET /campaigns` · `GET /campaigns/summary` · `GET /campaigns/:id` | Campaigns with their original forecast. With `creatorId`, the summary adds `yourNumbers`: pooled rates per conversion family from mature results, and fee per 1,000 views per currency |
| `POST /campaigns` | Convert a secured opportunity. Snapshots the original forecast using the agreed terms |
| `PATCH /campaigns/:id` | Update the campaign |
| `POST /campaigns/:id/observations` | Record results. Final results recalibrate forecasts and refresh the hitlist |
| `POST /campaigns/import` | Import results from CSV. `rowsAre: "daily" \| "running_total"` |
| `POST /campaigns/history` | Past sponsorships read from the creator's files and confirmed by them (`historyImportSchema`, ≤ 200 deals per call). Each becomes a completed campaign with one `file_import` observation and no original forecast. Brands match visible sponsors by id or name, otherwise a private sponsor is created (limit 200). Rows already imported (same sponsor and day), dated in the future or self-contradictory are skipped with a reason. One write batch, then one hitlist recalculation if any result is mature. Returns `created`, `skipped`, `sponsorsCreated`, `mature` |
| `GET /campaigns/validation/:creatorId` | Leave-one-out back-test of the creator's own mature campaigns |

## Account and integrations

| Method and path | Purpose |
| --- | --- |
| `GET /overview` | Dashboard summary and next actions |
| `GET /account/export` | Full JSON export of everything the user owns, including the accepted Terms version and the data-sharing answer |
| `PUT /account/terms` | Body `{ version }`, which must be the current Terms version. Records acceptance (accounts from before the Terms, or after a material change). `400` in the demo |
| `PUT /account/data-sharing` | Body `{ share: boolean }`. Opt in to or out of the pooled research dataset for the current consent version. Returns `{ dataSharing, version, at }`. `400` in the demo |
| `DELETE /account` | Body `{ confirm: "DELETE", authKey }`, where `authKey` is the derived key sent at sign-in. Wrong password: `403 invalid_credentials`. Rate-limited to 10 per 15 minutes. Revokes YouTube access, then deletes the user (cascading) |
| `POST /integrations/youtube/lookup` | Body `{ url }` (a channel, handle or video link) or `{ mine: true }` (the connected channel). Returns `{ preview: ChannelPreview }`: the channel (id, title, handle, url, avatar, subscribers or null, country setting), its recent uploads as video inputs, audience `geography` (only for `mine`, from YouTube Analytics over the last 90 days, else null) and `notes` on what the source couldn't provide. Stores nothing. Uses the Data API when `YOUTUBE_API_KEY` is set, otherwise the channel's public page and RSS feed (15 uploads, no subscribers, Shorts left out). Rate-limited to 30 an hour |
| `GET /integrations/youtube/connect` · `GET /integrations/youtube/callback` | OAuth (read-only YouTube scopes). Only when configured. The callback returns to `/onboarding` while the account has no profile, otherwise to Settings |
| `POST /integrations/youtube/sync` · `DELETE /integrations/youtube` | Import videos; disconnect (revoke, then delete the imported videos) |
