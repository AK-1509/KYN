# Modeling recommendation (spec §9.7)

Date: 2026-12-09.

## Decision

Applying the §9.7 hierarchy:

1. *Creator-level conversion data with a commercial licence?* **None exists** in any public source
   searched (see `DATASET_DISCOVERY.md`). →
2. *Use the benchmark-driven statistical funnel engine with Beta-Binomial personalization.* **Adopted.**
3. *Supervised training only for a stage the licensed data actually supports.* **No stage
   qualifies** (see `model-cards/NO_SUPERVISED_MODEL.md`): REES46's licence does not clearly
   permit commercial training; CASCADE (Apache-2.0) has undocumented hashed features and
   deliberately distorted sampling; all other row-level sets are non-commercial or unverified.

## Recommended engine

### Funnel structure (per creator × sponsor offer × video)

```
views V                      (from the creator's channel analytics / forecast of content hits)
qualified exposures E = V · q          q = share of views that reach the sponsor segment
clicks C ~ Binomial(E, p_click)        exposure_to_click
conversions K ~ Binomial(C, p_conv)    click_to_purchase | click_to_lead | click_to_trial | click_to_install
approved A ~ Binomial(K, p_approve)    approval_rate
earnings = A · payout                  payout = commission% · AOV  or flat CPA/CPL/CPI (from sponsor catalog)
(+ optional trial_to_paid / install_to_qualified stage when the payout event is downstream)
```

Each rate `p` gets a Beta prior and is updated with Binomial evidence; forecasts are produced by
Monte Carlo over the posteriors (and over V), reported as P10/P50/P90 earnings plus the
probability of at least one approved conversion.

### Priors from `packages/intelligence/benchmarks/registry.json`

For a benchmark rate *m*, use `Beta(κ·m, κ·(1−m))` where the pseudo-count κ encodes how much the
benchmark is trusted **for creator traffic**, not its raw sample size:

| evidenceClass | suggested κ | rationale |
|---|---|---|
| merchant_observed (creator's own or KYN-observed data) | actual n (clicks or conversions) | the real thing |
| comparable_benchmark (e.g. Agentio YouTube-integration CVR) | 20–50 | right channel, but vendor-reported averages without dispersion |
| broad_proxy (REES46 on-site, Unbounce, AppTweak, ChartMogul) | 2–10 | different channel/population; mean is a weak hint only |

Never set κ = REES46's denominators (millions): that would turn a proxy into false certainty.
When a published p75 exists (Unbounce SaaS: median 3.8%, p75 11.6%), κ can instead be chosen so
the prior's p50/p75 match the reported quantiles (method-of-quantiles fit).

Stage-specific guidance from the verified registry:

* **exposure_to_click** – no defensible absolute benchmark exists (Agentio publishes only relative
  CTR growth: ~+10% per repeat integration, ×1.8 by the 8th). The engine must treat this rate as an
  explicit **assumption with a deliberately wide prior** (product-owned, labelled "no benchmark" in
  the UI) and learn it from the creator's own link-tracking data as soon as possible. A
  repeat-partnership multiplier (Agentio relative CTR curve) can be applied as a documented
  heuristic.
* **click_to_purchase** – centre on Agentio creator-tier CVR (Micro 2.7%, Mid 2.4%, Macro 1.8%;
  conversions include sign-ups) with κ≈20–50; use REES46 category `view_to_purchase` rates only to
  form **relative** vertical multipliers (e.g. vertical rate ÷ store-wide rate), with a weak κ.
* **click_to_lead / click_to_trial** – Unbounce medians (all 6.6%, SaaS 3.8% with p75 11.6%,
  online courses 18.3%) as weak priors; these are landing-page goal rates from all channels.
* **trial_to_paid** – ChartMogul median 8% (pooled trial models, 6-month window); the offer's
  trial model (card required or not) changes this ~5×, so treat as very weak unless the sponsor
  discloses its model.
* **click_to_install** – AppTweak US page-view→install (App Store 8.56%, Google Play 16.15%) as
  weak priors.
* **approval_rate** – no verified open benchmark (CASCADE refunds are upsampled by design). Use a
  weak product-owned prior and learn from network transaction status (Awin publisher API
  `transactions` with validation status; impact/Skimlinks reports) per creator.
* **average_order_value** – sponsor catalog prices first; impact.com 2025 affiliate AOV ($123,
  North American retail, all partner types) only as a fallback.

### Personalization (Beta-Binomial)

* Per creator *c* and stage *s*: posterior `Beta(α₀ + k_cs, β₀ + n_cs − k_cs)` after observing
  *k* successes in *n* trials from the creator's own tracked links/codes.
* **Partial pooling** across creators in the same niche × vertical once KYN has merchant-observed
  data: fit a population Beta (empirical Bayes; beta-binomial MLE or method of moments) to
  per-creator counts and use it in place of the registry prior for that cell. Shrinkage is then
  data-driven rather than κ-by-hand.
* **Time decay / attribution**: Agentio reports ~30% of clicks and ~40% of views arrive >30 days
  after go-live and recommends a 90-day window; forecasts and observed counts must state their
  window, and partial-window observations should be treated as censored (do not count
  not-yet-converted clicks as failures until the window closes).

### Evaluation once real data exists

Time-based hold-out of creator campaigns; score the Beta-Binomial posterior predictive with
log loss (or CRPS for earnings), Brier score for "≥1 conversion", and interval coverage
(do 80% intervals contain ~80% of outcomes?). Only after this baseline exists should a
hierarchical regression or gradient-boosting model be tried, and only if it beats the baseline on
held-out calibration.

## Domain shift (explicit)

| Source | Population | Shift vs. KYN (YouTube creators 10k–500k subs) |
|---|---|---|
| Agentio | Paid YouTube integrations bought through one vendor | Closest match; but managed campaigns, brand mix unknown, conversion mixes purchase/sign-up, no dispersion, vendor-reported |
| REES46 | On-site sessions of two anonymous stores (2019–2020) | Visitors already on-site (higher intent than a creator click? unknown); traffic source unknown; one store per dataset; old; geography/currency unpublished |
| Unbounce | Landing pages built on Unbounce, all traffic sources | Goal completions (click or form), not purchases; survivorship (zero-conversion pages excluded) |
| AppTweak | All App Store / Play traffic | Store browse/search dominates; not link-driven |
| ChartMogul | 200 mostly B2B software products, survey | B2B skew; self-reported; trial models pooled |
| impact.com | North-American retail affiliate traffic | Coupon/cashback publishers dominate affiliate traffic |
| CASCADE | Taobao display-ad clicks, re-sampled | Different market, ad format, sampling distorted – excluded |

None of these numbers is evidence of KYN's forecasting accuracy for creator sponsorships.
