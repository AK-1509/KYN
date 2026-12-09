# Model card: no supervised conversion model is shipped

Status: **deliberately not trained** (2026-12-09). No file was exported to `models/`.

## Why

Spec §9.7 allows supervised training only for a funnel stage that licensed data actually
supports. Every candidate fails at least one of three tests:

| Candidate | (1) Licence permits commercial training? | (2) Population/stage matches a KYN stage? | (3) Features transferable to KYN inputs? | Result |
|---|---|---|---|---|
| REES46 multi-category & cosmetics (on-site view→purchase) | **Unclear** – "free use, mention the source"; commercial use not addressed (needs written confirmation) | Partly – on-site product view → purchase in one store, unknown traffic source | Partly – category, price, brand exist; user/session histories do not exist for KYN's creator audiences | Fails (1) |
| CASCADE (Taobao ad click → pay → refund) | Yes – Apache-2.0 | Partly – paid display-ad clicks on Taobao, not creator links | **No** – 22 hashed fields with no published meaning; refund-heavy users deliberately upsampled ("does not represent real-world business metrics") | Fails (3) and calibration validity |
| Criteo Sponsored Search, Retailrocket, Olist, KuaiLive, Coveo, Instacart, Tianchi sets | **No** (non-commercial / research-only / unverified) | – | – | Fails (1) |
| Agentio / Unbounce / AppTweak / ChartMogul / impact.com | n/a – published aggregates, no rows | – | – | No training data |
| Creator-level exposure→click→purchase data | **Not found anywhere** | – | – | – |

A model trained on REES46 with `category × price` features would, in any case, only reproduce the
category- and price-band empirical rates already computed by
`research/preprocessing/rees46_funnel_stats.py` – the empirical-rate table *is* the
well-calibrated estimator for that population, and it is transparent. Fitting logistic regression
or gradient boosting on it would add complexity without adding evidence about creator traffic.

## What is used instead

The benchmark-driven statistical funnel engine with Beta-Binomial personalization described in
`research/MODELING_RECOMMENDATION.md`, using priors from
`packages/intelligence/benchmarks/registry.json`.

## Conditions that would justify training later

1. Written confirmation from REES46 that commercial model training is permitted, **or**
2. KYN's own consented merchant-observed data (creator link clicks, network transactions with
   approval status from Awin/impact/Skimlinks reporting APIs) reaching enough volume — as a rule
   of thumb several hundred creator-campaigns with ≥ 1 conversion — to evaluate a hierarchical or
   gradient-boosted model against the Beta-Binomial baseline on a time-based hold-out
   (log loss, Brier, calibration error).

Any such model must be documented with its stage, population and the explicit statement that
offline metrics on proxy data are **not** evidence of creator-sponsorship forecasting accuracy.
