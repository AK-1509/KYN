/**
 * Repeat-sponsorship signals and the audience assumptions inferred from them.
 *
 * Working hypothesis (stated, not proven): a brand that books a channel again after its first
 * deal saw results it was satisfied with. Sponsorship revenue and conversions are private, but
 * which brands come back, and how often, is public. So renewal behaviour is used as a revealed-
 * preference signal about the audience. It is never turned into a conversion rate or a price.
 *
 * Units:
 *   placement  one video in which a brand is a disclosed sponsor
 *   booking    a run of placements of one brand on one channel with no gap longer than
 *              `packageGapDays` (a multi-video package counts once, not as its own repeats)
 *   renewal    a booking followed by another booking of the same brand on the same channel
 *              within `renewalWindowDays` of its last placement
 *   eligible   a booking whose renewal window has fully elapsed by `asOf`, or that renewed.
 *              A booking still inside its window is censored and never counted as a lapse.
 *
 * Brand mix is controlled for with a leave-one-channel-out baseline: some brands renew almost
 * everywhere (always-on budgets), so a channel is compared with how the same brands behave on
 * the other channels in the corpus, not with a global average.
 */
import { betaQuantile, median } from "../statistics";
import { buildBrandIndex, detectSponsors, type DetectedSponsor, type OfferMechanic, type SponsorBrand, type SponsorVideo } from "./detect";

export const SPONSORSHIP_ENGINE_VERSION = "kyn-repeat-sponsorship-1.0.0";

export interface SponsorshipParameters {
  /** Observation end (ISO). The engine never reads the clock. */
  asOf: string;
  packageGapDays: number;
  renewalWindowDays: number;
  /** A brand line found verbatim in at least this share of a channel's videos is a standing template. */
  boilerplateShare: number;
  boilerplateMinVideos: number;
  /** Prior strength (in bookings) pulling a brand's baseline towards the corpus rate. */
  baselinePriorStrength: number;
  /** Prior strength (in expected renewals) pulling a retention index towards 1. */
  indexPriorStrength: number;
  /** Prior strength (in bookings) pulling a segment's rate towards the group rate. */
  segmentPriorStrength: number;
  /** Fewer eligible bookings than this in a segment (or in the rest) → "insufficient". */
  minSegmentBookings: number;
  /** P(segment > rest) at or above this → "above"; at or below 1 − this → "below". */
  decisionProbability: number;
}

export const DEFAULT_SPONSORSHIP_PARAMETERS: Omit<SponsorshipParameters, "asOf"> = {
  packageGapDays: 45,
  renewalWindowDays: 180,
  boilerplateShare: 0.5,
  boilerplateMinVideos: 4,
  baselinePriorStrength: 5,
  indexPriorStrength: 2,
  segmentPriorStrength: 4,
  minSegmentBookings: 3,
  decisionProbability: 0.8,
};

export interface SponsorshipChannel {
  id: string;
  name?: string;
  niche: string | null;
  videos: SponsorVideo[];
}

/** A deal the user recorded themselves (fee and delivered views). The only source of money figures. */
export interface FeeAnchor {
  channelId: string;
  feeMinor: number;
  currency: string;
  views: number;
  label: string;
}

export interface Placement {
  channelId: string;
  videoId: string;
  brandId: string;
  publishedAt: string;
  views: number | null;
  format: string | null;
  topic: string | null;
  offers: OfferMechanic[];
  discountPct: number | null;
  evidence: DetectedSponsor["evidence"];
}

export interface Booking {
  channelId: string;
  brandId: string;
  start: string;
  end: string;
  placements: number;
  /** true = renewed, false = lapsed, null = censored (window still open). */
  renewed: boolean | null;
  vertical: string | null;
  offer: "discount_or_code" | "free_trial" | "no_offer";
  discountPct: number | null;
  priceMinor: number | null;
  priceCurrency: string | null;
  format: string | null;
  topic: string | null;
  quarter: string;
}

export type SegmentSignal = "above" | "below" | "similar" | "insufficient";

export interface Segment {
  key: string;
  /** All bookings in the segment, censored included. */
  bookings: number;
  eligible: number;
  renewals: number;
  rawRate: number | null;
  /** Rate shrunk towards the group's rate (segmentPriorStrength). */
  posteriorMean: number | null;
  interval80: [number, number] | null;
  /** P(this segment's renewal rate > the rest's), normal approximation to two Beta posteriors. */
  pAboveRest: number | null;
  signal: SegmentSignal;
}

export interface SegmentReport {
  eligible: number;
  renewals: number;
  baseRate: number | null;
  segments: Segment[];
}

export interface AudienceAssumptions {
  categoryInterests: SegmentReport & { summary: string };
  priceSensitivity: {
    byOffer: SegmentReport;
    byListedPrice: SegmentReport | null;
    discountDepth: { renewedMedianPct: number | null; lapsedMedianPct: number | null; renewed: number; lapsed: number };
    conclusion: "price_sensitive" | "price_tolerant" | "no_clear_signal" | "insufficient_data";
    summary: string;
  };
  seasonality: {
    byQuarter: SegmentReport;
    /** Months in which renewing brands came back (budget timing). */
    returnMonths: Array<{ month: number; renewals: number }>;
    summary: string;
  };
  videoType: { byFormat: SegmentReport; byTopic: SegmentReport; summary: string };
}

export interface CpmEstimate {
  status: "observed" | "unavailable";
  reason: string;
  byCurrency: Array<{ currency: string; medianCpmMinor: number; deals: number; labels: string[] }>;
}

export interface BrandSummary {
  brandId: string;
  brandName: string;
  inCatalog: boolean;
  vertical: string | null;
  placements: number;
  bookings: number;
  renewals: number;
  eligible: number;
  firstSeen: string;
  lastSeen: string;
  medianGapDays: number | null;
}

export interface RetentionSummary {
  bookings: number;
  eligible: number;
  censored: number;
  renewals: number;
  rawRate: number | null;
  /** Renewals expected if each brand renewed here as often as it does on the other channels. */
  expectedRenewals: number | null;
  /** (renewals + a) / (expected + a). 1 = the same brands renew here as often as elsewhere. */
  index: number | null;
  indexStatus: "available" | "no_cross_channel_baseline" | "no_eligible_bookings";
}

export interface ChannelSignals {
  channelId: string;
  name: string | null;
  niche: string | null;
  videos: number;
  datedVideos: number;
  sponsoredVideos: number;
  /** Share of dated videos with at least one disclosed sponsor. */
  sponsorDensity: number | null;
  distinctBrands: number;
  /** Brands booked more than once (the frequency metric). */
  repeatBrands: number;
  repeatBrandShare: number | null;
  placements: number;
  standingPartnerships: Array<{ brandId: string; brandName: string; videos: number; firstSeen: string; lastSeen: string }>;
  brands: BrandSummary[];
  retention: RetentionSummary;
  audience: AudienceAssumptions;
  cpm: CpmEstimate;
  limitations: string[];
}

export interface NicheSignals {
  niche: string;
  channels: number;
  channelsWithBaseline: number;
  retention: RetentionSummary;
  audience: AudienceAssumptions;
  cpm: CpmEstimate;
}

export interface SponsorshipReport {
  engineVersion: string;
  parameters: SponsorshipParameters;
  channels: ChannelSignals[];
  niches: NicheSignals[];
  /** Detected placements, for audit (evidence lines included). */
  placements: Placement[];
  bookings: Booking[];
  method: string[];
  limitations: string[];
}

const DAY = 86_400_000;
/** Share of uploads within its span that a line must appear in to count as a template. */
const TEMPLATE_COVERAGE = 0.9;
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY;
const round = (x: number, dp = 4) => Math.round(x * 10 ** dp) / 10 ** dp;

/* ------------------------------ statistics ------------------------------ */

function normalCdf(z: number): number {
  // Abramowitz & Stegun 7.1.26; absolute error < 1.5e-7.
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** P(θ₁ > θ₂) for θᵢ ~ Beta(1 + kᵢ, 1 + nᵢ − kᵢ), via the normal approximation to the difference. */
function pGreater(k1: number, n1: number, k2: number, n2: number): number {
  const a1 = 1 + k1, b1 = 1 + n1 - k1, a2 = 1 + k2, b2 = 1 + n2 - k2;
  const m1 = a1 / (a1 + b1), m2 = a2 / (a2 + b2);
  const v1 = (a1 * b1) / ((a1 + b1) ** 2 * (a1 + b1 + 1));
  const v2 = (a2 * b2) / ((a2 + b2) ** 2 * (a2 + b2 + 1));
  return normalCdf((m1 - m2) / Math.sqrt(v1 + v2));
}

function segmentReport(bookings: Booking[], keyOf: (b: Booking) => string | null, p: SponsorshipParameters): SegmentReport {
  const keyed = bookings.map((b) => [keyOf(b), b] as const).filter((x): x is readonly [string, Booking] => x[0] !== null);
  const eligibleAll = keyed.filter(([, b]) => b.renewed !== null);
  const N = eligibleAll.length;
  const K = eligibleAll.filter(([, b]) => b.renewed).length;
  // The group rate with a uniform prior: never exactly 0 or 1, so the segment prior is proper.
  const p0 = (K + 1) / (N + 2);
  const m = p.segmentPriorStrength;
  const groups = new Map<string, Booking[]>();
  for (const [k, b] of keyed) {
    const list = groups.get(k);
    if (list) list.push(b);
    else groups.set(k, [b]);
  }
  const segments: Segment[] = [...groups.entries()].map(([key, list]) => {
    const el = list.filter((b) => b.renewed !== null);
    const n = el.length;
    const k = el.filter((b) => b.renewed).length;
    const enough = n >= p.minSegmentBookings && N - n >= p.minSegmentBookings;
    const a = m * p0 + k, bb = m * (1 - p0) + n - k;
    const pAbove = enough ? pGreater(k, n, K - k, N - n) : null;
    return {
      key,
      bookings: list.length,
      eligible: n,
      renewals: k,
      rawRate: n ? round(k / n) : null,
      posteriorMean: n ? round(a / (a + bb)) : null,
      interval80: n ? [round(betaQuantile(0.1, a, bb)), round(betaQuantile(0.9, a, bb))] : null,
      pAboveRest: pAbove === null ? null : round(pAbove, 3),
      signal: pAbove === null ? "insufficient" : pAbove >= p.decisionProbability ? "above" : pAbove <= 1 - p.decisionProbability ? "below" : "similar",
    };
  });
  segments.sort((x, y) => (y.posteriorMean ?? -1) - (x.posteriorMean ?? -1) || y.bookings - x.bookings || x.key.localeCompare(y.key));
  return { eligible: N, renewals: K, baseRate: N ? round(K / N) : null, segments };
}

/* ------------------------------ assumptions ------------------------------ */

const listKeys = (r: SegmentReport, s: SegmentSignal) => r.segments.filter((x) => x.signal === s).map((x) => x.key.replace(/_/g, " "));

function sentence(r: SegmentReport, what: string, unit: string): string {
  if (r.eligible === 0) return `No booking has finished its renewal window yet, so nothing can be said about ${what}.`;
  const above = listKeys(r, "above");
  const below = listKeys(r, "below");
  const parts: string[] = [];
  if (above.length) parts.push(`${unit} in ${above.join(", ")} were renewed more often than the rest`);
  if (below.length) parts.push(`${unit} in ${below.join(", ")} less often`);
  if (!parts.length) return `No ${what} stands out yet (${r.eligible} eligible bookings, ${r.renewals} renewed).`;
  return `${parts.join("; ")} (${r.eligible} eligible bookings, ${r.renewals} renewed).`;
}

function audienceAssumptions(bookings: Booking[], p: SponsorshipParameters): AudienceAssumptions {
  const categories = segmentReport(bookings, (b) => b.vertical ?? "uncatalogued", p);

  const byOffer = segmentReport(bookings, (b) => b.offer, p);
  // Listed-price bands are relative to the median listed price within each currency in this set.
  const priced = bookings.filter((b) => b.priceMinor != null && b.priceCurrency);
  const medByCur = new Map<string, number>();
  for (const cur of new Set(priced.map((b) => b.priceCurrency!))) medByCur.set(cur, median(priced.filter((b) => b.priceCurrency === cur).map((b) => b.priceMinor!)));
  const byListedPrice = priced.length
    ? segmentReport(bookings, (b) => (b.priceMinor == null || !b.priceCurrency ? null : b.priceMinor < medByCur.get(b.priceCurrency)! ? "below_median_price" : "at_or_above_median_price"), p)
    : null;
  const renewedPct = bookings.filter((b) => b.renewed === true && b.discountPct != null).map((b) => b.discountPct!);
  const lapsedPct = bookings.filter((b) => b.renewed === false && b.discountPct != null).map((b) => b.discountPct!);
  const sig = (r: SegmentReport | null, key: string) => r?.segments.find((s) => s.key === key)?.signal ?? "insufficient";
  const discount = sig(byOffer, "discount_or_code");
  const noOffer = sig(byOffer, "no_offer");
  const cheap = sig(byListedPrice, "below_median_price");
  const dear = sig(byListedPrice, "at_or_above_median_price");
  const sensitive = discount === "above" || noOffer === "below" || cheap === "above" || dear === "below";
  const tolerant = noOffer === "above" || discount === "below" || dear === "above" || cheap === "below";
  const allInsufficient = [...byOffer.segments, ...(byListedPrice?.segments ?? [])].every((s) => s.signal === "insufficient");
  const conclusion: AudienceAssumptions["priceSensitivity"]["conclusion"] = allInsufficient
    ? "insufficient_data"
    : sensitive && !tolerant
      ? "price_sensitive"
      : tolerant && !sensitive
        ? "price_tolerant"
        : "no_clear_signal";
  const priceSummary = {
    price_sensitive: "Brands that led with a discount, a code or a lower price came back more often: the audience appears to respond to price.",
    price_tolerant: "Brands that did not lead with a discount, or sold at higher listed prices, came back more often: the audience appears tolerant of price.",
    no_clear_signal: "Renewals do not differ clearly between discount-led and full-price placements.",
    insufficient_data: "Too few finished bookings per offer type to compare.",
  }[conclusion];

  const byQuarter = segmentReport(bookings, (b) => b.quarter, p);
  const returns = new Map<number, number>();
  const byPair = new Map<string, Booking[]>();
  for (const b of bookings) {
    const key = `${b.channelId}|${b.brandId}`;
    const list = byPair.get(key);
    if (list) list.push(b);
    else byPair.set(key, [b]);
  }
  for (const list of byPair.values()) for (let i = 1; i < list.length; i++) if (list[i - 1]!.renewed) {
    const mo = new Date(list[i]!.start).getUTCMonth() + 1;
    returns.set(mo, (returns.get(mo) ?? 0) + 1);
  }

  const byFormat = segmentReport(bookings, (b) => b.format ?? "unclassified", p);
  const byTopic = segmentReport(bookings, (b) => b.topic ?? "unclassified", p);

  return {
    categoryInterests: { ...categories, summary: sentence(categories, "product category", "Sponsors") },
    priceSensitivity: {
      byOffer,
      byListedPrice,
      discountDepth: { renewedMedianPct: renewedPct.length ? median(renewedPct) : null, lapsedMedianPct: lapsedPct.length ? median(lapsedPct) : null, renewed: renewedPct.length, lapsed: lapsedPct.length },
      conclusion,
      summary: priceSummary,
    },
    seasonality: {
      byQuarter,
      returnMonths: [...returns.entries()].sort((a, b) => a[0] - b[0]).map(([month, renewals]) => ({ month, renewals })),
      summary: `${sentence(byQuarter, "quarter", "Placements aired")} Air dates are not conversion dates.`,
    },
    videoType: {
      byFormat,
      byTopic,
      summary: [sentence(byFormat, "video format", "Placements"), sentence(byTopic, "topic", "Placements")].join(" "),
    },
  };
}

/* ------------------------------ retention ------------------------------ */

function retention(own: Booking[], others: Booking[], p: SponsorshipParameters): RetentionSummary {
  const el = own.filter((b) => b.renewed !== null);
  const k = el.filter((b) => b.renewed).length;
  const base: RetentionSummary = { bookings: own.length, eligible: el.length, censored: own.length - el.length, renewals: k, rawRate: el.length ? round(k / el.length) : null, expectedRenewals: null, index: null, indexStatus: "available" };
  if (!el.length) return { ...base, indexStatus: "no_eligible_bookings" };
  const oel = others.filter((b) => b.renewed !== null);
  if (!oel.length) return { ...base, indexStatus: "no_cross_channel_baseline" };
  const pAll = (oel.filter((b) => b.renewed).length + 1) / (oel.length + 2);
  const byBrand = new Map<string, { k: number; n: number }>();
  for (const b of oel) {
    const c = byBrand.get(b.brandId) ?? { k: 0, n: 0 };
    c.n++;
    if (b.renewed) c.k++;
    byBrand.set(b.brandId, c);
  }
  const m = p.baselinePriorStrength;
  let expected = 0;
  for (const b of el) {
    const c = byBrand.get(b.brandId) ?? { k: 0, n: 0 };
    expected += (m * pAll + c.k) / (m + c.n);
  }
  const a = p.indexPriorStrength;
  return { ...base, expectedRenewals: round(expected, 2), index: round((k + a) / (expected + a), 3) };
}

function cpmFrom(anchors: FeeAnchor[]): CpmEstimate {
  const usable = anchors.filter((a) => a.views > 0 && a.feeMinor > 0);
  if (!usable.length)
    return {
      status: "unavailable",
      reason: "Renewals show which brands came back, not what they paid. A CPM in money needs fees from your own recorded deals (a campaign with a guaranteed fee and its delivered views).",
      byCurrency: [],
    };
  const byCur = new Map<string, FeeAnchor[]>();
  for (const a of usable) byCur.set(a.currency, [...(byCur.get(a.currency) ?? []), a]);
  return {
    status: "observed",
    reason: "Fee ÷ delivered views × 1,000 from your own recorded deals. Not inferred from renewals.",
    byCurrency: [...byCur.entries()].map(([currency, list]) => ({ currency, medianCpmMinor: Math.round(median(list.map((a) => (a.feeMinor / a.views) * 1000))), deals: list.length, labels: list.map((a) => a.label) })),
  };
}

/* ------------------------------ pipeline ------------------------------ */

const OFFER_ORDER = (offers: Set<OfferMechanic>): Booking["offer"] =>
  offers.has("discount") || offers.has("promo_code") || offers.has("free_gift") ? "discount_or_code" : offers.has("free_trial") ? "free_trial" : "no_offer";

export function analyzeSponsorships(
  channels: SponsorshipChannel[],
  brands: SponsorBrand[],
  params: Partial<SponsorshipParameters> & { asOf: string },
  anchors: FeeAnchor[] = [],
): SponsorshipReport {
  const p: SponsorshipParameters = { ...DEFAULT_SPONSORSHIP_PARAMETERS, ...params };
  const index = buildBrandIndex(brands);
  const brandById = new Map(brands.map((b) => [b.id, b]));
  const asOfMs = Date.parse(p.asOf);

  const placements: Placement[] = [];
  const bookings: Booking[] = [];
  const perChannel = new Map<string, Omit<ChannelSignals, "retention" | "audience" | "cpm" | "niche" | "limitations"> & { ownBookings: Booking[] }>();
  const names = new Map<string, string>();

  for (const ch of channels) {
    const dated = ch.videos.filter((v) => v.publishedAt && !Number.isNaN(Date.parse(v.publishedAt)) && Date.parse(v.publishedAt) <= asOfMs);
    const detected = dated.map((v) => ({ v, d: detectSponsors(v, index) }));

    // Standing templates: the same brand line in most of the channel's videos is a link block, not a booking.
    // A sponsor read comes and goes; a template is in nearly every upload across its span.
    const lineDates = new Map<string, string[]>();
    for (const { v, d } of detected)
      for (const s of d)
        for (const k of new Set(s.lineKeys)) {
          const key = `${s.brandId}|${k}`;
          const list = lineDates.get(key);
          if (list) list.push(v.publishedAt!);
          else lineDates.set(key, [v.publishedAt!]);
        }
    const allDates = dated.map((v) => v.publishedAt!).sort();
    /** Uploads dated within [first, last], by binary search over the sorted dates. */
    const lowerBound = (x: string) => {
      let lo = 0, hi = allDates.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (allDates[mid]! < x) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    const upperBound = (x: string) => {
      let lo = 0, hi = allDates.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (allDates[mid]! <= x) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    const threshold = Math.max(p.boilerplateMinVideos, p.boilerplateShare * dated.length);
    const standingCache = new Map<string, boolean>();
    const isStanding = (key: string) => {
      let r = standingCache.get(key);
      if (r === undefined) {
        const ds = lineDates.get(key) ?? [];
        if (ds.length < threshold) r = false;
        else {
          const first = ds.reduce((a, b) => (a < b ? a : b));
          const last = ds.reduce((a, b) => (a > b ? a : b));
          r = ds.length >= TEMPLATE_COVERAGE * (upperBound(last) - lowerBound(first));
        }
        standingCache.set(key, r);
      }
      return r;
    };
    const standing = new Map<string, { brandName: string; dates: string[] }>();

    const chPlacements: Placement[] = [];
    for (const { v, d } of detected) {
      for (const s of d) {
        names.set(s.brandId, s.brandName);
        const isTemplate = s.lineKeys.every((k) => isStanding(`${s.brandId}|${k}`));
        if (isTemplate) {
          const st = standing.get(s.brandId) ?? { brandName: s.brandName, dates: [] };
          st.dates.push(v.publishedAt!);
          standing.set(s.brandId, st);
          continue;
        }
        chPlacements.push({ channelId: ch.id, videoId: v.id, brandId: s.brandId, publishedAt: v.publishedAt!, views: v.views ?? null, format: v.format ?? null, topic: v.topic ?? null, offers: s.offers, discountPct: s.discountPct, evidence: s.evidence });
      }
    }
    placements.push(...chPlacements);

    const byBrand = new Map<string, Placement[]>();
    for (const pl of chPlacements) {
      const list = byBrand.get(pl.brandId);
      if (list) list.push(pl);
      else byBrand.set(pl.brandId, [pl]);
    }
    const ownBookings: Booking[] = [];
    const brandSummaries: BrandSummary[] = [];
    for (const [brandId, list] of byBrand) {
      list.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt) || a.videoId.localeCompare(b.videoId));
      const runs: Placement[][] = [];
      for (const pl of list) {
        const last = runs[runs.length - 1];
        if (last && days(last[last.length - 1]!.publishedAt, pl.publishedAt) <= p.packageGapDays) last.push(pl);
        else runs.push([pl]);
      }
      const brand = brandById.get(brandId);
      const bs: Booking[] = runs.map((run, i) => {
        const end = run[run.length - 1]!.publishedAt;
        const next = runs[i + 1];
        const renewed = next && days(end, next[0]!.publishedAt) <= p.renewalWindowDays ? true : days(end, p.asOf) >= p.renewalWindowDays ? false : null;
        const offers = new Set(run.flatMap((r) => r.offers));
        const pcts = run.map((r) => r.discountPct).filter((x): x is number => x !== null);
        const lastPl = run[run.length - 1]!;
        const d = new Date(end);
        return {
          channelId: ch.id,
          brandId,
          start: run[0]!.publishedAt,
          end,
          placements: run.length,
          renewed,
          vertical: brand?.vertical ?? null,
          offer: OFFER_ORDER(offers),
          discountPct: pcts.length ? Math.max(...pcts) : null,
          priceMinor: brand?.priceMinor ?? null,
          priceCurrency: brand?.priceCurrency ?? null,
          format: lastPl.format,
          topic: lastPl.topic,
          quarter: `Q${Math.floor(d.getUTCMonth() / 3) + 1}`,
        };
      });
      ownBookings.push(...bs);
      const gaps = runs.slice(1).map((r, i) => days(runs[i]![runs[i]!.length - 1]!.publishedAt, r[0]!.publishedAt));
      const el = bs.filter((b) => b.renewed !== null);
      brandSummaries.push({
        brandId,
        brandName: names.get(brandId) ?? brandId,
        inCatalog: brandById.has(brandId),
        vertical: brand?.vertical ?? null,
        placements: list.length,
        bookings: bs.length,
        renewals: el.filter((b) => b.renewed).length,
        eligible: el.length,
        firstSeen: list[0]!.publishedAt,
        lastSeen: list[list.length - 1]!.publishedAt,
        medianGapDays: gaps.length ? Math.round(median(gaps)) : null,
      });
    }
    brandSummaries.sort((a, b) => b.bookings - a.bookings || b.placements - a.placements || a.brandName.localeCompare(b.brandName));
    bookings.push(...ownBookings);
    const sponsoredVideos = new Set(chPlacements.map((x) => x.videoId)).size;
    const repeat = brandSummaries.filter((b) => b.bookings > 1).length;
    perChannel.set(ch.id, {
      channelId: ch.id,
      name: ch.name ?? null,
      videos: ch.videos.length,
      datedVideos: dated.length,
      sponsoredVideos,
      sponsorDensity: dated.length ? round(sponsoredVideos / dated.length) : null,
      distinctBrands: brandSummaries.length,
      repeatBrands: repeat,
      repeatBrandShare: brandSummaries.length ? round(repeat / brandSummaries.length) : null,
      placements: chPlacements.length,
      standingPartnerships: [...standing.entries()].map(([brandId, s]) => ({ brandId, brandName: s.brandName, videos: s.dates.length, firstSeen: s.dates.reduce((a, b) => (a < b ? a : b)), lastSeen: s.dates.reduce((a, b) => (a > b ? a : b)) })),
      brands: brandSummaries,
      ownBookings,
    });
  }

  const channelOut: ChannelSignals[] = channels.map((ch) => {
    const c = perChannel.get(ch.id)!;
    const others = bookings.filter((b) => b.channelId !== ch.id);
    const ret = retention(c.ownBookings, others, p);
    const lim: string[] = [];
    if (c.datedVideos < c.videos) lim.push(`${c.videos - c.datedVideos} videos have no usable publish date and were skipped.`);
    if (ret.censored) lim.push(`${ret.censored} of ${ret.bookings} bookings are still inside their ${p.renewalWindowDays}-day renewal window and are not counted either way.`);
    if (ret.indexStatus === "no_cross_channel_baseline") lim.push("No other channel in this set shares eligible bookings, so the retention index (brand-adjusted) is unavailable; only the raw renewal rate is shown.");
    if (c.standingPartnerships.length) lim.push(`${c.standingPartnerships.length} brand link blocks repeat in most videos and are treated as standing links, not bookings.`);
    const { ownBookings, ...rest } = c;
    return { ...rest, niche: ch.niche, retention: ret, audience: audienceAssumptions(ownBookings, p), cpm: cpmFrom(anchors.filter((a) => a.channelId === ch.id)), limitations: lim };
  });

  const nicheKeys = [...new Set(channels.map((c) => c.niche ?? "unclassified"))].sort();
  const niches: NicheSignals[] = nicheKeys.map((niche) => {
    const ids = new Set(channels.filter((c) => (c.niche ?? "unclassified") === niche).map((c) => c.id));
    const own = bookings.filter((b) => ids.has(b.channelId));
    const withBaseline = channelOut.filter((c) => ids.has(c.channelId) && c.retention.index !== null);
    const pooled = retention(own, [], p);
    const exp = withBaseline.reduce((s, c) => s + (c.retention.expectedRenewals ?? 0), 0);
    const ren = withBaseline.reduce((s, c) => s + c.retention.renewals, 0);
    const a = p.indexPriorStrength;
    return {
      niche,
      channels: ids.size,
      channelsWithBaseline: withBaseline.length,
      retention: withBaseline.length
        ? { ...pooled, expectedRenewals: round(exp, 2), index: round((ren + a) / (exp + a), 3), indexStatus: "available" }
        : { ...pooled, indexStatus: pooled.eligible ? "no_cross_channel_baseline" : "no_eligible_bookings" },
      audience: audienceAssumptions(own, p),
      cpm: cpmFrom(anchors.filter((x) => ids.has(x.channelId))),
    };
  });

  return {
    engineVersion: SPONSORSHIP_ENGINE_VERSION,
    parameters: p,
    channels: channelOut,
    niches,
    placements,
    bookings,
    method: [
      "A brand is a sponsor of a video only when a line naming it (name, alias or website) also carries a disclosure or offer cue, or an explicit sponsor phrase names it.",
      `Placements of one brand on one channel no more than ${p.packageGapDays} days apart form one booking, so a multi-video package is not counted as repeats.`,
      `A booking is renewed when the same brand books the same channel again within ${p.renewalWindowDays} days; bookings whose window has not elapsed are censored, not lapses.`,
      "The retention index compares a channel's renewals with what the same brands do on the other channels in this set (leave-one-channel-out), so always-on brands do not inflate it.",
      "Segments are compared with P(segment's renewal rate > the rest's) from Beta posteriors (normal approximation). Rates shown are shrunk towards the group rate.",
    ],
    limitations: [
      "Renewal is a proxy for satisfaction, not a measured conversion. Brands also renew for reasons unrelated to results: pre-booked packages, always-on budgets, or affiliate deals that cost nothing to keep.",
      "Only disclosed sponsorships are visible. Undisclosed or verbal-only reads are missed.",
      "No CPM is inferred from renewals. Money figures come only from fees you recorded yourself.",
      "These are assumptions about the audience for planning and pitching. They never set a forecast's conversion rate.",
    ],
  };
}
