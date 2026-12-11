# Security and privacy

## Authentication

- **Passwords**: stretched in the browser, checked cheaply on the server (`packages/shared/src/authKey.ts`, `apps/api/src/services/crypto.ts`).
  - The browser runs PBKDF2-SHA-256 with 600,000 iterations (the OWASP 2023 recommendation) and sends only the 256-bit derived key. The raw password never reaches the server, its logs or its error reports.
  - The PBKDF2 salt is SHA-256 of `kyn-auth-v1:` plus the normalised email. It is unique per account and per service, and the browser can compute it without asking the server, so there is no salt endpoint that would reveal whether an email is registered.
  - The server stores SHA-256 of a random 16-byte salt plus the derived key, and compares in constant time. A leaked database still costs an attacker 600,000 PBKDF2 rounds per password guess.
  - The server cannot enforce password length any more, because it never sees the password, so the 10-character minimum is enforced in the sign-up form. The API rejects anything that is not a 43-character base64url key, so a client that sends a raw password gets a 400, not an account.
  - Why: server-side PBKDF2 at Workers' maximum of 100,000 iterations took 56 ms of CPU per sign-up on staging, against the free plan's 10 ms per request. Moving the work to the browser gives a stronger work factor and keeps the Worker inside the limit.
  - `password_iterations` records the client work factor (600000). Rows with any other value, including the demo account's placeholder, never verify, so a future change of work factor is detectable per row.
  - Like any scheme where the client sends a password equivalent, the derived key must be protected in transit; HTTPS and HSTS do that.
- **Sessions**: a random 32-byte token lives only in the `kyn_session` cookie. The database stores only its SHA-256 hash. The cookie is `HttpOnly`, `SameSite=Lax` and `Path=/`, lasts 30 days, and is `Secure` everywhere except plain-http local development. Logging out deletes the session row.
- **Development auth**: `POST /auth/dev-login` exists only when `KYN_ENV=development` **and** `DEV_AUTH=1`. In `production` and `staging`, `createApp` throws if dev auth is requested, and the route is never registered, so it returns 404. Tests: "refuses development auth in production and staging" and "does not expose the dev-login route in production". The smoke test checks it again after each deploy.

## CSRF

For requests that change state (anything other than `GET`, `HEAD` or `OPTIONS`), an `Origin` header that doesn't match the app's host is rejected. Signed-in requests must also send `X-CSRF-Token` equal to the session's token (compared in constant time), whether or not an `Origin` header is present. Together with the `SameSite=Lax` cookie, this blocks cross-site requests (tests: "enforces CSRF on state-changing requests" and e2e 26).

## Authorisation and isolation

- Every workspace query filters by the signed-in user's ID. A record that belongs to someone else returns **404**.
- The shared sponsor catalog has `owner_user_id = NULL`. Sponsors a user submits carry that user's ID and are invisible to everyone else.
- The demo workspace runs entirely in the browser (sql.js) and makes no server writes (e2e 27).
- Forecast snapshots are immutable: a database trigger rejects `UPDATE` (migration `0001`).

## Rate limiting

These are durable fixed-window counters in D1 (`rate_limits`), keyed by bucket and IP:

| Bucket | Limit |
| --- | --- |
| Sign-up | 10 per hour |
| Log-in | 10 per 15 minutes |
| URL extraction | 30 per hour |
| Account deletion (password re-check) | 10 per 15 minutes |

The e2e global setup clears local counters, and only when `E2E_BASE_URL` is unset (local runs). Remote limits are never reset.

## Links users enter

Every URL field a user can fill in (sponsor website, program and contact links, channel, thumbnail and campaign content URLs) accepts only `http:` and `https:` (`webUrl()` in `packages/shared/src/domain.ts`). Zod's plain `.url()` also accepts `javascript:` and `data:`, and these values are rendered as links. React 19 and the CSP would already block a `javascript:` link from running; the schema stops it being stored at all (test: "accepts only http(s) links, never javascript: or data:").

## Outbound requests (SSRF)

`POST /sponsors/extract` fetches **https** URLs only. It refuses private, loopback, link-local, carrier-grade NAT and multicast IPv4 ranges; integer and hex IP encodings; private and mapped IPv6 addresses; single-label hosts; and `localhost`, `.local`, `.internal` and `.home.arpa`. It follows redirects manually and re-validates every hop (at most 3), reads at most 512 KB, and uses a timeout. The result is shown to the user for review before anything is saved.

`POST /integrations/youtube/lookup` only requests fixed hosts (`www.googleapis.com`, `youtubeanalytics.googleapis.com`, `www.youtube.com`). `parseChannelInput` accepts YouTube links only, and turns them into a channel ID, handle, username or video ID that must match a strict pattern before it is placed in a URL. Each request has an 8-second timeout. Avatar URLs read from a channel page are kept only when they point at YouTube's image hosts, which are the only image hosts the CSP allows. Nothing is stored until the creator confirms the preview.

## Secrets at rest

YouTube OAuth tokens are encrypted with AES-GCM, using a key derived from `TOKEN_ENCRYPTION_KEY` (a Worker secret), and a random IV for each value. OAuth uses PKCE, a single-use `state`, and the minimum read-only YouTube scopes. Disconnecting, or deleting the account, revokes the token at Google first.

## Headers

The API sets these, and `apps/web/public/_headers` sets the same ones for static assets (tested: "ships the same CSP for static assets as the API"):

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: https://i.ytimg.com https://yt3.ggpht.com https://www.google.com; font-src 'self';
  connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self';
  form-action 'self' https://accounts.google.com; object-src 'none'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
Strict-Transport-Security: max-age=31536000; includeSubDomains
Cross-Origin-Opener-Policy: same-origin
```

`'wasm-unsafe-eval'` is needed for the in-browser demo database (sql.js WebAssembly). `style-src 'unsafe-inline'` is needed for inline style attributes from React and Motion. API responses also send `Cache-Control: no-store`.

## Data handling commitments

- **Email**: KYN never sends email. Drafts open in the user's own mail client (`mailto:` or Gmail compose). A message counts as sent only after the user explicitly confirms it (`POST /outreach/:id/confirm-sent`). Opening the mail client is not confirmation.
- **Contacts**: only *published* partnership pathways (program pages, partnership forms, published partnership emails), each with its source. KYN does not guess personal email addresses.
- **Opt-out**: an opted-out opportunity blocks drafts and follow-ups (`409 opted_out`).
- **Pooling is opt-in only**: a creator's outcomes personalise only that creator's forecasts. After creating a profile, each creator is asked once whether their analytics may go into a pooled research dataset (`users.data_sharing`, versioned; changeable in Settings → Data). Unanswered counts as no. Only data the creator supplied is eligible: typed-in numbers, CSV imports, audience shares they entered, campaign results. Anything read from YouTube (public page or feed, Data API, Analytics) is never pooled, and profile numbers filled in from YouTube are nulled. The export (`pnpm dataset:export`, `apps/api/src/services/dataset.ts`) replaces ids with salted hashes, cuts dates to the month and never selects names, emails, links, titles, descriptions, notes, messages or sponsor names. Exports go to `research/datasets/pooled/`, which is git-ignored (AGENTS.md rule 9).
- **Terms**: sign-up requires accepting the Terms of Service (`/terms`); the accepted version is stored, and accounts that haven't accepted the current version are asked to before using the app.
- **Export and deletion**: `GET /account/export` returns everything the user owns. `DELETE /account` (with `{ confirm: "DELETE", authKey }`) re-checks the password, so a stolen session cookie alone can't delete the account (wrong password: `403 invalid_credentials`). It then revokes integrations and cascades the delete through every owned row.
- **CSV export**: values beginning with `=`, `+`, `-`, `@`, a tab or a carriage return are prefixed so spreadsheets don't execute them as formulas (tested).

## Reporting

Report security issues privately to the repository owner. Don't open a public issue.
