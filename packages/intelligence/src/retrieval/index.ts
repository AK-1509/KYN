/**
 * Benchmark retrieval — spec §8.2. Each funnel transition is resolved independently using:
 *   0. Explicit creator override for this forecast (labeled "User assumption")
 *   1. Creator-specific performance with the same merchant   ┐ Beta-Binomial update
 *   2. Creator-specific performance with comparable products ┘ of the best external prior
 *   2b. Creator-specific performance in other categories, same conversion type: post-click stages
 *       only, and only when no merchant-observed evidence exists (it updates the benchmark prior)
 *   3. Merchant performance from comparable creator traffic
 *   4. Merchant-level affiliate performance
 *   5. Product vertical + acquisition-channel benchmarks
 *   6. Broader proxies (all-category / other channels)
 *   7. Creator default assumptions (e.g. scenario CTR) / fictional demo assumptions
 *   8. Unavailable
 */
import type { EvidenceLabel } from "@kyn/shared";
import { EVIDENCE_RANK } from "@kyn/shared";
import type { BenchmarkRecord, FunnelStage } from "../benchmarks";
import { CREATOR_CHANNELS } from "../benchmarks";
import { betaQuantile, posteriorMean, posteriorParams } from "../statistics";
import type { CreatorOutcome, SponsorContext, StageResult, StageSource } from "../types";

export interface RateResolution {
  rate: number | null;
  evidence: EvidenceLabel;
  source: StageSource;
  bayes: StageResult["bayes"];
  range: StageResult["range"];
  assumptions: string[];
  limitations: string[];
  benchmarkIds: string[];
}

export interface ResolveInput {
  stage: FunnelStage;
  sponsor: SponsorContext;
  benchmarks: BenchmarkRecord[];
  outcomes: CreatorOutcome[];
  /** Explicit override set by the creator for this forecast. */
  override?: number | null;
  /** Default creator-level assumption (e.g. scenario CTR from profile). */
  defaultAssumption?: { value: number; label: string } | null;
  /** Prior strength m. */
  priorStrength: number;
  geography?: string[];
  platform?: string;
}

const STAGE_LABELS: Partial<Record<FunnelStage, string>> = {
  exposure_to_click: "outbound CTR",
  click_to_purchase: "click-to-sale conversion rate",
  click_to_lead: "click-to-lead conversion rate",
  click_to_trial: "click-to-trial conversion rate",
  trial_to_paid: "trial-to-paid conversion rate",
  lead_to_sale: "lead-to-sale conversion rate",
  click_to_install: "click-to-install rate",
  install_to_qualified: "install qualification rate",
  approval_rate: "approval rate",
};

/** Extract (k, n) counts for a stage from a creator outcome. */
function countsFor(stage: FunnelStage, o: CreatorOutcome): { k: number; n: number } | null {
  switch (stage) {
    case "exposure_to_click":
      return o.hits != null && o.clicks != null && o.hits > 0 && o.clicks <= o.hits ? { k: o.clicks, n: o.hits } : null;
    case "click_to_purchase":
    case "click_to_lead":
    case "click_to_trial":
    case "click_to_install":
      return o.clicks != null && o.conversions != null && o.clicks > 0 && o.conversions <= o.clicks
        ? { k: o.conversions, n: o.clicks }
        : null;
    case "trial_to_paid":
    case "install_to_qualified":
    case "lead_to_sale":
      return o.conversions != null && o.secondaryConversions != null && o.conversions > 0 && o.secondaryConversions <= o.conversions
        ? { k: o.secondaryConversions, n: o.conversions }
        : null;
    case "approval_rate": {
      const base = o.secondaryConversions ?? o.conversions;
      return base != null && o.approved != null && base > 0 && o.approved <= base ? { k: o.approved, n: base } : null;
    }
    default:
      return null;
  }
}

function familyForStage(stage: FunnelStage): string | null {
  switch (stage) {
    case "click_to_purchase":
      return "sales";
    case "click_to_lead":
      return "leads";
    case "click_to_trial":
    case "trial_to_paid":
      return "subscriptions";
    case "click_to_install":
    case "install_to_qualified":
      return "installs";
    default:
      return null;
  }
}

/** Specificity score for tie-breaking among benchmarks of the same tier. */
function specificity(b: BenchmarkRecord, input: ResolveInput): number {
  let s = 0;
  if (b.platform && input.platform && b.platform === input.platform) s += 4;
  if (b.geography && input.geography?.includes(b.geography)) s += 2;
  if (b.denominator != null) s += 1;
  return s;
}

function pickBest(cands: BenchmarkRecord[], input: ResolveInput): BenchmarkRecord | null {
  if (cands.length === 0) return null;
  return [...cands].sort((a, b) => {
    const d = specificity(b, input) - specificity(a, input);
    if (d !== 0) return d;
    return (b.denominator ?? 0) - (a.denominator ?? 0);
  })[0]!;
}

function benchmarkSource(b: BenchmarkRecord): StageSource {
  return {
    kind: "benchmark",
    label: b.source,
    url: b.sourceUrl,
    benchmarkId: b.id,
    numerator: b.numerator,
    denominator: b.denominator,
    definition: b.conversionDefinition,
    license: b.license,
  };
}

function benchmarkRange(b: BenchmarkRecord): StageResult["range"] {
  const d = b.distribution;
  if (d && d.p25 != null && d.p75 != null) return { low: d.p25, high: d.p75, basis: `Reported interquartile range (${b.source})` };
  if (d && d.p10 != null && d.p90 != null) return { low: d.p10, high: d.p90, basis: `Reported 10th–90th percentile (${b.source})` };
  if (b.numerator != null && b.denominator != null && b.denominator > 0) {
    const a = b.numerator + 0.5;
    const bb = b.denominator - b.numerator + 0.5;
    return { low: betaQuantile(0.1, a, bb), high: betaQuantile(0.9, a, bb), basis: `80% Jeffreys interval on ${b.numerator}/${b.denominator} observed (${b.source})` };
  }
  return null;
}

/** Fictional per-program assumption for a stage, if the sponsor carries one. */
function fictionalAssumption(stage: FunnelStage, sponsor: SponsorContext): RateResolution | null {
  const fb = sponsor.fallbackAssumptions;
  const fbValue =
    stage === "exposure_to_click"
      ? fb?.ctr
      : stage === "approval_rate"
        ? fb?.approvalRate
        : stage === "trial_to_paid" || stage === "install_to_qualified" || stage === "lead_to_sale"
          ? fb?.secondaryCvr
          : fb?.cvr;
  if (fbValue == null) return null;
  return {
    rate: fbValue,
    evidence: "user_assumption",
    source: { kind: "assumption", label: fb?.label ?? "Workspace assumption" },
    bayes: null,
    range: null,
    assumptions: [`${STAGE_LABELS[stage] ?? stage} of ${(fbValue * 100).toFixed(2)}% is ${fb?.label ?? "a workspace assumption"}.`],
    limitations: [],
    benchmarkIds: [],
  };
}

/** External (non-creator) tiers 3–7. */
function resolveExternal(input: ResolveInput): RateResolution {
  const { stage, sponsor, benchmarks } = input;
  // A fictional sponsor's program carries its own complete set of fictional assumptions. Real
  // third-party benchmarks are never blended into a fictional sponsor (that would attach real
  // evidence labels to invented terms), so its assumption takes precedence over benchmark tiers and
  // its forecasts stay reproducible as the benchmark registry evolves. Creator campaign results
  // still update it as the Beta-Binomial prior (tiers 1–2 in resolveRate).
  if (sponsor.isFictional || sponsor.program?.isFictional) {
    const fictional = fictionalAssumption(stage, sponsor);
    if (fictional) return fictional;
  }
  const stageBms = benchmarks.filter((b) => b.funnelStage === stage && b.rate != null);
  const brand = sponsor.brandName.toLowerCase();
  const isMerchant = (b: BenchmarkRecord) => b.merchant != null && (b.merchant.toLowerCase() === brand || b.merchant.toLowerCase() === sponsor.id);

  const tiers: Array<{ cands: BenchmarkRecord[]; evidence: (b: BenchmarkRecord) => EvidenceLabel; note?: string }> = [
    { cands: stageBms.filter((b) => isMerchant(b) && CREATOR_CHANNELS.includes(b.acquisitionChannel)), evidence: () => "merchant_observed" },
    {
      cands: stageBms.filter((b) => isMerchant(b) && !CREATOR_CHANNELS.includes(b.acquisitionChannel)),
      evidence: () => "merchant_observed",
      note: "Merchant-level affiliate rates can include coupon, cashback and comparison-site traffic, which may convert differently from creator audiences.",
    },
    {
      cands: stageBms.filter((b) => !b.merchant && b.productVertical === sponsor.vertical && CREATOR_CHANNELS.includes(b.acquisitionChannel)),
      evidence: () => "comparable_benchmark",
    },
    {
      cands: stageBms.filter((b) => !b.merchant && b.productVertical === sponsor.vertical),
      evidence: (b) => (b.evidenceClass === "comparable_benchmark" && CREATOR_CHANNELS.includes(b.acquisitionChannel) ? "comparable_benchmark" : "broad_proxy"),
    },
    {
      cands: stageBms.filter((b) => !b.merchant && b.productVertical == null),
      evidence: (b) => (b.evidenceClass === "comparable_benchmark" && CREATOR_CHANNELS.includes(b.acquisitionChannel) ? "comparable_benchmark" : "broad_proxy"),
    },
  ];

  for (const t of tiers) {
    const best = pickBest(t.cands, input);
    if (best) {
      const limitations = [best.limitations];
      if (t.note) limitations.push(t.note);
      if (!CREATOR_CHANNELS.includes(best.acquisitionChannel))
        limitations.push(`Measured on ${best.acquisitionChannel.replace(/_/g, " ")} traffic, not creator audiences — used as a proxy.`);
      return {
        rate: best.rate,
        evidence: t.evidence(best),
        source: benchmarkSource(best),
        bayes: null,
        range: benchmarkRange(best),
        assumptions: [],
        limitations,
        benchmarkIds: [best.id],
      };
    }
  }

  const fallback = fictionalAssumption(stage, sponsor);
  if (fallback) return fallback;

  if (input.defaultAssumption) {
    return {
      rate: input.defaultAssumption.value,
      evidence: "user_assumption",
      source: { kind: "assumption", label: input.defaultAssumption.label },
      bayes: null,
      range: null,
      assumptions: [`${STAGE_LABELS[stage] ?? stage} of ${(input.defaultAssumption.value * 100).toFixed(2)}% comes from: ${input.defaultAssumption.label}.`],
      limitations: [],
      benchmarkIds: [],
    };
  }

  return {
    rate: null,
    evidence: "unavailable",
    source: { kind: "none", label: "No defensible benchmark or creator data" },
    bayes: null,
    range: null,
    assumptions: [],
    limitations: [`No defensible ${STAGE_LABELS[stage] ?? stage} is available. Add your own assumption or record campaign results.`],
    benchmarkIds: [],
  };
}

export function resolveRate(input: ResolveInput): RateResolution {
  const { stage, sponsor, outcomes, override, priorStrength } = input;

  if (override != null) {
    return {
      rate: override,
      evidence: "user_assumption",
      source: { kind: "assumption", label: "Your assumption for this forecast" },
      bayes: null,
      range: null,
      assumptions: [`You set the ${STAGE_LABELS[stage] ?? stage} to ${(override * 100).toFixed(2)}%.`],
      limitations: [],
      benchmarkIds: [],
    };
  }

  const external = resolveExternal(input);

  // Tiers 1–2: creator outcomes (mature only).
  const mature = outcomes.filter((o) => o.mature);
  const fam = familyForStage(stage);
  const sameMerchant = mature.filter((o) => o.sponsorId === sponsor.id && (fam == null || o.family === fam));
  // Comparability: for CTR the creator's audience/placement drives the rate, so all of the creator's
  // campaigns are comparable; for post-click stages require the same product vertical and family.
  const comparable =
    stage === "exposure_to_click"
      ? mature.filter((o) => o.sponsorId !== sponsor.id)
      : mature.filter((o) => o.sponsorId !== sponsor.id && o.vertical === sponsor.vertical && (fam == null || o.family === fam));

  // Tier 2b: the creator's own results for other products that convert the same way. The product
  // differs, so this never outranks the merchant's own observed rate, but it beats a generic
  // benchmark: it is this audience, this placement and this kind of conversion. A fictional demo
  // program's own assumptions play the merchant's part, so they are not overridden either.
  const merchantSpecific = EVIDENCE_RANK[external.evidence] <= EVIDENCE_RANK.merchant_observed || ((sponsor.isFictional || sponsor.program?.isFictional) && external.source.kind === "assumption");
  const otherCategories =
    stage === "exposure_to_click" || merchantSpecific
      ? []
      : mature.filter((o) => o.sponsorId !== sponsor.id && o.vertical !== sponsor.vertical && (fam == null || o.family === fam));

  for (const [group, tierLabel, caveat] of [
    [sameMerchant, `your campaigns with ${sponsor.brandName}`, null],
    [comparable, stage === "exposure_to_click" ? "your previous sponsored campaigns" : "your campaigns with comparable products", null],
    [
      otherCategories,
      fam ? "your campaigns in other product categories with the same conversion type" : "your campaigns in other product categories",
      "Your own results come from other product categories; this product may convert differently with your audience.",
    ],
  ] as const) {
    let k = 0;
    let n = 0;
    const ids: string[] = [];
    for (const o of group) {
      const c = countsFor(stage, o);
      if (c) {
        k += c.k;
        n += c.n;
        ids.push(o.campaignId);
      }
    }
    if (n <= 0) continue;

    const hasPrior = external.rate != null && external.rate > 0 && external.rate < 1;
    const p0 = hasPrior ? external.rate! : 0.5;
    const m = hasPrior ? priorStrength : 2; // Laplace smoothing when no external prior exists
    const posterior = posteriorMean(p0, m, k, n);
    const params = posteriorParams(p0, m, k, n);
    return {
      rate: posterior,
      evidence: "creator_observed",
      source: {
        kind: "creator_campaigns",
        label: `Observed in ${tierLabel}`,
        campaignIds: ids,
        numerator: k,
        denominator: n,
      },
      bayes: {
        p0,
        m,
        k,
        n,
        posterior,
        priorEvidence: hasPrior ? external.evidence : "unavailable",
        priorLabel: hasPrior ? external.source.label : "Uninformative Laplace prior (no external benchmark)",
      },
      range: {
        low: betaQuantile(0.1, params.alpha, params.beta),
        high: betaQuantile(0.9, params.alpha, params.beta),
        basis: "80% Beta posterior interval (depends on the assumed prior strength)",
      },
      assumptions: hasPrior
        ? [`Prior strength m = ${m} is an explicit modeling assumption, not the source dataset's sample size.`]
        : ["No external prior was available, so the observed rate is smoothed with a weak uniform prior."],
      limitations: [...(caveat ? [caveat] : []), ...(n < 500 ? [`Based on ${n.toLocaleString("en-US")} observed opportunities; estimates will move as more results arrive.`] : [])],
      benchmarkIds: external.benchmarkIds,
    };
  }

  return external;
}

export function weakestEvidence(labels: EvidenceLabel[]): EvidenceLabel {
  return labels.reduce<EvidenceLabel>((w, l) => (EVIDENCE_RANK[l] > EVIDENCE_RANK[w] ? l : w), "creator_observed");
}
