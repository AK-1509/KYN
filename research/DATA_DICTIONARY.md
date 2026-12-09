# Data dictionary

Covers (1) the raw datasets actually inspected, (2) derived outputs, (3) `registry.json`.

## 1. REES46 behaviour logs (selected)

Files: `research/datasets/raw/rees46_multicategory/<YYYY-Mon>.csv.gz` (2019-Oct … 2020-Apr) and
`research/datasets/raw/rees46_cosmetics/<YYYY-Mon>.csv.gz` (2019-Oct … 2020-Feb).
Comma-separated, header row, one row per event. Definitions from the Kaggle dataset page plus
our inspection.

| Column | Type | Meaning | Observed notes |
|---|---|---|---|
| `event_time` | string `YYYY-MM-DD HH:MM:SS UTC` | event timestamp (UTC) | parsed with `CAST(replace(event_time,' UTC','') AS TIMESTAMP)` |
| `event_type` | enum | `view` (product page view), `cart` (add to cart), `remove_from_cart`, `purchase` | multi-category Oct-2019 file contains no `remove_from_cart` |
| `product_id` | int64 | product id | |
| `category_id` | int64 | category id | |
| `category_code` | string, nullable | store taxonomy, dot-separated (e.g. `electronics.audio.headphone`) | missing for ~15.9% of deduplicated multi-category events pooled over 2019-Oct..2020-Apr (≈32% in Oct/Nov 2019, ≈9-11% from Dec 2019 on) and ~98% of cosmetics events; source notes it is "usually missing for accessories"; codes are the store's own and occasionally noisy |
| `brand` | string, nullable | lower-cased brand name | ~14% missing (multi-category Oct-2019) |
| `price` | float | product price | **currency not stated by the publisher** |
| `user_id` | int64 | permanent user id | |
| `user_session` | string (UUID), nullable | temporary session id; changes after a long pause | a few hundred NULLs per month; the publisher states several purchases within one session form one order |

Data-quality facts found during processing (see `research/preprocessing/outputs/*.json`):
exact-duplicate rows exist (30,220 in multi-category Oct-2019) and are removed; cart events are
incompletely logged (multi-category: only a minority of purchased session-products have a cart
event); in the cosmetics log ~81% of purchased (session, product) pairs have no view in the same
session, so purchase often lands in a new session.

### KYN vertical mapping used for REES46 (`GROUPS` in `rees46_funnel_stats.py`)

| group | KYN `productVertical` | REES46 predicate | rationale |
|---|---|---|---|
| all_store | null | all rows | store-wide |
| audio | `audio` | `electronics.audio.*` excl. `music_tools*`, `microphone` | headphones/speakers/subwoofers |
| computing_accessories | `computing_accessories` | `computers.peripherals.mouse`, `…keyboard` | narrow, unambiguous |
| cameras_creator_gear | `cameras_creator_gear` | `electronics.camera.*`, `electronics.audio.microphone`, `computers.peripherals.camera` | cameras, mics, webcams |
| fitness_equipment | `fitness_equipment` | `sport.trainer` | exercise machines only (bicycles/skis excluded) |
| apparel | `apparel` | `apparel.*` | clothing & shoes |
| grooming | `grooming` | `appliances.personal.hair_cutter` | hair clippers |
| home_goods | `home_goods` | `furniture.*` | furniture |
| ctx_smartphone, ctx_category_code_missing | null | context only | not emitted to registry |

Not mapped (no defensible KYN slug): supplements, meal kits, software, games, education,
skincare (cosmetics shop lacks category codes), smart_home, mobile_accessories (only
`electronics.smartphone` exists, which is a phone, not an accessory).

## 2. CASCADE (inspected, not selected)

Files: `research/datasets/raw/cascade/data_YYYYMMDD.txt`, tab-separated, no header, 25 fields.

| Index | Field | Meaning |
|---|---|---|
| 0 | click_time | unix seconds of the ad click (row = one click) |
| 1 | pay_time | empty if no payment; else CSV-quoted list of unix-second strings, e.g. `"[""1746118432""]"` (may repeat) |
| 2 | refund_time | empty if no payment; `[]` if paid and not refunded; else list of unix seconds |
| 3–24 | 22 categorical features | hashed ids (8 user, 6 item, 8 context fields per the paper); **mapping of position → meaning is not published**; some cells are lists `['…']` |

## 3. Derived outputs (`research/preprocessing/outputs/`)

`rees46_<store>_funnel_stats.json`:

* `months.<YYYY-Mon>.base` – rows, users, sessions, time range, event-type counts, missing counts.
* `months.<…>.groups.<group>` – counts: `sp_viewed`, `sp_viewed_purchased`, `sp_carted`,
  `sp_carted_purchased`, `sp_purchased`, `sp_purchased_without_view` (unit: (user_session,
  product_id) pair); `sess_viewed`, `sess_viewed_purchased` (unit: session × group);
  `up7_viewed`, `up7_viewed_purchased`, `up7_carted`, `up7_carted_purchased` (unit: (user_id,
  product_id) pair with first view/cart ≥7 days before the file's last event; success = purchase of
  that product by that user within 7 days).
* `pooled.groups.<group>` – pooled ratios `{numerator, denominator, rate, wilson95}` for
  `view_to_purchase_session_product`, `view_to_purchase_session_group`,
  `cart_to_purchase_session_product`, `view_to_purchase_user_product_7d`,
  `cart_to_purchase_user_product_7d`; shares of purchases without cart/view events; per-month
  session-product rates.
* `pooled.price_bands` – same metrics by product price band (`lt25`, `25_100`, `100_300`, `ge300`,
  in the dataset's **unknown currency**).
* `pooled.daily_store_session_product_rate` – quantiles of daily pooled rates (temporal spread only).
* `purchase_price_stats_currency_unspecified` – item price quantiles of purchase events per group
  and session order value (sum of purchase prices per purchasing session).

`rees46_<store>_funnel_summary.csv` – one line per group with the main rates.

`cascade_descriptives.json` – per-file click/pay/refund counts and rates (3-day window and
unwindowed) for the shards inspected; carries a warning that they are not benchmarks.

## 4. `packages/intelligence/benchmarks/registry.json`

JSON array of `BenchmarkRecord` exactly as defined in
`packages/intelligence/benchmarks/REGISTRY_FORMAT.md`; built by
`research/preprocessing/build_registry.py`, which validates field order, enums, rate bounds,
`numerator/denominator == rate`, and that on-site / landing-page records are `broad_proxy`.

| Field | Meaning in this registry |
|---|---|
| id | stable slug `<source>-<year>-<what>` |
| source, sourceUrl | publisher and the exact page/file the figure was read from |
| datasetVersion | report edition, page/table, file hash, or file months used |
| license | licence text or "Proprietary … – facts cited" |
| commercialUseVerified | `null` for every current record (no source explicitly grants commercial reuse of the statistic) |
| funnelStage | KYN stage; REES46 rates use `view_to_purchase` / `cart_to_purchase` (on-site), never `exposure_to_click` |
| acquisitionChannel | `organic_creator_video` (Agentio), `landing_page_all_channels` (Unbounce), `ecommerce_onsite` (REES46), `affiliate_network_mixed` (impact.com), `unknown` (AppTweak, ChartMogul) |
| platform | `youtube`, `web`, `ios_app_store`, `google_play` |
| productVertical | slug from `SEED_FORMAT.md` only where the mapping above is defensible; else `null` |
| numerator, denominator | only for statistics computed from REES46 raw data; `null` for published averages |
| rate / valueMinor+currency | probability in [0,1]; AOV in minor units |
| distribution | only when the source reports quantiles (Unbounce SaaS p75) |
| conversionDefinition, aggregationMethod, limitations | verbatim-faithful definitions and caveats |
| evidenceClass | `comparable_benchmark` only for creator-traffic (Agentio); all others `broad_proxy` |
| derivation | script + JSON path for computed records |
