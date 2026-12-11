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
