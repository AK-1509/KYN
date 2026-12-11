/**
 * KYN's pooled dataset, built only from creators who opted in (`users.data_sharing`, for the current
 * DATA_SHARING_VERSION) and only from data they supplied themselves: typed-in numbers, CSV imports,
 * audience shares they entered, and campaign results. Anything fetched from YouTube (the Data API,
 * the public feed, OAuth or YouTube Analytics) is left out, as YouTube's API policies require and as
 * the YouTube connection card promises.
 *
 * The rows are pseudonymised: creators get a salted hash instead of an id, dates are cut to the
 * month, and names, emails, channel links, titles, descriptions, sponsor names and notes are never
 * selected. This module does no I/O: `scripts/export-dataset/export.ts` runs the queries against D1, and the
 * tests run them against sql.js.
 */
import { DATA_SHARING_VERSION } from "@kyn/shared";

/** Only ever interpolated from the constant above; checked so a query can never carry anything else. */
function consented(version: string) {
  if (!/^[\d-]{10}$/.test(version)) throw new Error("Unexpected consent version");
  return `u.data_sharing = 1 AND u.data_sharing_version = '${version}'`;
}

export function datasetQueries(version = DATA_SHARING_VERSION) {
  const ok = consented(version);
  return {
    creators: `SELECT c.id, c.platform, c.stage, c.profile_source, c.primary_niche, c.secondary_niches, c.subscribers, c.median_views, c.uploads_per_month, c.created_at
      FROM creator_profiles c JOIN users u ON u.id = c.user_id WHERE ${ok} AND c.is_demo = 0 ORDER BY c.id`,
    audience: `SELECT a.creator_id, a.source, a.geography, a.age_distribution, a.gender_distribution, a.created_at AS captured_at
      FROM audience_snapshots a JOIN users u ON u.id = a.user_id WHERE ${ok} AND a.source IN ('manual', 'csv_import') ORDER BY a.creator_id, a.created_at, a.rowid`,
    content: `SELECT r.creator_id, r.source, r.views, r.likes, r.comments, r.published_at, r.duration_seconds, r.is_sponsored, k.primary_niche, k.format, k.topic, k.commercial_intent
      FROM content_records r JOIN users u ON u.id = r.user_id LEFT JOIN content_classifications k ON k.content_id = r.id
      WHERE ${ok} AND r.source IN ('manual', 'csv_import') ORDER BY r.creator_id, r.rowid`,
    campaigns: `SELECT c.creator_id, c.id AS campaign_id, c.funnel_type, c.placement, c.measurement_window_days, c.guaranteed_fee_minor, c.commission_pct, c.payout_per_conversion_minor, c.campaign_costs_minor, c.currency, c.published_at,
        s.industry, s.product_verticals, o.observed_at, o.hits, o.qualified_exposures, o.outbound_clicks, o.leads, o.sales, o.approved_conversions, o.merchant_revenue_minor, o.commissions_minor, o.refunds, o.attribution_method, o.maturity, o.data_source
      FROM campaign_observations o JOIN campaigns c ON c.id = o.campaign_id JOIN sponsors s ON s.id = c.sponsor_id JOIN users u ON u.id = c.user_id
      WHERE ${ok} AND o.data_source <> 'youtube_analytics' ORDER BY c.creator_id, o.observed_at`,
  } as const;
}

export type Row = Record<string, unknown>;
export interface DatasetRows {
  creators: Row[];
  audience: Row[];
  content: Row[];
  campaigns: Row[];
}

const month = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) : null);
const json = <T>(v: unknown, fallback: T): T => {
  if (typeof v !== "string") return (v as T) ?? fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
};
const num = (v: unknown) => (v == null ? null : Number(v));
const YOUTUBE_SOURCES = new Set(["youtube", "youtube_link"]);

/**
 * Turns the selected rows into the dataset. `pseudonym` maps an internal id to a stable salted
 * hash (the export script supplies it), so the same creator links across tables without its id.
 */
export function buildDataset(rows: DatasetRows, pseudonym: (id: string) => string, now: Date) {
  const pid = (v: unknown) => pseudonym(String(v));
  const latestAudience = new Map<string, Row>();
  for (const a of rows.audience) latestAudience.set(String(a.creator_id), a); // rows are ordered by capture time
  const creators = rows.creators.map((c) => {
    // A profile filled in from YouTube carries YouTube's numbers: keep the creator's own choices only.
    const fromYouTube = YOUTUBE_SOURCES.has(String(c.profile_source));
    const a = latestAudience.get(String(c.id));
    return {
      creator: pid(c.id),
      platform: c.platform,
      stage: c.stage,
      primaryNiche: c.primary_niche,
      secondaryNiches: json<string[]>(c.secondary_niches, []),
      subscribers: fromYouTube ? null : num(c.subscribers),
      medianViews: fromYouTube ? null : num(c.median_views),
      uploadsPerMonth: fromYouTube ? null : num(c.uploads_per_month),
      joinedMonth: month(c.created_at),
      audience: a ? { source: a.source, geography: json(a.geography, {}), age: json(a.age_distribution, {}), gender: json(a.gender_distribution, {}), month: month(a.captured_at) } : null,
    };
  });
  const content = rows.content.map((r) => ({
    creator: pid(r.creator_id),
    source: r.source,
    views: num(r.views),
    likes: num(r.likes),
    comments: num(r.comments),
    publishedMonth: month(r.published_at),
    durationSeconds: num(r.duration_seconds),
    sponsored: !!Number(r.is_sponsored),
    niche: r.primary_niche ?? null,
    format: r.format ?? null,
    topic: r.topic ?? null,
    intent: r.commercial_intent ?? null,
  }));
  const campaigns = rows.campaigns.map((r) => ({
    creator: pid(r.creator_id),
    campaign: pid(r.campaign_id),
    funnel: r.funnel_type,
    placement: r.placement,
    windowDays: num(r.measurement_window_days),
    guaranteedFeeMinor: num(r.guaranteed_fee_minor),
    commissionPct: num(r.commission_pct),
    payoutPerConversionMinor: num(r.payout_per_conversion_minor),
    campaignCostsMinor: num(r.campaign_costs_minor),
    currency: r.currency,
    publishedMonth: month(r.published_at),
    industry: r.industry ?? null,
    verticals: json<string[]>(r.product_verticals, []),
    observedMonth: month(r.observed_at),
    hits: num(r.hits),
    qualifiedExposures: num(r.qualified_exposures),
    outboundClicks: num(r.outbound_clicks),
    leads: num(r.leads),
    sales: num(r.sales),
    approvedConversions: num(r.approved_conversions),
    merchantRevenueMinor: num(r.merchant_revenue_minor),
    commissionsMinor: num(r.commissions_minor),
    refunds: num(r.refunds),
    attribution: r.attribution_method,
    maturity: r.maturity,
    source: r.data_source,
  }));
  return { format: "kyn-dataset-v1", consentVersion: DATA_SHARING_VERSION, exportedAt: now.toISOString(), counts: { creators: creators.length, videos: content.length, campaignObservations: campaigns.length }, creators, content, campaigns };
}
