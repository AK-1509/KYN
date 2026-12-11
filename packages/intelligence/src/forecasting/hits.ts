import { NICHE_VERTICAL_AFFINITY, type ContentNiche, type Placement } from "@kyn/shared";
import { quantile, median } from "../statistics";
import type { CreatorContext, CreatorVideo, StageResult } from "../types";

export interface HitsEstimate {
  expected: number;
  p25: number | null;
  p75: number | null;
  sampleSize: number;
  stage: StageResult;
  comparableIds: string[];
}

const MIN_COMPARABLE = 5;

/**
 * Parsed publish times, per video object. A hitlist recalculation forecasts every saved sponsor
 * against the same videos, and parsing each date again for every sponsor was most of the engine's
 * CPU time (Workers Free allows 10 ms a request). Weak keys: nothing outlives the request's data.
 */
const publishedMs = new WeakMap<CreatorVideo, number | null>();

function ageDays(v: CreatorVideo, now: Date): number | null {
  let t = publishedMs.get(v);
  if (t === undefined) {
    const parsed = v.publishedAt ? new Date(v.publishedAt).getTime() : NaN;
    t = Number.isFinite(parsed) ? parsed : null;
    publishedMs.set(v, t);
  }
  return t == null ? null : (now.getTime() - t) / 86_400_000;
}

/**
 * Expected content hits for one sponsored video (spec §9.1). Uses comparable historical
 * videos (same format family, mature enough, topic-matched when possible) rather than
 * averaging every upload.
 */
export function estimateHits(
  creator: CreatorContext,
  opts: { placement: Placement; windowDays: number; vertical?: string; override?: number | null; now?: Date },
): HitsEstimate {
  const now = opts.now ?? new Date();
  if (opts.override != null) {
    return {
      expected: opts.override,
      p25: null,
      p75: null,
      sampleSize: 0,
      comparableIds: [],
      stage: {
        key: "hits",
        label: "Content hits",
        rate: null,
        count: opts.override,
        evidence: "user_assumption",
        source: { kind: "assumption", label: "Your assumption for this forecast" },
        assumptions: [`You set expected hits to ${opts.override.toLocaleString("en-US")}.`],
        limitations: [],
        range: null,
      },
    };
  }

  const wantShort = opts.placement === "short";
  const withViews = creator.videos.filter((v) => v.views != null && (wantShort ? v.format === "short" : v.format !== "short"));
  // Mature: at least the measurement window old, and not older than ~1 year so evergreen
  // long-tail lifetime views do not dominate. Unknown dates are allowed with a caveat.
  const mature = withViews.filter((v) => {
    const a = ageDays(v, now);
    return a == null || (a >= opts.windowDays && a <= 400);
  });
  const pool = mature.length >= MIN_COMPARABLE ? mature : withViews;

  // Topic conditioning: prefer videos whose topic/niche is adjacent to the sponsor vertical.
  let topicPool = pool;
  let topicConditioned = false;
  if (opts.vertical) {
    const adjacentNiches = (Object.keys(NICHE_VERTICAL_AFFINITY) as ContentNiche[]).filter((n) =>
      NICHE_VERTICAL_AFFINITY[n].includes(opts.vertical!),
    );
    const matched = pool.filter((v) => v.niche && adjacentNiches.includes(v.niche as ContentNiche));
    if (matched.length >= MIN_COMPARABLE && matched.length < pool.length) {
      topicPool = matched;
      topicConditioned = true;
    }
  }

  const views = topicPool.map((v) => v.views as number);
  if (views.length >= MIN_COMPARABLE) {
    const med = median(views);
    const p25 = quantile(views, 0.25);
    const p75 = quantile(views, 0.75);
    const undated = topicPool.filter((v) => ageDays(v, now) == null).length;
    const limitations = [
      "Uses lifetime views of comparable videos as a proxy for views within the measurement window; older videos may overstate 30-day hits.",
      "Sponsored placements are assumed to be watched by the same audience as the host video; no integration-skip rate is applied.",
    ];
    if (undated > 0) limitations.push(`${undated} comparable video(s) have no publish date, so their maturity could not be checked.`);
    if (mature.length < MIN_COMPARABLE) limitations.push("Fewer than five videos are at least one measurement window old; newer videos were included.");
    return {
      expected: Math.round(med),
      p25: Math.round(p25),
      p75: Math.round(p75),
      sampleSize: views.length,
      comparableIds: topicPool.map((v) => v.id ?? v.title),
      stage: {
        key: "hits",
        label: "Content hits",
        rate: null,
        count: Math.round(med),
        evidence: "creator_observed",
        source: {
          kind: "creator_profile",
          label: `Median of ${views.length} comparable ${wantShort ? "short-form" : "long-form"} videos${topicConditioned ? " on related topics" : ""}`,
        },
        range: { low: Math.round(p25), high: Math.round(p75), basis: `Empirical interquartile range of ${views.length} comparable videos` },
        assumptions: [],
        limitations,
      },
    };
  }

  if (creator.stage === "new") return newChannelHits(creator, withViews.map((v) => v.views as number));

  return {
    expected: creator.medianViews,
    p25: null,
    p75: null,
    sampleSize: 0,
    comparableIds: [],
    stage: {
      key: "hits",
      label: "Content hits",
      rate: null,
      count: creator.medianViews,
      evidence: "creator_observed",
      source: { kind: "creator_profile", label: "Creator-reported median views per video" },
      range: null,
      assumptions: [],
      limitations: [
        "Fewer than five comparable videos with view counts were provided, so the creator-reported median is used without a supported range.",
      ],
    },
  };
}

/**
 * Hits for a new channel (Beta) with fewer than five videos to compare. The creator's expected views
 * per video are an assumption, never an observation; when the channel already has a few videos with
 * views, the lower of the expectation and their median is used, so a hopeful guess can't outrun
 * what the channel has actually done.
 */
function newChannelHits(creator: CreatorContext, observed: number[]): HitsEstimate {
  const expectation = creator.medianViews;
  const observedMedian = observed.length ? Math.round(median(observed)) : null;
  const capped = observedMedian != null && observedMedian < expectation;
  const expected = capped ? observedMedian : expectation;
  const assumptions = [`You expect about ${expectation.toLocaleString("en-US")} views per video.`];
  if (capped) assumptions.push(`Your ${observed.length} video(s) so far have a median of ${observedMedian.toLocaleString("en-US")} views, so that lower figure is used.`);
  return {
    expected,
    p25: null,
    p75: null,
    sampleSize: observed.length,
    comparableIds: [],
    stage: {
      key: "hits",
      label: "Content hits",
      rate: null,
      count: expected,
      evidence: "user_assumption",
      source: { kind: "assumption", label: capped ? "Median views of your first videos (new channel)" : "Your expected views per video (new channel)" },
      range: null,
      assumptions,
      limitations: [
        "New channel (Beta): fewer than five videos with view counts, so there's no history to estimate views from. Views on new channels vary widely from one video to the next.",
        "Estimates firm up automatically once you have five or more videos with view counts.",
      ],
    },
  };
}

/**
 * Eligible exposure proportion (spec §9.2): share of the audience located in markets where the
 * product is available. Demographic and retention filters are NOT multiplied in.
 */
export function estimateEligibility(
  creator: CreatorContext,
  targetMarkets: string[],
  override?: number | null,
): { value: number; stage: Omit<StageResult, "count"> } {
  if (override != null) {
    return {
      value: override,
      stage: {
        key: "qualified",
        label: "Qualified exposures",
        rate: override,
        evidence: "user_assumption",
        source: { kind: "assumption", label: "Your assumption for this forecast" },
        assumptions: [`You set the eligible exposure proportion to ${(override * 100).toFixed(1)}%.`],
        limitations: [],
        range: null,
      },
    };
  }
  const geo = Object.entries(creator.geography ?? {}).filter(([, v]) => v > 0);
  const markets = targetMarkets.map((m) => m.toUpperCase());
  const global = markets.length === 0 || markets.includes("GLOBAL") || markets.includes("WW");

  if (geo.length === 0) {
    return {
      value: 1,
      stage: {
        key: "qualified",
        label: "Qualified exposures",
        rate: 1,
        evidence: "user_assumption",
        source: { kind: "assumption", label: "Audience geography not provided" },
        assumptions: ["All exposures are assumed eligible because audience geography is unknown."],
        limitations: ["Add audience geography to account for markets where the product is unavailable."],
        range: null,
      },
    };
  }
  if (global) {
    return {
      value: 1,
      stage: {
        key: "qualified",
        label: "Qualified exposures",
        rate: 1,
        evidence: markets.length === 0 ? "user_assumption" : "creator_observed",
        source: {
          kind: markets.length === 0 ? "assumption" : "program_terms",
          label: markets.length === 0 ? "Sponsor markets unknown" : "Sponsor states global availability",
        },
        assumptions: markets.length === 0 ? ["The sponsor's target markets are unknown, so all exposures are treated as eligible."] : [],
        limitations: [],
        range: null,
      },
    };
  }
  const total = geo.reduce((s, [, v]) => s + v, 0);
  const eligible = geo.filter(([c]) => markets.includes(c.toUpperCase())).reduce((s, [, v]) => s + v, 0);
  const value = total > 0 ? Math.min(1, eligible / Math.max(1, total)) : 1;
  return {
    value,
    stage: {
      key: "qualified",
      label: "Qualified exposures",
      rate: value,
      evidence: "creator_observed",
      source: { kind: "creator_profile", label: `Audience share in ${markets.slice(0, 6).join(", ")}${markets.length > 6 ? "…" : ""}` },
      assumptions: total < 0.999 ? ["Views from unlisted countries are treated as ineligible."] : [],
      limitations: ["Eligibility uses country availability only; demographic fit is not multiplied in without supporting evidence."],
      range: null,
    },
  };
}
