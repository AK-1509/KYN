# KYN dataset & benchmark license audit

Audit date: 2026-12-09. Auditor: KYN research agent. This is an engineering-level reading of
the published terms, not legal advice; items marked **REVIEW** need sign-off from counsel
before commercial launch.

KYN context: commercial SaaS; repository code is GPL-3.0. Intended uses examined for each source:

- **(A) Derived statistics**: publishing aggregate rates (e.g. a conversion rate) inside the
  product's benchmark registry, with attribution.
- **(B) Commercial model training**: fitting a model on row-level data and shipping/serving it.
- **(C) Redistribution**: re-hosting raw files. KYN does **not** redistribute any raw data
  (`research/datasets/raw/` is git-ignored), so (C) is out of scope for every source below.

"Publicly downloadable" was never treated as "commercially reusable".

## Verdict summary

| Source | License as published (verbatim where possible) | (A) Derived stats | (B) Commercial training | Verdict |
|---|---|---|---|---|
| REES46 multi-category store (Kaggle `mkechinov/ecommerce-behavior-data-from-multi-category-store`; files at data.rees46.com) | Kaggle license field: "Data files © Original Authors". Description: "You can use this dataset for free. Just mention the source of it: link to this page and link to REES46 Marketing Platform." | Permitted with attribution per the publisher's grant; commercial use **not addressed** → `commercialUseVerified: null` | Not clearly granted → **do not** train production models without written confirmation | **USE (derived stats, attributed); REVIEW before commercial training** |
| REES46 cosmetics shop (Kaggle `mkechinov/ecommerce-events-history-in-cosmetics-shop`) | Same: "Data files © Original Authors" + "You can use this dataset for free. Just mention the source of it" | Same as above | Same as above | **USE (derived stats, attributed); REVIEW** |
| CASCADE (HF `alimamaTech/CASCADE`) | Dataset card: `license: apache-2.0`. Companion code repo `alimama-tech/NetCVR` LICENSE: Apache License 2.0 (README mentions MIT for an internal tree – inconsistent). Paper arXiv 2601.19965 is CC BY 4.0. | Permitted (Apache-2.0, keep NOTICE/attribution) – but the **authors say the rates are not real business metrics** (refund-heavy users upsampled) → not used as benchmarks | Permitted by license; **not useful** (hashed, undocumented features; distorted sampling; Taobao display ads) | **LICENSE OK; REJECTED for benchmarks on validity grounds** |
| Criteo Sponsored Search Conversion Log | Page "CRITEO DATA TERMS OF USE": "Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International Public License" | NonCommercial → **no** | **No** | **REJECT** |
| KuaiLive (Zenodo 16565801) | Zenodo record: `cc-by-4.0`; project page footer: "licensed under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License" (conflict) | Conflicting → treat as most restrictive (NC) | **No** | **REJECT** (also: gifts/watch, not purchases) |
| Retailrocket (Kaggle `retailrocket/ecommerce-dataset`) | Kaggle licenseName: "CC BY-NC-SA 4.0" | **No** | **No** | **REJECT** |
| Olist Brazilian E-Commerce (Kaggle `olistbr/brazilian-ecommerce`) | Kaggle licenseName: "CC BY-NC-SA 4.0" | **No** | **No** | **REJECT** |
| Coveo SIGIR eCom 2021 Data Challenge | README: "available for research and educational purposes"; form + Terms and Conditions required | **No** (purpose-limited) | **No** | **REJECT** |
| Instacart Online Grocery Shopping Dataset 2017 | Dataset Terms (copy at gist.github.com/jeremystan/582eba13d6ee27ed465c43dc78934700): use "only for non-commercial purposes" | **No** | **No** | **REJECT** |
| Tianchi datasets (Ali-CCP, Taobao UserBehavior, Tmall repeat buyers) | Per-dataset license not confirmable (pages JS-rendered); Tianchi licensing guide lists CC BY-NC / Custom (non-commercial) categories; secondary sources report non-commercial platform defaults | Unverified → **no** | **No** | **REJECT (unverified, presumptively NC)** |
| Zenodo 14198398 "E-commerce data set" (taobao_open_mcc) | Zenodo `cc-by-4.0`, uploaded by a third party (Liu, Ying) with no provenance description; content appears to be an Alibaba/Taobao dataset | Uploader's right to relicense Alibaba data is unverifiable | **No** | **REJECT (license provenance)** |
| DIGINETICA (CIKM Cup 2016) | No license statement found; distributed via competition registration | Unknown | **No** | **REJECT (unknown)** |
| Google Merchandise Store GA360 / GA4 sample (BigQuery `bigquery-public-data`) | Public dataset; no dataset-specific license found in this audit; Google notes obfuscation limits internal consistency | Unknown → not used | Unknown | **NOT USED (needs GCP project + terms review)** |
| Mendeley Data 10.17632/yprfjybw88.1 "Performance of Native and Catalogue Advertising" | `CC BY 4.0` (Mendeley API `data_licence`) | Would be permitted | Would be permitted | **NOT USED – file download blocked (Cloudflare challenge); provenance/realism unverified. Follow-up candidate.** |
| Zenodo 5082114 "Sponsored and Unsponsored Posts on Instagram" | `cc-by-4.0` | Permitted | Permitted | **NOT USED – engagement only, no clicks/conversions** |
| BLS Consumer Expenditure Survey | US federal government work; data.gov catalog lists the CE dataset as public domain (CC0 dedication) | Permitted | Permitted | **OK – not used in registry (no funnel stage); candidate for audience spending context** |
| Beichert et al. 2024, J. Marketing 88(4) (doi 10.1177/00222429231217471) | Article: CC BY-NC 4.0 (Crossref license metadata). Underlying sales data: proprietary DTC firm data, **not released** | Facts may be cited; no dataset to use | **No data** | **Reference only** |
| Leung et al. 2022, J. Marketing 86(6) (doi 10.1177/00222429221102889) | Proprietary Weibo cost/engagement data; no replication data found | – | – | **Reference only** |
| Agentio 2026 YouTube Creator Marketing Playbook (PDF) | No license; vendor marketing report | Facts cited with attribution (fair-use style citation of factual figures) → `commercialUseVerified: null` | n/a (no data) | **CITED (REVIEW)** |
| Unbounce Conversion Benchmark Report 2024 | No license; publicly readable web report | Facts cited → `null` | n/a | **CITED (REVIEW)** |
| AppTweak "Average App Conversion Rate per Category [2025]" | Blog article, no license | Facts cited → `null` | n/a | **CITED (REVIEW)** |
| ChartMogul "The Conversion Report" 2026 | Web report, no license | Facts cited → `null` | n/a | **CITED (REVIEW)** |
| impact.com 2025 affiliate benchmark | Web article, no license | Facts cited → `null` | n/a | **CITED (REVIEW)** |
| Awin Publisher API | Account-scoped API (OAuth2 bearer / API key); returns the authenticated account's own data; Advertiser APIs restricted to Accelerate/Advanced customers | n/a – no public benchmark data | n/a | **Integration candidate (creator's own data), not a dataset** |
| Skimlinks Merchant API / Reporting API | Merchant API "available exclusively to partners in our Managed service tier"; reporting covers the publisher's own performance | n/a | n/a | **Integration candidate, not a dataset** |
| Dynamic Yield e-commerce benchmarks | Page now 403/redirects to Mastercard (Akamai "Access Denied") | Not accessible | n/a | **NOT USED (inaccessible)** |

## Notes on the sources actually used

### REES46 (derived statistics only)

* Exact grant (Kaggle API `datasets/view`, fetched 2026-12-09): licenseName "Data files © Original
  Authors"; description heading "Using datasets in your works, books, education materials" followed
  by "You can use this dataset for free. Just mention the source of it: link to this page and link
  to REES46 Marketing Platform."
* A third-party Hugging Face mirror (kevykibbz/…) paraphrases this as "free to use for research,
  books, and educational materials" – that paraphrase is **narrower** than the original and was
  not relied on; KYN downloads from the publisher's own host (data.rees46.com), not the mirror.
* What KYN does: computes aggregate counts/ratios locally and stores only those aggregates (with
  numerator/denominator and a script path) in `registry.json`. Required attribution string:
  "Source: eCommerce behavior data from multi category store / eCommerce Events History in
  Cosmetics Shop (https://www.kaggle.com/mkechinov), REES46 Marketing Platform (https://rees46.com)".
* Because commercial use is not explicitly addressed, every REES46-derived record carries
  `commercialUseVerified: null`. **REVIEW:** obtain written confirmation from REES46
  (rees46.com/contacts) before (i) displaying these numbers to paying customers or (ii) training
  any shipped model on the row-level data.

### CASCADE

Licence permits commercial use, but the dataset paper (Appendix B.1) states: "we upsample active
users exhibiting high refund rates. This dataset does not represent real-world business metrics or
operational conditions." Our own count on 3 daily shards (3.62M clicks) shows 50.2% of paying clicks
have a refund timestamp – consistent with deliberate upsampling. Using its refund share as an
`approval_rate` benchmark would therefore be misleading; none is registered.

### Cited proprietary reports

Facts (single figures with their definitions) are cited with source URL; no tables, text or images
are reproduced. `commercialUseVerified` is `null` for all of them because none publishes a reuse
licence. This is the conservative reading of the registry rule "true only if license clearly
permits commercial use of the derived statistic".

## GPL-3.0 interaction

No third-party dataset or report content is committed to the GPL-3.0 repository. Only KYN-written
scripts, aggregate numbers and short factual citations are committed. CASCADE/Apache-2.0 code was
not vendored. If any Apache-2.0 code is later vendored, Apache-2.0 is compatible with GPL-3.0
(one-way).
