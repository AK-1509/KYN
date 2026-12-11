# Analytics engine

The engine lives in `packages/intelligence`. It is plain TypeScript with no dependencies and no I/O, and it is deterministic when given a seed. The API, the tests and the in-browser demo all run the same code.

**What it is.** A transparent, benchmark-driven funnel model with Beta-Binomial personalisation from the creator's own results.

**What it is not.** A trained predictive model. The reasons are in [the model card](../research/model-cards/NO_SUPERVISED_MODEL.md). No predictive accuracy on real creator sponsorships has been measured, because no such outcome data was available.

## 1. Content classification (`classification/`)

A curated hierarchical lexicon (niches, topics, verticals, formats, intent, offer and placement cues) combined with TF-IDF keywords computed over *the creator's own* corpus. Every assigned label carries its evidence: the matched terms and where they matched. Users can correct a label, and corrections are stored. Classification decides which sponsor verticals are relevant. **It never sets a conversion rate.** Semantic-embedding re-ranking is not implemented.

## 2. Conversion families

Each sponsor program's conversion event maps to exactly one family: **sales** (purchase), **subscriptions** (trial → paid), **leads** (lead → sale) or **installs** (install → qualified). Families are never ranked against each other or summed. A sale and a lead are different units.

## 3. The funnel (`forecasting/funnel.ts`)

```
hits                     comparable videos from the creator's history
× eligible exposure      share of the audience in the sponsor's markets
× exposure → click       CTR
× click → first event    CVR (purchase / lead / trial / install)
× second stage           (subscriptions: trial → paid; installs: install → qualified)
× approval rate          share of attributed conversions not reversed (refunds and cancellations)
= expected approved conversions
```

- **Hits** (`hits.ts`). The median views of *mature* comparable videos (old enough for the measurement window, no older than about a year, same format family, preferring videos on related topics). The interquartile range is reported as the range. With fewer than 5 comparable videos, KYN uses the creator-reported median and says there is no supported range. For a **new channel (Beta, `stage: "new"`)** that number is the creator's expectation, so the stage's evidence is *User assumption*, the forecast is at best a Scenario, and if the channel's first videos have a lower median than the expectation, that lower median is used. Once five comparable videos exist, the normal rule applies whatever the stage. Parsed publish dates are cached per video object, so a hitlist recalculation parses each date once, not once per sponsor.
- **Eligibility.** Only the share of the audience in markets where the product is sold. Demographic or retention filters are **not** multiplied in, because there's no defensible data for them.
- **Approval** applies exactly once. Refunds are not subtracted a second time (tested).

## 4. Rate resolution (`retrieval/`)

Each stage is resolved independently, taking the first source that exists:

| Tier | Source | Evidence label |
| --- | --- | --- |
| 0 | The user's explicit override for this forecast | User assumption |
| 1 | The creator's own mature results with this merchant | Creator observed (Beta-Binomial update of the best external prior) |
| 2 | The creator's own mature results with comparable products (same vertical) | Creator observed (same update) |
| 2b | The creator's own mature results for products in *other* categories with the same conversion family. Post-click stages only, and only when no merchant-observed evidence (or fictional program assumption) exists. Adds the limitation "Your own results come from other product categories…" | Creator observed (same update; the vertical benchmark, if any, is the prior) |
| 3–4 | Merchant-observed performance | Merchant observed |
| 5 | Vertical plus creator-channel benchmark | Comparable industry benchmark |
| 6 | Broader proxies (all-category, other channels) | Broad proxy |
| 7 | The creator's scenario assumption (e.g. scenario CTR), or a **fictional** program's own demo assumptions | User assumption |
| 8 | Nothing defensible | Unavailable → the forecast becomes *Needs more data* |

Fictional demo programs use their own fictional assumptions *ahead of* real benchmarks, so real and fictional data never blend (tested).

### Beta-Binomial personalisation (`statistics/`)

Given an external prior rate p₀, a prior strength m (default **200**, editable as an assumption) and the creator's own k successes out of n trials:

```
posterior mean = (m·p₀ + k) / (m + n)          data weight = n / (m + n)
```

Only *mature* campaign results count. With no external prior, it uses Laplace smoothing (m = 2). `leaveOneOutBacktest` compares prior-only and posterior errors on the creator's own campaigns and powers `GET /campaigns/validation/:creatorId`.

## 5. Status

| Status | Meaning |
| --- | --- |
| `forecast` | Every rate stage comes from observed or benchmark evidence |
| `scenario` | At least one rate is a user assumption (the default approval-rate assumption doesn't count) |
| `needs_more_data` | At least one rate is unavailable. The forecast lists what's missing and is not ranked |

Earnings have a separate status: `available`, `conditional` (rates or payout rest on assumptions) or `unavailable` (unknown terms). KYN never invents commission terms.

## 6. Economics (`forecasting/economics.ts`)

Everything is in integer minor units, and currencies are never mixed.

- **Payout** (`resolvePayout`): commission % × average order value, a flat per-conversion amount, CPL/CPA/CPI, or recurring commission over a declared finite horizon with declared retention.
- **Net** = guaranteed fee + approved × payout − campaign costs. That covers fixed fee, pure performance and hybrid deals.
- **Break-even**: the conversions, CTR and CVR needed to cover costs. Zero when the fee already covers them.
- **Negotiation calculators**: the fee needed to match an alternative offer, the sales needed for a target, and the commission % needed for a target.
- **Sensitivity**: a net-earnings grid over CTR × CVR multipliers (monotone, tested).
- **Monte Carlo**: 5,000 seeded iterations (mulberry32). Each stage with real counts is drawn from its Beta posterior; other stages stay fixed. The output is the median and the 10th and 90th percentiles. A probability of break-even appears **only** when at least one stage is genuinely uncertain. Same seed, same result.

## 7. Ranking (`ranking/`)

Ranking happens only *within* a conversion family. The sort keys are expected approved conversions (default), expected earnings, conservative earnings, EPM, evidence strength, accessibility and recently verified. *Needs more data* items are grouped separately and never ranked. After recalibration, `explainRankingChanges` lists, for each sponsor that moved materially, the stage rates that changed and their sources (for example "Click-through rate: 0.80% (benchmark) → 1.10% (your campaigns)"). When no rates changed, it says the position moved because other sponsors' forecasts were updated.

Mutually exclusive opportunities are never added into a total revenue forecast.

## 8. Validation metrics (`validation/`)

The engine includes MAE, log loss (binary and binomial), Brier score, calibration bins and ECE, interval coverage, Spearman correlation, pairwise accuracy and NDCG@k. They're unit-tested and used by the creator-level back-test. Ranking metrics are only meaningful where comparable outcomes exist, and they suffer from selection bias, because creators choose their own sponsors.

## 9. Benchmark registry

`packages/intelligence/benchmarks/registry.json` holds 20 records: 10 published aggregates and 10 REES46 broad proxies (on-site view → purchase, by category). Every record has a source, a licence note, an evidence class, and counts where they exist. `loadRegistry` rejects malformed or internally inconsistent records (tested). Where each record comes from is documented in `research/SELECTED_DATASETS.md` and `research/DATA_LIMITATIONS.md`.

**Practical consequence.** There are no licensed, vertical-specific benchmarks for creator traffic. So for most real-catalog sponsors, the sales stages are scenarios built on the creator's own assumptions or broad proxies, and the UI labels them that way. As creators import campaign results, those forecasts move toward *Creator observed*.

## 10. Repeat-sponsorship signals (`sponsorship/`)

**Why.** Sponsor fees and conversions are private, so KYN cannot learn a niche's CPM from them. One thing is public: which brands disclose a sponsorship on a channel, and whether they come back. This module treats a brand's return as a revealed-preference signal. The working hypothesis is that a brand that books the same channel again judged the first deal worth repeating. It infers four audience assumptions from that signal. **It never sets a conversion rate, and it never produces a money figure from renewals.**

**Detection (`detect.ts`).** A brand counts as a video's sponsor only when a line that names it (by catalog name, alias or website domain) also carries a disclosure cue ("sponsored by", "#ad", "in partnership with") or an offer cue ("use code", "20% off", "free trial"), or when an explicit sponsor phrase names it ("thanks to X for sponsoring"). A plain mention in a review or comparison is not a sponsorship. A cue-only header line ("TODAY'S SPONSOR:") passes its cue to the next line. Brands outside the catalog are kept under a slug id (`ext:<name>`), because counting a repeat doesn't need a catalog record. Platform and shortener hosts (YouTube, Patreon, amzn.to…) are never sponsors. A brand line that sits in at least half of a channel's uploads (and at least 4), and in at least 90% of the uploads across its span, is a standing link block, not a series of bookings. It is reported separately as a standing partnership.

**Units (`signals.ts`).**

| Unit | Definition | Default (editable) |
| --- | --- | --- |
| Placement | One video in which a brand is a disclosed sponsor | — |
| Booking | A run of placements of one brand on one channel with no gap longer than `packageGapDays`, so a multi-video package counts once | 45 days |
| Renewal | A booking followed by another booking of the same brand on the same channel within `renewalWindowDays` | 180 days |
| Eligible | A booking that renewed, or whose renewal window has fully elapsed by `asOf`. Bookings still inside their window are **censored** and never counted as lapses | — |

**Frequency metrics.** For each channel: sponsor density (the share of dated videos with a disclosed sponsor), distinct brands, repeat brands (booked more than once), the repeat-brand share, and for each brand its placements, bookings, renewals and median gap.

**Retention index (brand-adjusted).** Some brands renew almost everywhere (always-on budgets), so a raw renewal rate rewards a channel for its brand mix. For each eligible booking, the expected renewal probability is that brand's renewal rate on the *other* channels in the set (leave-one-channel-out), shrunk towards the other channels' overall rate with prior strength 5 bookings. Then:

```
index = (renewals + a) / (expected renewals + a)        a = 2 (pulls small samples towards 1)
```

An index of 1 means the same brands renew here as often as they do elsewhere. With no other channel in the set, the index is `unavailable` (`no_cross_channel_baseline`) and only the raw rate is shown. A niche's index pools the renewals and expected renewals of its channels.

**Audience assumptions.** Each assumption compares segments of eligible bookings. Each segment's rate is shrunk towards the group rate (prior strength 4) and gets an 80% Beta interval. P(segment's rate > the rest's) is computed from two Beta(1 + k, 1 + n − k) posteriors with a normal approximation. It reads `above` at ≥ 0.8, `below` at ≤ 0.2, and otherwise `similar`. It reads `insufficient` when the segment or the rest has fewer than 3 eligible bookings.

| Assumption | Segments | Reading |
| --- | --- | --- |
| Product-category interests | The brand's catalog vertical (`uncatalogued` otherwise) | Categories whose sponsors return more often |
| Price sensitivity | Offer mechanic of the booking (`discount_or_code`, `free_trial`, `no_offer`), plus the listed price below or above the median within each currency, where the catalog has a sourced price | `price_sensitive` if discount-led or cheaper offers renew more (or full-price ones less); `price_tolerant` for the reverse; `no_clear_signal` if the signals conflict or are flat; `insufficient_data` if no segment can be compared. It also reports the median discount depth of renewed and lapsed bookings |
| Time of year | The quarter in which the booking's last placement aired; the months in which renewing brands came back | Air dates, **not** conversion dates |
| Video type | The format and the topic of the booking's last placement (from the classifier) | Formats and topics after which sponsors returned |

**CPM.** Not inferred. `cpm.status` is `unavailable` unless the user has recorded campaigns with a guaranteed fee and delivered views. Then it shows the median of fee ÷ views × 1,000 per currency, labelled with those campaigns. Mapping renewal rates to money would need a price anchor that renewals don't carry, which would break the no-fabricated-numbers rule.

**Data source.** `GET /audience/:creatorId/sponsorships` runs the engine over the creator profiles the signed-in user manages (up to five), using their imported titles and descriptions. A brand-adjusted index therefore needs at least two of the user's own channels. A cross-creator niche corpus is **not** built. Scraping YouTube pages conflicts with YouTube's Terms of Service. The YouTube API data KYN holds may not be pooled across creators (see `apps/api/src/integrations/youtube.ts`). SponsorBlock's database is CC BY-NC-SA and has no brand names (`research/DATASET_DISCOVERY.md`). The engine accepts any set of channels, so a lawfully sourced niche corpus can be passed to it unchanged.

**Limitations.** A renewal is not a measured conversion. Brands renew for reasons that have nothing to do with results: pre-booked packages longer than the gap threshold, always-on budgets (partly handled by the baseline), and affiliate-only deals that cost nothing to keep. Only disclosed sponsorships are visible, so verbal-only reads are missed. A YouTube sync imports the latest 50 videos, so many bookings are still censored. The thresholds are methodology parameters, not empirical findings. They are exposed in the response as `parameters`, and two of them are editable as query parameters.

## 11. Importing a creator's own files (`ingest/`)

Creators with an existing channel bring what they already have instead of filling in forms. The web app decodes files in the browser (`apps/web/src/lib/ingest/decode.ts`: CSV/TSV, Excel `.xlsx` with every visible sheet, Word `.docx` paragraphs and tables, YouTube Studio's export `.zip`, plain text, pasted cells or prose; PDFs and legacy `.xls/.doc` get a message asking for an export or a paste). The decoded tables and text go to `interpretData()`, which is pure and deterministic.

- **What each table is** comes from its headers only (`mapColumns`, exact names first, then names with a unit suffix such as `fee_usd`): videos, viewers by country, age and gender, deals (one row per sponsorship), performance (dated counts per brand, no views: an affiliate network report) or transactions (an order id or a status column: one conversion per row; statuses map to approved, reversed or pending).
- **Text** (recaps, contracts, notes) is split at each brand mention (catalog names, sponsor phrases, `Brand:` / `Sponsor:` labels). A number counts only when a metric word sits right next to it ("41,200 views", "link clicks: 415", "Fee $2,500", "CTR 2%"). Deals read from text are marked for review.
- **Merging.** Text deals merge into a sheet row for the same brand within 10 days. Dated results attach to the latest deal for the same brand that began on or before them, within 90 days; sheet values win and results only fill blanks. Results with no deal become one record per brand and run of activity (a gap of over 45 days starts a new record). Sponsors disclosed in imported video descriptions (repeated link blocks excluded, as in §10) are listed without results, unselected. Views come from the matching video in the channel export when a deal names its video.
- **Derived values** are recorded on the deal: clicks = CTR × views, conversions = conversion rate × clicks, sales = promo-code uses.
- **Contradictions are dropped, not repaired:** views below clicks, approvals or refunds above sales. More conversions than clicks set the attribution to "other". Pending conversions, or a publish date under 30 days ago, make the result in progress (it never updates forecasts).
- **Family** follows which counts exist: installs → installs, trials → subscriptions, leads without sales → leads, otherwise sales. **Attribution**: code uses only → promo code; codes and clicks → link and code; a network report or clicks → affiliate link; text → reported by the brand.
- **Currency**: codes and symbols are read (US$, C$, A$, £, €, ₹, ¥…); a bare "$" is read as USD and the deal notes say so. Money stays in integer minor units per currency.

The creator confirms the list (one checkbox per deal) and `POST /campaigns/history` stores each as a completed campaign with one observation and no original forecast (it happened before KYN). Brands are matched to visible sponsors by id or name; unknown brands become private sponsors with a program whose conversion event matches the family. `GET /campaigns/summary?creatorId=` returns `yourNumbers`: the creator's pooled click-through, conversion and approval rates **per conversion family** (never across families) from mature results, and their own fee per 1,000 views per currency (median and range of paid deals with recorded views). That is the CPM §10 refuses to invent: it is measured, from the creator's own deals.
