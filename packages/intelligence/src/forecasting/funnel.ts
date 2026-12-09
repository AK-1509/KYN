import {
  assumptionsSchema,
  CONVERSION_FAMILY_LABELS,
  familyOfEvent,
  funnelOfEvent,
  type Assumptions,
  type AssumptionsInput,
  type ConversionEvent,
  type ConversionFamily,
  type EvidenceLabel,
  type FunnelType,
} from "@kyn/shared";
import type { BenchmarkRecord, FunnelStage } from "../benchmarks";
import { resolveRate, weakestEvidence, type RateResolution } from "../retrieval";
import {
  ENGINE_VERSION,
  type CreatorContext,
  type CreatorOutcome,
  type Forecast,
  type ScenarioResult,
  type SponsorContext,
  type StageResult,
  type StageSource,
} from "../types";
import { estimateEligibility, estimateHits } from "./hits";

export interface ForecastInput {
  creator: CreatorContext;
  sponsor: SponsorContext;
  benchmarks: BenchmarkRecord[];
  outcomes?: CreatorOutcome[];
  assumptions?: AssumptionsInput | Partial<Assumptions>;
  now?: Date;
}

interface StagePlan {
  first: FunnelStage;
  firstLabel: string;
  second: FunnelStage | null;
  secondLabel: string | null;
  approvalLabel: string | null;
}

function planFor(family: ConversionFamily, event: ConversionEvent): StagePlan {
  switch (family) {
    case "leads":
      return event === "trial"
        ? { first: "click_to_trial", firstLabel: "Trials & sign-ups", second: null, secondLabel: null, approvalLabel: "Approved sign-ups" }
        : { first: "click_to_lead", firstLabel: "Leads", second: null, secondLabel: null, approvalLabel: "Qualified leads" };
    case "subscriptions":
      return { first: "click_to_trial", firstLabel: "Trials", second: "trial_to_paid", secondLabel: "Paid subscriptions", approvalLabel: "Approved subscriptions" };
    case "installs":
      return { first: "click_to_install", firstLabel: "Installs", second: "install_to_qualified", secondLabel: "Payable installs", approvalLabel: null };
    default:
      return { first: "click_to_purchase", firstLabel: "Sales", second: null, secondLabel: null, approvalLabel: "Approved sales" };
  }
}

/** Resolve the payout per payable conversion (spec §9.6). */
export function resolvePayout(
  sponsor: SponsorContext,
  a: Assumptions,
  benchmarks: BenchmarkRecord[],
): { payoutMinor: number | null; aovMinor: number | null; evidence: EvidenceLabel; source: StageSource; assumptions: string[]; limitations: string[]; benchmarkIds: string[] } {
  const p = sponsor.program;
  const currency = a.currency;
  const assumptions: string[] = [];
  const limitations: string[] = [];
  const benchmarkIds: string[] = [];
  if (p?.currency && p.currency !== currency && a.payoutPerConversionMinor == null && a.commissionPct == null) {
    limitations.push(`Program terms are in ${p.currency}; KYN does not convert currencies automatically, so earnings are shown as unavailable in ${currency}.`);
    return { payoutMinor: null, aovMinor: null, evidence: "unavailable", source: { kind: "none", label: "Currency mismatch" }, assumptions, limitations, benchmarkIds };
  }

  // Average order value for percentage commissions.
  let aovMinor: number | null = null;
  let aovEvidence: EvidenceLabel = "unavailable";
  let aovLabel = "";
  if (a.averageOrderValueMinor != null) {
    aovMinor = a.averageOrderValueMinor;
    aovEvidence = "user_assumption";
    aovLabel = "your order-value assumption";
  } else if (sponsor.priceMinMinor != null && (sponsor.priceCurrency ?? currency) === currency) {
    const hi = sponsor.priceMaxMinor ?? sponsor.priceMinMinor;
    aovMinor = Math.round((sponsor.priceMinMinor + hi) / 2);
    aovEvidence = "merchant_observed";
    aovLabel = "the midpoint of the merchant's listed prices";
    limitations.push("Listed prices are not observed basket values; discounts, bundles and multi-item orders change actual order value.");
  } else {
    const aovBm = benchmarks.find((b) => b.funnelStage === "average_order_value" && b.productVertical === sponsor.vertical && b.currency === currency && b.valueMinor != null);
    if (aovBm) {
      aovMinor = aovBm.valueMinor;
      aovEvidence = "broad_proxy";
      aovLabel = `${aovBm.source} average order value`;
      benchmarkIds.push(aovBm.id);
      limitations.push(aovBm.limitations);
    }
  }

  const pct = a.commissionPct ?? p?.commissionPct ?? null;
  const pctFromUser = a.commissionPct != null;

  if (a.payoutPerConversionMinor != null) {
    assumptions.push("Payout per conversion is your assumption.");
    return { payoutMinor: a.payoutPerConversionMinor, aovMinor, evidence: "user_assumption", source: { kind: "assumption", label: "Your payout assumption" }, assumptions, limitations, benchmarkIds };
  }
  if (!pctFromUser && p?.payoutPerConversionMinor != null) {
    return {
      payoutMinor: p.payoutPerConversionMinor,
      aovMinor,
      evidence: p.isFictional ? "user_assumption" : "merchant_observed",
      source: { kind: "program_terms", label: p.isFictional ? "Fictional demo program terms" : `Published ${p.name} terms`, url: p.termsSourceUrl },
      assumptions,
      limitations,
      benchmarkIds,
    };
  }
  if (pct != null) {
    if (aovMinor == null) {
      limitations.push("A percentage commission is known but no order value is available. Add an average order value to estimate earnings.");
      return { payoutMinor: null, aovMinor: null, evidence: "unavailable", source: { kind: "none", label: "Order value unknown" }, assumptions, limitations, benchmarkIds };
    }
    let payout = (aovMinor * pct) / 100;
    const recurring = p?.compensationModels.includes("recurring_percent") ?? false;
    if (recurring && a.recurringMonths > 1) {
      const r = a.monthlyRetention;
      if (r == null) {
        assumptions.push("Recurring commission horizon is limited to the first payment because no retention rate is set.");
      } else {
        let total = 0;
        for (let mth = 0; mth < a.recurringMonths; mth++) total += Math.pow(r, mth);
        payout *= total;
        assumptions.push(`Recurring commission over ${a.recurringMonths} months at ${(r * 100).toFixed(0)}% monthly retention (your assumption).`);
      }
    }
    const evidence: EvidenceLabel = pctFromUser || aovEvidence === "user_assumption" || p?.isFictional ? "user_assumption" : weakestEvidence(["merchant_observed", aovEvidence]);
    return {
      payoutMinor: Math.round(payout),
      aovMinor,
      evidence,
      source: {
        kind: pctFromUser ? "assumption" : "program_terms",
        label: `${pct}% commission × ${aovLabel}`,
        url: pctFromUser ? null : p?.termsSourceUrl ?? null,
      },
      assumptions,
      limitations,
      benchmarkIds,
    };
  }
  limitations.push("Commission terms are not publicly disclosed. Earnings are unavailable until you add the offered terms.");
  return { payoutMinor: null, aovMinor, evidence: "unavailable", source: { kind: "none", label: "Commission terms unknown" }, assumptions, limitations, benchmarkIds };
}

function stageFrom(key: StageResult["key"], label: string, r: RateResolution, count: number | null): StageResult {
  return {
    key,
    label,
    rate: r.rate,
    count,
    evidence: r.evidence,
    source: r.source,
    bayes: r.bayes,
    range: r.range,
    assumptions: r.assumptions,
    limitations: r.limitations,
  };
}

/** Computes payable conversions from hits and per-stage rates. Pure, used by sensitivity too. */
export function chainConversions(hits: number, eligible: number, rates: Array<number | null>): number | null {
  let v = hits * eligible;
  for (const r of rates) {
    if (r == null) return null;
    v *= r;
  }
  return v;
}

export function earnings(approved: number | null, payoutMinor: number | null, feeMinor: number, costsMinor: number): { gross: number | null; net: number | null } {
  if (approved == null) return { gross: null, net: null };
  if (payoutMinor == null) {
    if (feeMinor > 0) return { gross: feeMinor, net: feeMinor - costsMinor };
    return { gross: null, net: null };
  }
  const gross = feeMinor + approved * payoutMinor;
  return { gross, net: gross - costsMinor };
}

/**
 * Full funnel forecast for one creator × sponsor program under a standardized or
 * creator-modified hypothetical campaign.
 */
export function forecast(input: ForecastInput): Forecast {
  const a = assumptionsSchema.parse(input.assumptions ?? {});
  const { creator, sponsor, benchmarks } = input;
  const outcomes = input.outcomes ?? [];
  const event: ConversionEvent = sponsor.program?.conversionEvent ?? "purchase";
  const family = familyOfEvent(event);
  const plan = planFor(family, event);
  const hasFee = a.guaranteedFeeMinor > 0;
  const performancePay = (sponsor.program?.compensationModels ?? []).some((m) => !["flat_fee", "product_seeding", "unknown"].includes(m));
  let funnelType: FunnelType = funnelOfEvent(event);
  if (hasFee && (performancePay || a.commissionPct != null || a.payoutPerConversionMinor != null)) funnelType = "hybrid";
  else if (hasFee) funnelType = "fixed_fee";

  const geoCodes = Object.keys(creator.geography ?? {});
  const common = { sponsor, benchmarks, outcomes, priorStrength: a.priorStrength, geography: geoCodes, platform: creator.platform };

  // 1. Hits
  const hits = estimateHits(creator, { placement: a.placement, windowDays: a.windowDays, vertical: sponsor.vertical, override: a.expectedHits, now: input.now });
  // 2. Qualified exposures
  const elig = estimateEligibility(creator, sponsor.targetMarkets, a.eligibleExposure);
  const qualified = hits.expected * elig.value;
  // 3. Traffic
  const ctr = resolveRate({
    ...common,
    stage: "exposure_to_click",
    override: a.ctr,
    defaultAssumption: creator.scenarioCtr != null ? { value: creator.scenarioCtr, label: "your scenario CTR from your creator profile" } : null,
  });
  // 4. First post-click conversion
  const first = resolveRate({ ...common, stage: plan.first, override: a.cvr });
  // 5. Second stage (subscriptions / installs)
  const second = plan.second ? resolveRate({ ...common, stage: plan.second, override: a.secondaryCvr }) : null;
  // 6. Approval (not applied to install funnels, whose qualification stage already covers it)
  const approval = plan.approvalLabel
    ? resolveRate({
        ...common,
        stage: "approval_rate",
        override: a.approvalRate,
        defaultAssumption: { value: 1, label: "no reversal data — assumes every attributed conversion is approved; set your own approval rate" },
      })
    : null;

  const clicks = ctr.rate != null ? qualified * ctr.rate : null;
  const conv = clicks != null && first.rate != null ? clicks * first.rate : null;
  const secondCount = second ? (conv != null && second.rate != null ? conv * second.rate : null) : conv;
  const approved = approval ? (secondCount != null && approval.rate != null ? secondCount * approval.rate : null) : secondCount;

  const stages: StageResult[] = [
    hits.stage,
    { ...elig.stage, count: qualified },
    stageFrom("clicks", "Outbound clicks", ctr, clicks),
    stageFrom("conversions", plan.firstLabel, first, conv),
  ];
  if (second && plan.secondLabel) stages.push(stageFrom("secondary", plan.secondLabel, second, secondCount));
  if (approval && plan.approvalLabel) stages.push(stageFrom("approved", plan.approvalLabel, approval, approved));

  // Economics
  const pay = resolvePayout(sponsor, a, benchmarks);
  const fee = a.guaranteedFeeMinor;
  const costs = a.campaignCostsMinor;
  const { gross, net } = earnings(approved, pay.payoutMinor, fee, costs);
  const grossForFixed = funnelType === "fixed_fee" ? fee : gross;
  const netForFixed = funnelType === "fixed_fee" ? fee - costs : net;

  const epc = netForFixed != null && clicks != null && clicks > 0 ? netForFixed / clicks : null;
  const epm = netForFixed != null && hits.expected > 0 ? (netForFixed / hits.expected) * 1000 : null;

  // Break-even and required rates (deterministic, spec §11)
  let breakEven: number | null = null;
  let requiredCtr: number | null = null;
  let requiredCvr: number | null = null;
  if (pay.payoutMinor != null && pay.payoutMinor > 0) {
    const shortfall = costs - fee;
    breakEven = shortfall <= 0 ? 0 : Math.ceil(shortfall / pay.payoutMinor);
    const downstream = (second ? second.rate ?? NaN : 1) * (approval ? approval.rate ?? NaN : 1);
    if (breakEven > 0 && Number.isFinite(downstream) && downstream > 0) {
      if (first.rate != null && first.rate > 0 && qualified > 0) requiredCtr = breakEven / (qualified * first.rate * downstream);
      if (clicks != null && clicks > 0) requiredCvr = breakEven / (clicks * downstream);
    } else if (breakEven === 0) {
      requiredCtr = 0;
      requiredCvr = 0;
    }
  }

  // Deterministic scenarios (supported ranges where they exist, labeled hypothetical otherwise)
  const method: string[] = [];
  const rateStages: Array<{ r: RateResolution; label: string }> = [
    { r: ctr, label: "CTR" },
    { r: first, label: plan.firstLabel.toLowerCase() + " rate" },
    ...(second ? [{ r: second, label: (plan.secondLabel ?? "").toLowerCase() + " rate" }] : []),
    ...(approval ? [{ r: approval, label: "approval rate" }] : []),
  ];
  const lowHits = hits.p25 ?? hits.expected * 0.5;
  const highHits = hits.p75 ?? hits.expected * 1.5;
  method.push(hits.p25 != null ? "Hits: empirical 25th–75th percentile of comparable videos." : "Hits: hypothetical ±50% (no supported range).");
  const lows: Array<number | null> = [];
  const highs: Array<number | null> = [];
  for (const { r, label } of rateStages) {
    if (r.rate == null) {
      lows.push(null);
      highs.push(null);
      continue;
    }
    if (r.range) {
      lows.push(r.range.low);
      highs.push(r.range.high);
      method.push(`${label}: ${r.range.basis}.`);
    } else if (label === "approval rate") {
      lows.push(r.rate);
      highs.push(r.rate);
      method.push("Approval rate held fixed (no supported range).");
    } else {
      lows.push(r.rate * 0.5);
      highs.push(Math.min(1, r.rate * 1.5));
      method.push(`${label}: hypothetical ±50% (no supported range) — not a calibrated interval.`);
    }
  }
  const scen = (h: number, rates: Array<number | null>): ScenarioResult | null => {
    const ap = chainConversions(h, elig.value, rates);
    if (ap == null) return null;
    const e = earnings(ap, pay.payoutMinor, fee, costs);
    return {
      approved: ap,
      grossMinor: funnelType === "fixed_fee" ? fee : e.gross,
      netMinor: funnelType === "fixed_fee" ? fee - costs : e.net,
    };
  };
  const expectedScenario = approved != null ? { approved, grossMinor: grossForFixed, netMinor: netForFixed } : null;

  // Status
  const rateEvidence = rateStages.map((s) => s.r.evidence);
  const missing: string[] = [];
  for (const { r, label } of rateStages) if (r.rate == null) missing.push(`No defensible ${label} — add an assumption or campaign results.`);
  let status: Forecast["status"] = "forecast";
  if (missing.length) status = "needs_more_data";
  else if (rateStages.some((s) => s.r.evidence === "user_assumption" && !(s.label === "approval rate" && s.r.source.kind === "assumption" && a.approvalRate == null)))
    status = "scenario";

  let earningsStatus: Forecast["earningsStatus"] = "available";
  if (netForFixed == null) earningsStatus = "unavailable";
  else if (pay.evidence === "user_assumption" || status !== "forecast") earningsStatus = "conditional";
  if (pay.payoutMinor == null && funnelType !== "fixed_fee") missing.push("Commission or payout terms are unknown.");

  const allEvidence: EvidenceLabel[] = [hits.stage.evidence, elig.stage.evidence, ...rateEvidence];
  const limitations = [
    ...new Set([
      ...stages.flatMap((s) => s.limitations),
      ...pay.limitations,
      "Forecasts describe a hypothetical campaign and are estimates, not guarantees.",
    ]),
  ].filter(Boolean);
  const benchmarkIds = [...new Set([...ctr.benchmarkIds, ...first.benchmarkIds, ...(second?.benchmarkIds ?? []), ...(approval?.benchmarkIds ?? []), ...pay.benchmarkIds])];

  return {
    engineVersion: ENGINE_VERSION,
    sponsorId: sponsor.id,
    programId: sponsor.program?.id ?? null,
    family,
    funnelType,
    conversionEvent: event,
    payableEventLabel: CONVERSION_FAMILY_LABELS[family].plural,
    currency: a.currency,
    stages,
    expectedHits: hits.expected,
    qualifiedExposures: qualified,
    expectedClicks: clicks,
    expectedConversions: conv,
    expectedApproved: approved,
    aovMinor: pay.aovMinor,
    payoutPerConversionMinor: pay.payoutMinor,
    payoutEvidence: pay.evidence,
    payoutSource: pay.source,
    guaranteedFeeMinor: fee,
    campaignCostsMinor: costs,
    grossEarningsMinor: grossForFixed,
    netEarningsMinor: netForFixed,
    epcMinor: epc,
    epmMinor: epm,
    breakEvenConversions: breakEven,
    requiredCtr,
    requiredCvr,
    scenarios: {
      conservative: scen(lowHits, lows),
      expected: expectedScenario,
      optimistic: scen(highHits, highs),
      method,
    },
    status,
    earningsStatus,
    missing,
    limitations,
    weakestEvidence: weakestEvidence(allEvidence),
    assumptions: a,
    benchmarkIds,
    inputs: {
      creatorId: creator.id,
      profileVersion: creator.profileVersion ?? null,
      catalogVersion: sponsor.catalogVersion ?? null,
      windowDays: a.windowDays,
    },
  };
}
