# KYN dataset discovery (spec §5)

Date of search: 2026-12-09. Budget: $0. Researcher: KYN research agent.
Companion files: `DATASET_COMPARISON.csv` (one row per candidate, §5.6 fields), `LICENSE_AUDIT.md`,
`SELECTED_DATASETS.md`, `DATA_LIMITATIONS.md`, `MODELING_RECOMMENDATION.md`.

## 1. Goal

Find legitimately accessible, commercially usable data that can calibrate KYN's funnel for YouTube
creators (10k–500k subscribers; fitness, nutrition, tech, gaming, lifestyle, education):

content hits → qualified exposures → outbound clicks → leads / purchases → approved conversions → creator earnings.

The ideal dataset would contain creator-level (or at least campaign-level) exposure, click, conversion
and approval counts with product vertical and content niche. **No such open dataset was found.**

## 2. Method

1. **Broad web search** (web search engine; Google-Scholar-style queries) for each query family in §3.
2. **Repository APIs queried directly** (no scraping of gated content):
   - Hugging Face Hub API (`/api/datasets?search=…`) – queries: `rees46`, `ecommerce-behavior`,
     `multi-category`, `influencer`, `affiliate`, `conversion rate`, `sponsorship`, `youtube sponsor`.
   - Zenodo REST API (`/api/records?q=…&type=dataset`) – `influencer sales`, `affiliate marketing conversion`,
     `influencer marketing conversion`; plus record lookups 16565801, 14198398, 5082114, 8411865.
   - Kaggle dataset metadata API (`/api/v1/datasets/view/<owner>/<slug>`, read through an
     interactive fetcher because direct `curl` to kaggle.com returned 404 from this sandbox) for
     REES46 (multi-category, cosmetics), Retailrocket, Olist.
   - Crossref (`api.crossref.org/works/<doi>`) for Beichert et al. 2024 and Doosti et al. (Mgmt Sci).
   - Mendeley Data public API for 10.17632/yprfjybw88.1.
3. **Primary-source verification**: every license statement and every number in
   `registry.json` was read from the publisher's own page / file (URLs below). Secondary blog
   summaries were used only as leads.
4. **Hands-on inspection** where the license allowed: REES46 multi-category (7 monthly files,
   publisher host data.rees46.com), REES46 cosmetics (5 files), CASCADE (3 of 25 daily shards).
   Downloads live in `research/datasets/raw/<dataset>/` (git-ignored) and were read only as data
   (`python -I`, DuckDB), never executed.
5. **Citation follow-up**: Beichert et al. (2024) Table 1 lists prior influencer studies with
   conversion/sales outcomes – Hinz et al. 2011 (conversion rate, Facebook-like network),
   Huh, Zhang & Kannan 2023 (YouTube, sales), Gu, Zhang & Kannan 2023 and Yang, Zhang & Zhang 2023
   (Douyin, items sold). A follow-up search for the YouTube sales study located no public data
   (it surfaced Cheng & Zhang, "Reputation Burning", Mgmt Sci doi 10.1287/mnsc.2023.00193 – YouTube
   beauty influencers, outcome = subscribers, not sales). All rely on proprietary data. The CASCADE
   paper's dataset table, the Agentio report glossary and Unbounce's methodology page were also
   followed to their primary definitions.

## 3. Queries run (verbatim)

Web search:

1. `Leung Revenue Generation Through Influencer Marketing Journal of Marketing 2024 replication data`
2. `REES46 eCommerce behavior data from multi category store license`
3. `"ecommerce-behavior-data-from-multi-category-store" kaggle license "CC BY-NC-SA" OR "Data files © Original Authors" OR "Other"`
4. `REES46 dataset "Feel free to use" OR "free of charge" "Just mention the source" ecommerce behavior data`
5. `alimamaTech CASCADE dataset huggingface click pay refund`
6. `influencer marketing campaign dataset impressions clicks conversions open data`
7. `Criteo Sponsored Search Conversion Log dataset license CC BY-NC-SA`
8. `KuaiLive dataset zenodo 16565801 live streaming recommendation license`
9. `ERMB taobao-ebd.github.io dataset e-commerce`
10. `ERMB benchmark e-commerce "taobao-ebd" dataset multi-behavior`
11. `Unbounce Conversion Benchmark Report median conversion rate by industry landing pages`
12. `unbounce.com conversion-benchmark-report SaaS conversion rate median 3.8% landing page 2024`
13. `SaaS free trial to paid conversion rate benchmark report opt-in opt-out median`
14. `ChartMogul SaaS Conversion Report free trial to paid conversion median 2026 methodology`
15. `YouTube influencer video description link click-through rate study academic`
16. `YouTube sponsored integration average click-through rate clicks per view benchmark report methodology thousands of sponsorships`
17. `Agentio report YouTube creator sponsorship benchmark CTR affiliate link clicks per view 2025 2026`
18. `influencer promo code redemption rate study field data discount code conversion`
19. `affiliate marketing conversion rates by niche open data study Awin Skimlinks benchmark`
20. `impact.com 2025 affiliate benchmark report conversion rate average order value by vertical methodology`
21. `Ali-CCP Alibaba Click and Conversion Prediction dataset tianchi license terms non-commercial`
22. `Tianchi dataset license "UserBehavior" taobao user behavior dataset terms of use commercial`
23. `Coveo SIGIR eCom 2021 data challenge dataset license terms non-commercial research`
24. `Google Analytics sample dataset BigQuery google_analytics_sample Google Merchandise Store terms of use`
25. `Skimlinks Merchant API publisher reporting API access requirements terms commission data`
26. `Instacart Market Basket Analysis dataset 2017 terms "non-commercial use"`
27. `DIGINETICA CIKM Cup 2016 personalized e-commerce search dataset license terms`
28. `app store product page conversion rate benchmark by category 2025 impressions to installs report`
29. `Dynamic Yield benchmarks average order value by industry conversion rate add to cart rate`
30. `Mathur Narayanan Chetty 2018 endorsements on social media affiliate marketing disclosures YouTube Pinterest dataset github`
31. `BLS Consumer Expenditure Survey public use microdata copyright public domain tables by age income`
32. `"Influencer Marketing Effectiveness" Leung Gu Li Zhang Palmatier Journal of Marketing 2022 data Weibo`
33. `dataset influencer sponsored posts sales conversions Zenodo OR "Harvard Dataverse" OR OSF influencer marketing sales replication data`
34. `livestream e-commerce purchase dataset open taobao live streaming conversion dataset github license`
35. `creator sponsorship sales attribution dataset open creator marketing campaign attribution data`
36. `social commerce creator purchase prediction dataset influencer product purchase public dataset arxiv`
37. `influencer marketing field experiment supplementary data sales randomized promo codes journal`

The spec's query list was covered by these families: influencer campaign conversion (6, 33, 35),
creator sponsorship attribution (35), YouTube affiliate conversion / link CTR (15, 16, 17, 30),
influencer revenue replication data (1, 32, 37), social-commerce / livestream purchase prediction
(34, 36, 8), affiliate conversion by niche / merchant benchmarks (19, 20), creator audience
purchasing / consumer spending (31), field-experiment supplements (37), product-category
conversion (2–5, 21–29), promo-code redemption (18).

Sources searched: web search; Google-Scholar-indexed journals (J. Marketing, Mgmt Science, MISQ,
J. Interactive Marketing via search); Hugging Face; Kaggle; GitHub (raw files; the GitHub REST API
was not enabled for this session); Zenodo; Mendeley Data; IEEE DataPort (listing only); Harvard
Dataverse / OSF (via search – no relevant hits); arXiv; Criteo AI Lab; Tianchi (licensing guide);
affiliate-network docs (Awin, Skimlinks, impact.com); benchmark reports (Unbounce, AppTweak,
ChartMogul, Agentio, Dynamic Yield); BLS / data.gov.

## 4. Per-candidate findings

Abbreviations: Obs = observed (real logs), Syn = synthetic. Funnel stages use KYN names.

### 4.1 Creator / influencer data with conversion outcomes

**Beichert, Bayerl, Goldenberg & Lanz (2024), "Revenue Generation Through Influencer Marketing",
J. Marketing 88(4):40–63, doi 10.1177/00222429231217471.** (The brief attributed this DOI to
"Leung et al."; Crossref shows the authors are Beichert et al.) Data: one European DTC fashion firm,
2,808 influencer-specific discount codes, 1,698 Instagram influencers, 1,881,533 purchases,
2018–2021, plus 3 field studies (Germany 2020 ×2, UK 2021; n = 68/70, 60/54, 36/31 influencers).
Outcomes are revenue per follower / per reached follower and ROIS; Table 2 means: revenue per
follower €0.117 (median 0.030), revenue per reached follower €0.429, revenue per buyer €110–119.
**No click counts and no public replication data** – only an online supplement
(web appendices). Article license CC BY-NC 4.0. Useful as a qualitative prior (nano > macro
revenue per follower by an order of magnitude) but provides no funnel rates and no usable data.
Verdict: reference only.

**Leung, Gu, Li, Zhang & Palmatier (2022), "Influencer Marketing Effectiveness", J. Marketing
86(6), doi 10.1177/00222429221102889.** Weibo cost and engagement data; effectiveness = elasticity
of engagement to spend (~0.46). No sales/clicks; no replication package found. Reference only.

**Doosti, Lee & Tan, "Social Media Sponsorship: Metrics and Strategies…", Management Science
(2026), doi 10.1287/mnsc.2023.01192.** Facebook sponsored-video viewership/engagement; no
purchase outcomes. Reference only.

**Agentio, "The Ultimate 2026 YouTube Creator Marketing Playbook" (PDF).** Vendor analysis of
10,000+ paid YouTube integrations. Defines CTR = (link clicks + QR scans)/views and
CVR = conversions (e.g., purchase, sign-up)/(clicks + QR scans). Reports **absolute CVR by
creator tier (Micro 2.7%, Mid 2.4%, Macro 1.8%)** and only **relative** CTR (×1.8 by the 8th
repeat integration; ~10% gain per integration); ~30% of clicks arrive >30 days after go-live;
recommends 90-day attribution. No sample size per tier, no period, no geography, no vertical
numbers (the brand×channel-vertical CVR matrix is colour-only). This is the only located source
with creator-video click→conversion rates. Registered as `comparable_benchmark` (3 records).

**IEEE DataPort "Instagram Influencer Campaign Metrics Dataset"** – 46 records, partly
subscriber-gated; no verified conversion outcomes. Rejected (size, access).

**Hugging Face `alsayed7/marketing_dataset`** – campaign rows with Impressions/Clicks/Conversions
by channel incl. "influencer"; no README/provenance, no license tag; values look synthetic.
Rejected (synthetic/unknown provenance, no license).

**Zenodo 5082114 "Sponsored and Unsponsored Posts on Instagram"** (CC BY 4.0; 29,425 sponsored
+ 28,779 unsponsored posts, Apr–May 2020; likes, comments, followers). No clicks/sales. Not used.

**HF `ScriptSmith/sponsorblock-youtube-metadata-2024`** – YouTube videos with SponsorBlock sponsor
segments; tagged CC BY 4.0 on HF, but the upstream SponsorBlock database is "under
CC BY-NC-SA 4.0 unless you get explicit permission" (SponsorBlockServer README). Relicensing
conflict → rejected for commercial use; would only give sponsor-segment prevalence anyway.

**Mathur, Narayanan & Chetty (CSCW 2018)** – ~500k YouTube videos / 2.1M Pinterest pins scanned
for affiliate links and disclosures (GitHub `aruneshmathur/affiliate-marketing-disclosures`).
Affiliate-link prevalence and disclosure only; no clicks or conversions. Not used.

Other influencer datasets on HF (e.g. `AzrilFahmiardi/instagram_influencer_and_brand`,
`emailmarketingdataset/instagram-influencers-dataset`, TikTok rankings CC BY-NC) and Zenodo
survey datasets on purchase *intention* (13895619, 16452454, 19667374…) contain no observed
clicks or purchases. Not used.

### 4.2 Affiliate networks / APIs

**Awin APIs** (`help.awin.com/apidocs`). Publisher endpoints (e.g. `GET /publishers/{publisherId}/transactions/`)
return the authenticated publisher's own transactions with validation status
(`dateType` transaction/validation/amendment); Advertiser APIs are "available only for Awin
Accelerate and Advanced customers". No network-wide benchmark data. → **Integration candidate**
for a creator's own `merchant_observed` click/sale/approval data (with the creator's consent),
not a training dataset.

**Skimlinks Merchant/Reporting API.** Merchant API "available exclusively to partners in our
Managed service tier"; reporting covers the publisher's own performance. Same conclusion as Awin.

**impact.com 2025 affiliate benchmark** (web article). 2,368 North American same-store Retail &
Shopping brands, FY2025 vs FY2024: AOV $118 → $123, items/order 2.3 → 2.5, conversion rate −6%
YoY (no level). Registered: AOV $123 (`broad_proxy`, affiliate_network_mixed).

Blog-level affiliate CVR claims (wecantrack, optimonk, joinbrands, affiliatebooster, growsurf)
lacked verifiable methodology → not used.

### 4.3 E-commerce behaviour logs (on-site funnel proxies)

**REES46 multi-category store** (Kaggle `mkechinov/ecommerce-behavior-data-from-multi-category-store`;
publisher-hosted files `https://data.rees46.com/datasets/marketplace/<YYYY-Mon>.csv.gz`).
Oct 2019–Apr 2020, 7 monthly gzip CSVs (1.7–3.0 GB each, ~17 GB total; Kaggle states 285M events).
Columns: event_time, event_type (view/cart/remove_from_cart/purchase), product_id, category_id,
category_code, brand, price, user_id, user_session. Observed. License: "Data files © Original
Authors" + "You can use this dataset for free. Just mention the source". Inspected fully with
DuckDB (see `research/preprocessing/outputs/`). **Selected** for on-site `view_to_purchase` /
`cart_to_purchase` broad proxies by category.

**REES46 cosmetics shop** (Kaggle `mkechinov/ecommerce-events-history-in-cosmetics-shop`;
`data.rees46.com/datasets/cosmetics/`). Oct 2019–Feb 2020, 5 files (~450 MB gz), ~20M events,
same schema; ~98% of events have no category_code. In this log ~81% of purchases are recorded in a
different session from the product view, so a user-level 7-day definition is used. **Selected**
(store-level proxy, beauty retail).

Other REES46 sets (electronics events, electronics purchases, jewelry purchases, direct messaging
– the latter listed as CDLA-Permissive-1.0 per a search snippet, not verified) were not needed.

**CASCADE** (HF `alimamaTech/CASCADE`, Apache-2.0; arXiv 2601.19965, WWW 2026). Taobao display-ad
clicks with pay and refund timestamps; 25 daily shards (~21.4 GB); paper Table 6: 2.0M users,
3.1M items, 41.0M clicks, 3.7M conversions, CVR 0.091, 2.0M refunds, 25 days. 22 hashed categorical
fields with **no published column mapping**. Paper Appendix B.1: refund-heavy users upsampled;
"does not represent real-world business metrics". Our 3-shard check: click→pay (any) 6.94%,
refund among payers 50.2%. **License OK, rejected as a benchmark/training source on validity.**

**Criteo Sponsored Search Conversion Log** (ailab.criteo.com; 90 days, 6.4 GB; Sale,
SalesAmountInEuro, time_delay_for_conversion, product features; 30-day conversion window).
Terms: CC BY-NC-SA 4.0 → **rejected** (non-commercial).

**Retailrocket** (Kaggle; 2,756,101 events: 2,664,312 views, 69,332 carts, 22,457 transactions;
1,407,580 visitors; ~4.5 months). CC BY-NC-SA 4.0 → **rejected**.

**Olist** (Kaggle; 100k orders 2016–2018, Brazil). CC BY-NC-SA 4.0 → **rejected**.

**Coveo SIGIR eCom 2021** (36M events; browsing/search/sku). Research & education only, form
required → **rejected**.

**DIGINETICA / CIKM Cup 2016** – no license found → rejected (unknown).

**Tianchi: Ali-CCP, Taobao UserBehavior, Tmall repeat buyers** – per-dataset license pages not
machine-readable; Tianchi licensing guide shows NC categories; secondary sources report
non-commercial defaults → **rejected** (unverified, presumptively NC).

**Zenodo 14198398 "E-commerce data set"** (taobao_open_mcc train/test, ~8.7 GB, CC BY 4.0 by a
third-party uploader without provenance) → **rejected** (cannot verify right to relicense
Alibaba data).

**ERMB / taobao-ebd.github.io** – two searches and a direct lookup found no dataset under these
names; status: **not found**.

**KuaiLive** (Zenodo 16565801, 858 MB zip; 23,772 users; Kuaishou live-stream clicks, comments,
likes, gifts). Zenodo says CC BY 4.0; project page says CC BY-NC-SA 4.0 → conflicting; gifts are
not product purchases → **rejected**.

**Instacart 2017** – Dataset Terms: non-commercial only → **rejected**.

**Google Merchandise Store GA360/GA4 sample** (BigQuery `bigquery-public-data.google_analytics_sample`,
`ga4_obfuscated_sample_ecommerce`) – obfuscated, single merchant (Google merch), needs a GCP
project; no dataset-specific license located → **not used** (follow-up candidate).

**Mendeley 10.17632/yprfjybw88.1 "Performance of Native and Catalogue Advertising"** (CC BY 4.0,
published 2026-01-08, Technical University of Liberec; impression-level native/catalogue ad
logs with click and post-click conversion labels; one 12 MB CSV). The file download returned a
Cloudflare JavaScript challenge (HTTP 403) to scripted clients, so the data could not be
inspected; platform is unnamed and journey stages are model-inferred → **not used; follow-up
candidate** (manual download + realism check).

**Beidian sharing-purchase dataset (Tsinghua FIB lab)** – social e-commerce sharing→purchase;
license not checked in this pass → follow-up candidate.

### 4.4 Published benchmark reports

**Unbounce Conversion Benchmark Report 2024** – 41k+ landing pages, 57M+ conversions,
464M+ visitors, 2023-07-23 → 2024-07-23; medians; pages with <50 visitors or no conversions
excluded; conversion = click, form, or mixed goal. Verified figures: all-industry median 6.6%;
SaaS 3.8% (top-25% threshold 11.6%); education 8.4%, online-course subcategory 18.3%;
ecommerce 4.2% (page also states 5.2% – internally inconsistent, not used); health & wellness
5% vs 5.1% (inconsistent, not used); entertainment 12.3%. Site blocks scripted fetches (403);
verified through an interactive fetcher. Registered: all-industry, SaaS, online courses
(`click_to_lead`, `landing_page_all_channels`, `broad_proxy`).

**AppTweak "Average App Conversion Rate per Category [2025]"** – US App Store page-view→install
8.56%, US Google Play 16.15%, App Store install rate (impression→install) 3.8%. Registered
(click_to_install, broad_proxy).

**ChartMogul "The Conversion Report" (published 2026-02-04)** – 200 software products, survey
Jan 2026; free-to-paid within 6 months, median 8%; model-specific "good/great" ranges.
Registered overall median (trial_to_paid, broad_proxy).

**Dynamic Yield benchmarks** – page now returns an Akamai "Access Denied" (Mastercard) → not used.

**Blog-only YouTube CTR claims** (InfluencerFee 1–4%, Sporeboard 0.5–2%, Creators Agency study
without clicks) – no verifiable methodology → **no exposure_to_click record registered**.

### 4.5 Consumer spending

**BLS Consumer Expenditure Survey** – public-use microdata (Interview, Diary; SAS/STATA/CSV),
public domain (data.gov lists CC0). Annual spending by category and demographics; not a funnel
stage. Not used in the registry; recommended later as an audience-spending context feature.

## 5. Outcome

* No open dataset links creator exposure → click → purchase → approval at creator level.
* The only creator-traffic conversion figures with explicit definitions are Agentio's vendor
  tier averages (no dispersion, no sample sizes).
* On-site e-commerce funnels (REES46) are the only row-level, inspectable, non-NC data found;
  they serve as **broad proxies** for click→purchase by product category.
* `exposure_to_click` for creator content remains **unbenchmarked** – KYN must learn it from
  creators' own link-tracking data (merchant_observed) with weak priors.
