/** Benchmark registry types (see ../../benchmarks/REGISTRY_FORMAT.md). */

export type FunnelStage =
  | "exposure_to_click"
  | "click_to_purchase"
  | "click_to_lead"
  | "lead_to_sale"
  | "click_to_trial"
  | "trial_to_paid"
  | "click_to_install"
  | "install_to_qualified"
  | "view_to_purchase"
  | "cart_to_purchase"
  | "approval_rate"
  | "average_order_value";

export type AcquisitionChannel =
  | "organic_creator_video"
  | "influencer_social"
  | "affiliate_network_mixed"
  | "paid_search"
  | "paid_social"
  | "display"
  | "ecommerce_onsite"
  | "landing_page_all_channels"
  | "livestream_commerce"
  | "unknown";

export type BenchmarkEvidenceClass = "merchant_observed" | "comparable_benchmark" | "broad_proxy";

export interface BenchmarkRecord {
  id: string;
  source: string;
  sourceUrl: string;
  datasetVersion: string | null;
  license: string | null;
  commercialUseVerified: boolean | null;
  funnelStage: FunnelStage;
  acquisitionChannel: AcquisitionChannel;
  platform: string | null;
  publisherType: string | null;
  contentNiche: string | null;
  productVertical: string | null;
  merchant: string | null;
  contentFormat: string | null;
  geography: string | null;
  priceBand: string | null;
  numerator: number | null;
  denominator: number | null;
  rate: number | null;
  valueMinor: number | null;
  currency: string | null;
  distribution: { p10?: number; p25?: number; median?: number; p75?: number; p90?: number; sd?: number } | null;
  measurementPeriod: string | null;
  attributionWindow: string | null;
  conversionDefinition: string;
  aggregationMethod: string | null;
  evidenceClass: BenchmarkEvidenceClass;
  limitations: string;
  verifiedAt: string;
  derivation: string | null;
}

export const CREATOR_CHANNELS: AcquisitionChannel[] = ["organic_creator_video", "influencer_social"];

/** Light validation so a malformed registry entry can never silently feed the engine. */
export function validateBenchmark(b: Partial<BenchmarkRecord>): string[] {
  const errs: string[] = [];
  if (!b.id) errs.push("missing id");
  if (!b.sourceUrl || !/^https?:\/\//.test(b.sourceUrl)) errs.push(`${b.id}: sourceUrl must be http(s)`);
  if (!b.funnelStage) errs.push(`${b.id}: missing funnelStage`);
  if (!b.conversionDefinition) errs.push(`${b.id}: missing conversionDefinition`);
  if (b.funnelStage === "average_order_value") {
    if (b.valueMinor == null || !b.currency) errs.push(`${b.id}: AOV needs valueMinor and currency`);
  } else if (b.rate == null || !(b.rate >= 0 && b.rate <= 1)) {
    errs.push(`${b.id}: rate must be a probability in [0,1]`);
  }
  if (b.numerator != null && b.denominator != null) {
    if (b.numerator > b.denominator) errs.push(`${b.id}: numerator > denominator`);
    if (b.denominator > 0 && b.rate != null && Math.abs(b.numerator / b.denominator - b.rate) > 0.005)
      errs.push(`${b.id}: rate inconsistent with numerator/denominator`);
  }
  if ((b.numerator == null) !== (b.denominator == null)) errs.push(`${b.id}: numerator and denominator must both be present or both null`);
  return errs;
}

export function loadRegistry(raw: unknown): { records: BenchmarkRecord[]; errors: string[] } {
  const arr = Array.isArray(raw) ? raw : [];
  const records: BenchmarkRecord[] = [];
  const errors: string[] = [];
  for (const r of arr) {
    const e = validateBenchmark(r as Partial<BenchmarkRecord>);
    if (e.length) errors.push(...e);
    else records.push(r as BenchmarkRecord);
  }
  return { records, errors };
}
