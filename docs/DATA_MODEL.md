# Data model

The source of truth is `packages/database/src/schema.ts` (Drizzle). Migrations live in `packages/database/migrations/`:

| Migration | Contents |
| --- | --- |
| `0000_init.sql` | All tables and indexes |
| `0001_immutable_forecasts.sql` | Hand-written. Triggers that reject `UPDATE` on `forecast_snapshots`, so saved forecasts can't change. Not part of the drizzle-kit journal |
| `0002_offered_fee.sql` | `sponsor_programs.offered_fee_minor`, `outreach_opportunities.agreed_currency` |
| `0003_terms_consent_stage.sql` | Hand-written. `users.terms_version`, `terms_accepted_at`, `data_sharing` (null until asked), `data_sharing_version`, `data_sharing_at`; `creator_profiles.stage` (`established` or `new`) and `profile_source` (`manual`, `csv_import`, `youtube_link` or `youtube`) |

> When you run `pnpm db:generate`, drizzle-kit numbers the new file after the last journal entry, which can collide with `0001`. Rename the generated file to the next free number and update its `tag` in `migrations/meta/_journal.json`.

## Conventions

- **Money** is an integer number of minor units (cents) with a separate ISO currency column. Amounts in different currencies are never added together.
- **Rates** are probabilities in [0, 1], stored as `real`.
- **JSON columns** are `text`, holding validated JSON (`json<T>()` helper).
- **IDs** are prefixed random strings (`newId("op_")`, …).
- **Ownership.** Every private row carries `user_id`, directly or through its creator profile, with `ON DELETE CASCADE` from `users`. Deleting a user deletes everything they own (46 cascading foreign keys).

## Tables

### Identity
| Table | Purpose |
| --- | --- |
| `users` | Email, name, salted SHA-256 of the browser-derived PBKDF2 key, its salt, and the client work factor (see SECURITY.md) |
| `sessions` | SHA-256 hash of the session token, CSRF token, expiry. The raw token exists only in the cookie |
| `oauth_states` | Single-use OAuth `state` values for YouTube connect |
| `social_connections` | Encrypted (AES-GCM) YouTube access and refresh tokens, scopes and channel ID; owned by a user and optionally linked to a creator profile |
| `rate_limits` | Fixed-window counters per bucket and IP (signup, login, extract) |

### Creator and audience
| Table | Purpose |
| --- | --- |
| `creator_profiles` | Channel, niche, subscribers, typical views, markets, campaign assumptions (JSON), `profile_version` |
| `audience_snapshots` | Imported country, age, gender and device distributions with their source |
| `import_batches` | One row per CSV or manual import, with row counts and errors |
| `content_records` | Videos: title, description, views, clicks, publish date, format, source |
| `content_classifications` | Niche, topics, intent, format and evidence for each record, plus user corrections |

### Sponsor catalog
| Table | Purpose |
| --- | --- |
| `sponsors` | Brand, industry, verticals, markets. `owner_user_id` is null for the shared catalog and set for user-submitted sponsors (visible only to that owner). `is_fictional` marks demo brands |
| `sponsor_products` | Products and their verticals |
| `sponsor_programs` | Program status, compensation models, published payout terms, cookie window, `offered_fee_minor`, `program_version` |
| `sponsor_contacts` | Only *published* partnership pathways (forms, partnership emails, network pages), each with its source URL |
| `sponsor_sources` | Source URL, retrieval date and excerpt for each claim |

### Intelligence
| Table | Purpose |
| --- | --- |
| `marketing_benchmarks` | Registry records: stage, channel, vertical, rate, counts, evidence class, source and licence |
| `model_versions` | Engine and registry versions referenced by snapshots |
| `forecast_snapshots` | **Immutable.** The full forecast result together with its assumptions, benchmark IDs, model, profile, program and catalog versions. `kind` is `hitlist`, `saved` or `campaign_original`. Recalculating a hitlist writes a new snapshot only for forecasts that changed (result, profile version, program version or model version); an identical forecast keeps its existing snapshot rather than gaining a duplicate |
| `creator_hitlists` | A saved sponsor for a creator, with a pointer to its latest snapshot, rank and sort |

### Outreach and campaigns
| Table | Purpose |
| --- | --- |
| `outreach_opportunities` | Pipeline stage, contact, proposed and agreed terms (`agreed_currency`), opt-out, close reason |
| `outreach_messages` | Drafts and messages. A message becomes `sent` only through `POST /outreach/:id/confirm-sent` |
| `outreach_tasks` | Follow-ups: 5 business days after a confirmed send, then 7, then they stop. Logging a reply, moving the deal past outreach, or closing it marks open follow-ups as skipped |
| `outreach_notes` | Free-text notes |
| `campaigns` | A secured deal plus a link to the `campaign_original` forecast snapshot taken at conversion |
| `campaign_observations` | Imported results (hits, qualified exposures, outbound clicks, leads, sales, approved conversions, merchant revenue, commissions, refunds, fees and costs), each with `observed_at`, an attribution method and a maturity label |

## Demo isolation

Demo records exist only inside the browser's sql.js database. They are seeded under a fixed demo user ID, and every demo sponsor and program has `is_fictional = 1`. The server database never receives them. This is covered by e2e test 27 and the demo test "labels every demo sponsor and program fictional and keeps them private to the demo user".

## Seeding

`pnpm seed:sponsors` builds `packages/database/seed/sponsors.sql` from `packages/sponsor-catalog/seed-data/*.json` and `packages/intelligence/benchmarks/registry.json`. The seed uses `INSERT … ON CONFLICT DO UPDATE`, so re-running it is safe. Rows that later disappear from the catalog are deliberately **not** deleted, because user hitlists and snapshots may still reference them.
