# Data limitations

Read this before using any number in `packages/intelligence/benchmarks/registry.json`, or the outputs in
`research/preprocessing/outputs/`. The data audited here is enough for **weak, honest priors**. It is not enough
to forecast the KYN funnel for a specific creator. See `MODELING_RECOMMENDATION.md` for how the engine should
weight each evidence class.

## 1. The central gap: no open creator-level conversion data

- No source found (see `DATASET_DISCOVERY.md`, 37 queries) publishes **per-creator or per-video** counts of
  exposures, outbound clicks, conversions or approvals for YouTube sponsorships. Such data exists only inside
  networks, sponsor platforms, merchants and creators' own affiliate dashboards. It is proprietary.
- The only creator-traffic conversion figures are **vendor-reported tier averages** (Agentio 2026 Playbook). They
  come with no sample size per tier, no period, no attribution window, no geography and no brand mix. They are
  registered as `comparable_benchmark` with a null numerator and denominator.
- **exposure_to_click has no registry record.** Agentio publishes CTR only as relative statements, and no open
  dataset links YouTube views to link clicks. The engine must treat CTR as an explicit, user-visible assumption
  with a wide prior until a creator's own data arrives.
- **approval_rate has no registry record.** The only candidate with order-level refund labels (CASCADE) is
  deliberately resampled: refund-heavy users were upsampled, and its authors state it does not represent
  real-world business metrics. Network-specific reversal rates (for example Awin transaction status) are
  available only through account-scoped APIs.
- **lead_to_sale and install_to_qualified have no records.** No open source with a usable license was found.

## 2. Domain shift in every `broad_proxy` record

| Source | What it measures | Why it differs from creator traffic |
|---|---|---|
| REES46 multi-category & cosmetics (`ecommerce_onsite`) | Product-page view → purchase, and logged cart → purchase, inside one store's sessions | The visitor is already on the store with unknown intent, and the traffic source is not recorded. A creator click arrives with pre-sold intent but a cold store context. The rates are **not** exposure-to-purchase and **not** click-to-purchase. |
| Unbounce CBR 2024 (`landing_page_all_channels`) | Landing-page goal completion (median of pages) | All traffic sources. "Conversion" includes click-throughs and free sign-ups. Pages with zero conversions are excluded (upward bias). Customers of one vendor only. |
| AppTweak 2025 (`unknown` channel, `click_to_install`) | Store product-page views → installs, US | All store traffic. The numerator includes installs without a page view, which inflates the ratio. |
| ChartMogul 2026 (`trial_to_paid`) | Free → paid median (survey, n=200) | Mostly B2B SaaS. Trial models with very different conversion rates are pooled. |
| impact.com 2025 (`average_order_value`) | Retail affiliate AOV, North America | All partner types are pooled (coupon and cashback dominate). Currency is inferred from the "$" sign. |

## 3. REES46-specific caveats (computed, not assumed)

The numbers below come from `research/preprocessing/outputs/rees46_*_funnel_stats.json`. They are counted on
**deduplicated** rows, because exact duplicate log lines exist in the raw files.

- **Logging completeness.** Many purchases have no cart event, or no view event, for that product in the same
  session:
  - cosmetics: 51% have no cart event and 81% have no view event (session-product level);
  - multi-category: 10.5% have no cart event and 1.5% have no view event, so its same-session view→purchase
    rate is usable as registered.

  Session-level ratios are therefore undercounts in the cosmetics shop. For that shop we register the user-level
  7-day definition instead.
- **Category coverage.** Cosmetics has `category_code` missing on about 98% of events, so it is not mapped to any
  KYN vertical. In the multi-category store, 15.9% of 410,325,314 deduplicated events lack `category_code`. The share is about
  32% in October and November 2019 and 9-11% from December 2019 on, so category coverage changes over time. The
  share is computed by `build_registry.py` and quoted in each record's `limitations`. Events without a code are counted in `all_store` but in no vertical group.
- **Vertical mapping is approximate.** The groups are built from the store's own taxonomy. For example,
  `sport.trainer` is mapped to `fitness_equipment` and `appliances.personal.hair_cutter` to `grooming`. The
  mapping is documented in `DATA_DICTIONARY.md`. Verticals that have no clean category are left unmapped,
  including supplements, software, games, courses and VPN. We never force them onto a near-miss category.
- **Currency and geography are not published.** Prices are recorded, but the currency is unstated. AOV and price
  bands are therefore kept out of the registry (`purchase_price_stats_currency_unspecified` only). The country is
  not stated either, so `geography` is null.
- **Seasonality is visible but modest.** Monthly all-store view→purchase rates range from 0.0202 (November 2019)
  to 0.0268 (March 2020). Daily pooled rates have p10 0.0203 and p90 0.0278 over 213 days.
- **Period.** October 2019 to April 2020 (multi-category) and October 2019 to February 2020 (cosmetics). These
  periods include Black Friday, the holiday season and the first COVID-19 lockdown months. Monthly rates are
  stored, so seasonality is visible.
- **Session boundaries.** Monthly files split any session that crosses a month boundary. The 7-day user-level
  metrics drop first events from the last 7 days of each file (a censoring guard). Purchases more than 7 days
  later are not counted.
- **Precision is not accuracy.** The Wilson intervals are very tight (millions of trials). They describe sampling
  error for *this store*, not uncertainty about a creator's audience. Do not use the denominator as the prior
  weight. Use the evidence-class pseudo-counts in `MODELING_RECOMMENDATION.md`.
- **License.** The grant is "You can use this dataset for free. Just mention the source of it". It does not
  address commercial use, so `commercialUseVerified` is null. Only aggregate statistics are derived, with
  attribution, and no model is trained on the rows. Get written confirmation from REES46 before any commercial
  training or redistribution.

## 4. Published-report caveats

- None of the reports has a license. Their facts are cited with attribution, so `commercialUseVerified` is null
  for all of them, and they need legal review before marketing use.
- Report figures were transcribed by hand from fetched pages or PDFs on 2026-12-09:
  - Agentio p.21 table, from the PDF stored with its checksum in `scripts/acquire-datasets/checksums.json`.
  - Unbounce pages: reached only through a fetch tool, because curl got a 403 from Cloudflare. They must be
    re-verified manually (see `scripts/acquire-datasets/README.md`).
  - AppTweak: the article contains an internal typo, flagged in the record.
- Report numbers are means or medians, with no counts. No numerator or denominator is invented. A `distribution`
  is filled only where the source reports quantiles (Unbounce SaaS median and p75).

## 5. Things that look like data but were rejected

- **License:**
  - non-commercial: Criteo SSCL, Retailrocket, Olist, Coveo, Instacart, KuaiLive;
  - unverifiable: Tianchi, DIGINETICA, Zenodo 14198398 (re-uploaded Taobao data).
- **Validity:** CASCADE. The license is fine, but the sampling is distorted. Its descriptive outputs are kept only
  as a pipeline check (`cascade_descriptives.json` carries a `not_a_benchmark` warning).
- **Access:** Mendeley native-ads data (Cloudflare challenge), Dynamic Yield benchmarks (403), Kaggle direct
  downloads (404 or authentication; REES46 was fetched from the publisher host instead).

## 6. Consequences for the product

- Every forecast must show its evidence class and widen its interval when it rests on `broad_proxy` priors.
- The largest value lever is collecting the user's **own** click, conversion and approval data. Examples: affiliate
  network APIs such as Awin and impact.com, and UTM-tagged links. This data should replace the priors as soon as a
  creator has any history (Beta-Binomial update).
- No supervised model is shipped (`research/model-cards/NO_SUPERVISED_MODEL.md`).
