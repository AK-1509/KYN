# Benchmark registry format (canonical contract)

File: `packages/intelligence/benchmarks/registry.json` — JSON array of `BenchmarkRecord`.
Consumed directly by the forecasting engine (TypeScript). Missing fields stay `null`; never back-fill.

```ts
type FunnelStage =
  | "exposure_to_click"     // content view/impression -> outbound click (CTR)
  | "click_to_purchase"     // click / landing visit -> purchase (CVR)
  | "click_to_lead"         // click -> completed lead action
  | "lead_to_sale"          // lead -> paying customer
  | "click_to_trial"        // click -> trial / signup
  | "trial_to_paid"         // trial -> paid subscription
  | "click_to_install"      // store visit / click -> install
  | "install_to_qualified"  // install -> qualified/registered/payable install
  | "view_to_purchase"      // product page view -> purchase (on-site e-commerce; NOT exposure-to-purchase)
  | "cart_to_purchase"
  | "approval_rate"         // attributed conversion -> approved (1 - reversal/refund rate)
  | "average_order_value";  // currency amount, not a rate (use valueMinor/currency instead of rate)

type AcquisitionChannel =
  | "organic_creator_video"   // creator content (YouTube etc.)
  | "influencer_social"       // influencer posts (any platform)
  | "affiliate_network_mixed" // merchant affiliate traffic incl. coupon/cashback/comparison
  | "paid_search" | "paid_social" | "display"
  | "ecommerce_onsite"        // sessions already on a store
  | "landing_page_all_channels"
  | "livestream_commerce"
  | "unknown";

type EvidenceClass = "merchant_observed" | "comparable_benchmark" | "broad_proxy";

interface BenchmarkRecord {
  id: string;                     // stable slug
  source: string;                 // publisher / dataset name
  sourceUrl: string;
  datasetVersion: string | null;
  license: string | null;         // e.g. "CC BY 4.0", "Proprietary report – facts cited", "CC BY-NC-SA 4.0"
  commercialUseVerified: boolean | null; // true only if license clearly permits commercial use of the derived statistic
  funnelStage: FunnelStage;
  acquisitionChannel: AcquisitionChannel;
  platform: string | null;        // "youtube", "instagram", "web", "taobao", ...
  publisherType: string | null;   // "creator", "coupon", "content", "mixed", ...
  contentNiche: string | null;
  productVertical: string | null; // vertical slug from packages/sponsor-catalog/SEED_FORMAT.md, or null for all
  merchant: string | null;
  contentFormat: string | null;
  geography: string | null;       // ISO code or "GLOBAL"/"CN"/...
  priceBand: string | null;
  numerator: number | null;       // ONLY if the source reports it or it was computed from raw data
  denominator: number | null;
  rate: number | null;            // probability in [0,1] (null for average_order_value)
  valueMinor: number | null;      // for monetary stats (AOV) in minor units
  currency: string | null;
  distribution: { p10?: number; p25?: number; median?: number; p75?: number; p90?: number; sd?: number } | null; // only if reported/computed
  measurementPeriod: string | null;
  attributionWindow: string | null;
  conversionDefinition: string;   // precise definition in words
  aggregationMethod: string | null; // "median of pages", "pooled ratio of counts", ...
  evidenceClass: EvidenceClass;
  limitations: string;            // domain-shift caveats, selection bias etc.
  verifiedAt: string;             // ISO date
  derivation: string | null;      // script path + query if computed from a dataset
}
```

Rules: published averages must not be given fake numerators/denominators or invented distributions.
Paid-search / on-site e-commerce rates are `broad_proxy` for creator traffic and must say so in `limitations`.
