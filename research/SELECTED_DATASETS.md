# Selected datasets and benchmark sources

Selection date: 2026-12-09. Licenses are covered in `LICENSE_AUDIT.md`, all screened candidates in
`DATASET_COMPARISON.csv`, and caveats in `DATA_LIMITATIONS.md`.

**Bottom line:** none of the selected sources is creator-level conversion data, because none exists openly.
The selection is:

- one large, legitimately reusable behaviour log, used as a `broad_proxy` for on-site purchase propensity by
  product category;
- one vendor report with real YouTube-integration traffic, used as a `comparable_benchmark`;
- a handful of published reports for the stages that the logs cannot cover.

Every number enters the product as a **prior**, not as a trained model.

## 1. Primary dataset: REES46 multi-category store behaviour log

| Field | Value |
|---|---|
| Source | REES46 Marketing Platform / Open CDP, via Kaggle `mkechinov/ecommerce-behavior-data-from-multi-category-store` (files fetched from the publisher host `data.rees46.com`) |
| Content | Event log (view, cart, purchase) of a large multi-category online store. Columns: event_time, event_type, product_id, category_id, category_code, brand, price, user_id, user_session |
| Period used | 2019-10 … 2020-04 (7 monthly files, about 17 GB gzip) |
| License verdict | "Data files © Original Authors", plus the publisher's grant "You can use this dataset for free. Just mention the source". Commercial use is not addressed. **Use for derived aggregate statistics, with attribution. `commercialUseVerified: null`. No model training or redistribution without written confirmation.** |
| Why selected | The largest openly obtainable funnel log that has product categories, so it can be mapped to several KYN verticals (audio, computing accessories, camera/creator gear, fitness equipment, apparel, grooming, home goods). It contains real counts, so numerator and denominator are computed rather than assumed. |
| How it is used | `research/preprocessing/rees46_funnel_stats.py` computes pooled, deduplicated view→purchase (same session), cart→purchase (7-day, user-product), monthly rates, price bands and Wilson intervals. `build_registry.py` registers groups with at least 20,000 viewed session-products as `broad_proxy` records. |
| Funnel stages supported | `view_to_purchase`, `cart_to_purchase` (on-site only). It does **not** support exposure_to_click, click_to_purchase for creator traffic, or approval_rate. |

## 2. Supplementary sources

| Source | Evidence class | Stage(s) | Use |
|---|---|---|---|
| REES46 cosmetics shop (same publisher and license) | broad_proxy | view_to_purchase (user-level 7 days) | A second store, for between-store variance. Not mapped to a vertical, because about 98% of `category_code` values are missing. |
| Agentio 2026 YouTube Creator Marketing Playbook (PDF, p.21) | comparable_benchmark | click_to_purchase for YouTube integrations, by creator tier (micro / mid / macro) | The only source of conversion figures from creator traffic. Tier averages, with no sample sizes. Used as a weak prior centre. |
| Unbounce Conversion Benchmark Report 2024 | broad_proxy | click_to_lead (all industries, SaaS, online courses) | Landing-page goal completion, for lead-gen and trial-style offers. |
| AppTweak 2025 | broad_proxy | click_to_install (US App Store, Google Play) | For mobile-game and app sponsors. |
| ChartMogul Conversion Report 2026 | broad_proxy | trial_to_paid | For SaaS sponsors offering free trials or freemium plans. |
| impact.com 2025 affiliate benchmark | broad_proxy | average_order_value (USD, North America retail) | AOV prior for retail sponsors. All partner types are pooled. |

## 3. Inspected but not selected

- **CASCADE (Alibaba, Apache-2.0).** The license is fine, but the authors upsampled refund-heavy users, so its
  rates are not real business metrics. It was downloaded (3 day-shards) and used only to test the pipeline
  (`outputs/cascade_descriptives.json`).
- **Rejected on license:**
  - non-commercial: Criteo SSCL, Retailrocket, Olist, Coveo, Instacart, KuaiLive;
  - unverifiable: Tianchi, DIGINETICA, Zenodo 14198398.
- **Not accessible from this environment:** Mendeley native-ads data (CC BY 4.0) and Dynamic Yield benchmarks.

## 4. Prediction tasks the selection supports

| KYN stage | Supported? | Source of prior |
|---|---|---|
| content hit → qualified exposure | No | Product assumption (creator analytics needed) |
| exposure → outbound click | **No open benchmark** | Explicit user-visible assumption, wide prior |
| click → purchase (creator traffic) | Weakly | Agentio tier averages (comparable_benchmark), shaped across verticals by the REES46 category ratios (broad_proxy, relative use only) |
| click → lead / trial / install | Weakly | Unbounce, AppTweak (broad_proxy) |
| trial → paid | Weakly | ChartMogul (broad_proxy) |
| purchase → approved | **No** | Explicit assumption until network data (for example Awin transaction status) is connected |
| AOV / earnings | Weakly | impact.com AOV (USD) × the sponsor's commission from the sponsor catalog |

## 5. Variables that are missing from every selected source

- Creator identity, subscriber count, video views and impressions.
- Traffic source or UTM on the click.
- Promo-code redemptions.
- Attribution window (except where we define it).
- Refunds and reversals.
- Geography and currency (REES46).
- Customer type (new or returning).
- Device (REES46 has no device field).
- Price in a known currency.

These are the fields KYN must collect from its own users (affiliate APIs, link tracking) to move from priors to
`merchant_observed` evidence.

## 6. Key computed results (REES46, deduplicated, pooled)

| Store | Metric | Rate | Counts |
|---|---|---|---|
| Multi-category, 2019-10 … 2020-04 (410,325,314 events) | view→purchase, same session-product | 0.0230 | 5,981,025 / 260,149,076 |
| Multi-category | view→purchase, user-product, 7 days | 0.0219 | 3,747,349 / 171,006,481 |
| Multi-category | logged cart→purchase, user-product, 7 days | 0.4428 | 3,474,300 / 7,846,721 |
| Cosmetics, 2019-10 … 2020-02 | view→purchase, user-product, 7 days | 0.0585 | 325,348 / 5,562,575 |

- **Per-vertical session-product view→purchase rates** (multi-category store):
  - grooming 0.0262
  - audio 0.0214
  - cameras_creator_gear 0.0170
  - home_goods 0.0145
  - apparel 0.0137
  - computing_accessories 0.0102
  - fitness_equipment 0.0097

  Use these as **relative** category shape only. Their absolute level is on-site browsing, not creator traffic.
- **Price bands are reported in the outputs JSON only**, because the currency is unspecified. Session-product
  view→purchase rates by price band:

  | Store | <25 | 25–100 | 100–300 | ≥300 |
  |---|---|---|---|---|
  | Multi-category | 0.0166 | 0.0185 | 0.0283 | 0.0231 |
  | Cosmetics | 0.0307 | 0.0122 | 0.0056 | 0.0014 |

  The two stores move in opposite directions. Price is therefore **not** a transferable rule from this data. The
  multi-category pattern is probably confounded by smartphones (rate 0.0376), which are high-intent and expensive.
- **Pipeline status:** all runs finished. Both REES46 stores were fully aggregated, and SHA-256 checksums for all
  12 monthly files are stored in `scripts/acquire-datasets/checksums.json`.

## 7. Registry records produced

Generated by `python3 -I research/preprocessing/build_registry.py` into
`packages/intelligence/benchmarks/registry.json` and validated by `research/tests/test_registry.py`.

<!-- REGISTRY_TABLE_START -->
| id | stage | channel | vertical | rate / value | n (denominator) | evidence class | commercialUseVerified |
|---|---|---|---|---|---|---|---|
| `agentio-2026-youtube-integration-cvr-micro-creators` | click_to_purchase | organic_creator_video | — | 0.0270 | — | comparable_benchmark | None |
| `agentio-2026-youtube-integration-cvr-mid-creators` | click_to_purchase | organic_creator_video | — | 0.0240 | — | comparable_benchmark | None |
| `agentio-2026-youtube-integration-cvr-macro-creators` | click_to_purchase | organic_creator_video | — | 0.0180 | — | comparable_benchmark | None |
| `unbounce-cbr-2024-all-industries-median` | click_to_lead | landing_page_all_channels | — | 0.0660 | — | broad_proxy | None |
| `unbounce-cbr-2024-saas-median` | click_to_lead | landing_page_all_channels | productivity_saas | 0.0380 | — | broad_proxy | None |
| `unbounce-cbr-2024-online-courses-median` | click_to_lead | landing_page_all_channels | online_courses | 0.1830 | — | broad_proxy | None |
| `apptweak-2025-us-app-store-page-view-to-install` | click_to_install | unknown | — | 0.0856 | — | broad_proxy | None |
| `apptweak-2025-us-google-play-page-view-to-install` | click_to_install | unknown | — | 0.1615 | — | broad_proxy | None |
| `chartmogul-2026-free-to-paid-median` | trial_to_paid | unknown | — | 0.0800 | — | broad_proxy | None |
| `impact-2025-affiliate-aov-na-retail` | average_order_value | affiliate_network_mixed | — | 123.00 USD | — | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-all-store` | view_to_purchase | ecommerce_onsite | — | 0.0230 | 260149076 | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-audio` | view_to_purchase | ecommerce_onsite | audio | 0.0214 | 10151541 | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-computing-accessories` | view_to_purchase | ecommerce_onsite | computing_accessories | 0.0102 | 709482 | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-cameras-creator-gear` | view_to_purchase | ecommerce_onsite | cameras_creator_gear | 0.0170 | 2701776 | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-fitness-equipment` | view_to_purchase | ecommerce_onsite | fitness_equipment | 0.0097 | 2572681 | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-apparel` | view_to_purchase | ecommerce_onsite | apparel | 0.0137 | 29435295 | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-grooming` | view_to_purchase | ecommerce_onsite | grooming | 0.0262 | 721837 | broad_proxy | None |
| `rees46-multicategory-view-to-purchase-home-goods` | view_to_purchase | ecommerce_onsite | home_goods | 0.0145 | 12227557 | broad_proxy | None |
| `rees46-multicategory-cart-to-purchase-7d-all-store` | cart_to_purchase | ecommerce_onsite | — | 0.4428 | 7846721 | broad_proxy | None |
| `rees46-cosmetics-view-to-purchase-7d-all-store` | view_to_purchase | ecommerce_onsite | — | 0.0585 | 5562575 | broad_proxy | None |
<!-- REGISTRY_TABLE_END -->
