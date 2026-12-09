import type { BenchmarkRecord, CreatorContext, SponsorContext } from "../src";

export const NOW = new Date("2026-12-01T00:00:00Z");

export function creator(overrides: Partial<CreatorContext> = {}): CreatorContext {
  const views = [40000, 52000, 61000, 48000, 75000, 58000, 66000];
  return {
    id: "c1",
    platform: "youtube",
    medianViews: 55000,
    primaryNiche: "fitness",
    geography: { US: 0.6, GB: 0.1, CA: 0.1, IN: 0.1, OTHER: 0.1 },
    scenarioCtr: 0.01,
    videos: views.map((v, i) => ({
      id: `v${i}`,
      title: `Workout video ${i}`,
      views: v,
      publishedAt: new Date(NOW.getTime() - (40 + i * 20) * 86400000).toISOString(),
      format: "tutorial",
      niche: "fitness",
    })),
    ...overrides,
  };
}

export function sponsor(overrides: Partial<SponsorContext> = {}): SponsorContext {
  return {
    id: "s1",
    brandName: "Acme Supplements",
    industry: "fitness_nutrition_wellness",
    vertical: "supplements",
    targetMarkets: ["US", "CA"],
    priceMinMinor: 4000,
    priceMaxMinor: 6000,
    priceCurrency: "USD",
    program: {
      id: "p1",
      name: "Acme Affiliate",
      status: "verified_open",
      conversionEvent: "purchase",
      compensationModels: ["cps_percent"],
      commissionPct: 20,
      payoutPerConversionMinor: null,
      currency: "USD",
      cookieDays: 30,
      termsSourceUrl: "https://example.com/affiliates",
    },
    ...overrides,
  };
}

export function bm(overrides: Partial<BenchmarkRecord>): BenchmarkRecord {
  return {
    id: "b1",
    source: "Test source",
    sourceUrl: "https://example.org/report",
    datasetVersion: null,
    license: "CC BY 4.0",
    commercialUseVerified: true,
    funnelStage: "click_to_purchase",
    acquisitionChannel: "ecommerce_onsite",
    platform: "web",
    publisherType: null,
    contentNiche: null,
    productVertical: "supplements",
    merchant: null,
    contentFormat: null,
    geography: null,
    priceBand: null,
    numerator: null,
    denominator: null,
    rate: 0.03,
    valueMinor: null,
    currency: null,
    distribution: null,
    measurementPeriod: null,
    attributionWindow: null,
    conversionDefinition: "session to purchase",
    aggregationMethod: null,
    evidenceClass: "broad_proxy",
    limitations: "On-site e-commerce sessions, not creator traffic.",
    verifiedAt: "2026-12-09",
    derivation: null,
    ...overrides,
  };
}
