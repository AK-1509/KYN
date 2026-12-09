/**
 * Deterministic campaign economics, sensitivity analysis and negotiation intelligence
 * (spec §11, §16). All money in integer minor units; all rates are probabilities.
 */
import { betaSample, binomialSample, mulberry32, quantile } from "../statistics";
import type { Forecast } from "../types";

export interface EconInputs {
  hits: number;
  eligible: number;
  ctr: number;
  cvr: number;
  /** Product of any downstream rates (secondary stage × approval). */
  downstream: number;
  payoutMinor: number | null;
  feeMinor: number;
  costsMinor: number;
}

export interface EconOutputs {
  qualified: number;
  clicks: number;
  conversions: number;
  approved: number;
  grossMinor: number | null;
  netMinor: number | null;
  epcMinor: number | null;
  epmMinor: number | null;
  breakEvenConversions: number | null;
  requiredCtr: number | null;
  requiredCvr: number | null;
}

export function computeEconomics(i: EconInputs): EconOutputs {
  const qualified = i.hits * i.eligible;
  const clicks = qualified * i.ctr;
  const conversions = clicks * i.cvr;
  const approved = conversions * i.downstream;
  const gross = i.payoutMinor == null ? (i.feeMinor > 0 ? i.feeMinor : null) : i.feeMinor + approved * i.payoutMinor;
  const net = gross == null ? null : gross - i.costsMinor;
  let breakEven: number | null = null;
  let requiredCtr: number | null = null;
  let requiredCvr: number | null = null;
  if (i.payoutMinor != null && i.payoutMinor > 0) {
    const shortfall = i.costsMinor - i.feeMinor;
    breakEven = shortfall <= 0 ? 0 : Math.ceil(shortfall / i.payoutMinor);
    if (breakEven === 0) {
      requiredCtr = 0;
      requiredCvr = 0;
    } else {
      const d = i.downstream;
      if (qualified > 0 && i.cvr > 0 && d > 0) requiredCtr = breakEven / (qualified * i.cvr * d);
      if (clicks > 0 && d > 0) requiredCvr = breakEven / (clicks * d);
    }
  }
  return {
    qualified,
    clicks,
    conversions,
    approved,
    grossMinor: gross,
    netMinor: net,
    epcMinor: net != null && clicks > 0 ? net / clicks : null,
    epmMinor: net != null && i.hits > 0 ? (net / i.hits) * 1000 : null,
    breakEvenConversions: breakEven,
    requiredCtr,
    requiredCvr,
  };
}

/** Extracts the editable economic inputs from a forecast. */
export function econInputsFromForecast(f: Forecast): EconInputs | null {
  const rate = (k: string) => f.stages.find((s) => s.key === k)?.rate ?? null;
  const ctr = rate("clicks");
  const cvr = rate("conversions");
  if (ctr == null || cvr == null) return null;
  const sec = f.stages.find((s) => s.key === "secondary");
  const appr = f.stages.find((s) => s.key === "approved");
  const downstream = (sec ? sec.rate ?? 0 : 1) * (appr ? appr.rate ?? 0 : 1);
  return {
    hits: f.expectedHits,
    eligible: rate("qualified") ?? 1,
    ctr,
    cvr,
    downstream,
    payoutMinor: f.payoutPerConversionMinor,
    feeMinor: f.guaranteedFeeMinor,
    costsMinor: f.campaignCostsMinor,
  };
}

/** Profitability heatmap over CTR × CVR (spec §16). */
export function sensitivityGrid(base: EconInputs, ctrs: number[], cvrs: number[]): Array<{ ctr: number; cvr: number; netMinor: number | null; approved: number }> {
  const out: Array<{ ctr: number; cvr: number; netMinor: number | null; approved: number }> = [];
  for (const cvr of cvrs)
    for (const ctr of ctrs) {
      const e = computeEconomics({ ...base, ctr, cvr });
      out.push({ ctr, cvr, netMinor: e.netMinor, approved: e.approved });
    }
  return out;
}

/** Builds a symmetric multiplicative axis around a base rate, e.g. [0.25×…4×]. */
export function rateAxis(base: number, steps = 7, maxMultiplier = 4): number[] {
  if (!(base > 0)) return [0.0025, 0.005, 0.01, 0.02, 0.03, 0.05, 0.08];
  const half = Math.floor(steps / 2);
  const out: number[] = [];
  for (let i = -half; i <= half; i++) out.push(Math.min(1, base * Math.pow(maxMultiplier, i / half)));
  return out;
}

/* ---------------- Negotiation intelligence ---------------- */

/** Guaranteed fee needed so this offer's net earnings match an alternative offer's net. */
export function feeToMatch(alternativeNetMinor: number, expectedApproved: number, payoutMinor: number | null, costsMinor: number): number {
  const perf = payoutMinor == null ? 0 : expectedApproved * payoutMinor;
  return Math.max(0, Math.ceil(alternativeNetMinor + costsMinor - perf));
}

/** Approved conversions required to reach a target net earnings level. */
export function salesForTarget(targetNetMinor: number, payoutMinor: number, feeMinor: number, costsMinor: number): number | null {
  if (!(payoutMinor > 0)) return null;
  return Math.max(0, Math.ceil((targetNetMinor + costsMinor - feeMinor) / payoutMinor));
}

/** Commission % (of order value) required to reach a target net earnings level. */
export function commissionForTarget(targetNetMinor: number, expectedApproved: number, aovMinor: number, feeMinor: number, costsMinor: number): number | null {
  if (!(expectedApproved > 0) || !(aovMinor > 0)) return null;
  const neededPerSale = (targetNetMinor + costsMinor - feeMinor) / expectedApproved;
  return Math.max(0, (neededPerSale / aovMinor) * 100);
}

/* ---------------- Monte Carlo (P1) ---------------- */

export interface MonteCarloStage {
  /** Fixed value, or a Beta(a,b) distribution when counts support it. */
  fixed?: number;
  beta?: { a: number; b: number };
}

export interface MonteCarloInput {
  hitsSamples: number[] | null; // bootstrap pool of comparable views; null => fixed hits
  hits: number;
  eligible: number;
  stages: MonteCarloStage[];
  payoutMinor: number | null;
  feeMinor: number;
  costsMinor: number;
  iterations?: number;
  seed?: number;
}

export interface MonteCarloResult {
  iterations: number;
  seed: number;
  approved: { mean: number; median: number; p10: number; p90: number };
  netMinor: { mean: number; median: number; p10: number; p90: number } | null;
  probBreakEven: number | null;
  simulatedStages: number;
  fixedStages: number;
  histogram: Array<{ x0: number; x1: number; count: number }>;
}

export function monteCarlo(input: MonteCarloInput): MonteCarloResult {
  const iterations = input.iterations ?? 5000;
  const seed = input.seed ?? 20261209;
  const rand = mulberry32(seed);
  const approvedDraws: number[] = [];
  const netDraws: number[] = [];
  let simulated = 0;
  for (const s of input.stages) if (s.beta) simulated++;
  for (let i = 0; i < iterations; i++) {
    const h = input.hitsSamples && input.hitsSamples.length ? input.hitsSamples[Math.floor(rand() * input.hitsSamples.length)]! : input.hits;
    let count = Math.round(h * input.eligible);
    for (const s of input.stages) {
      const p = s.beta ? betaSample(s.beta.a, s.beta.b, rand) : s.fixed ?? 0;
      count = binomialSample(count, p, rand);
    }
    approvedDraws.push(count);
    if (input.payoutMinor != null) netDraws.push(input.feeMinor + count * input.payoutMinor - input.costsMinor);
  }
  const summarize = (xs: number[]) => ({
    mean: xs.reduce((a, b) => a + b, 0) / xs.length,
    median: quantile(xs, 0.5),
    p10: quantile(xs, 0.1),
    p90: quantile(xs, 0.9),
  });
  const max = Math.max(...approvedDraws);
  const min = Math.min(...approvedDraws);
  const bins = 24;
  const width = Math.max(1, (max - min) / bins);
  const histogram = Array.from({ length: bins }, (_, b) => ({ x0: min + b * width, x1: min + (b + 1) * width, count: 0 }));
  for (const d of approvedDraws) {
    const idx = Math.min(bins - 1, Math.floor((d - min) / width));
    histogram[idx]!.count++;
  }
  const defensible = simulated === input.stages.length && input.hitsSamples != null;
  return {
    iterations,
    seed,
    approved: summarize(approvedDraws),
    netMinor: netDraws.length ? summarize(netDraws) : null,
    probBreakEven: defensible && netDraws.length ? netDraws.filter((n) => n >= 0).length / netDraws.length : null,
    simulatedStages: simulated,
    fixedStages: input.stages.length - simulated,
    histogram,
  };
}

/** Builds Monte Carlo input from a forecast: Beta distributions only where counts exist. */
export function monteCarloFromForecast(f: Forecast, hitsSamples: number[] | null, opts: { iterations?: number; seed?: number } = {}): MonteCarloResult | null {
  const econ = econInputsFromForecast(f);
  if (!econ) return null;
  const stages: MonteCarloStage[] = [];
  for (const s of f.stages) {
    if (s.key === "hits" || s.key === "qualified") continue;
    if (s.rate == null) return null;
    if (s.bayes) {
      const a = s.bayes.m * s.bayes.p0 + s.bayes.k;
      const b = s.bayes.m * (1 - s.bayes.p0) + (s.bayes.n - s.bayes.k);
      stages.push({ beta: { a, b } });
    } else if (s.source.numerator != null && s.source.denominator != null && s.source.denominator > 0) {
      stages.push({ beta: { a: s.source.numerator + 0.5, b: s.source.denominator - s.source.numerator + 0.5 } });
    } else {
      stages.push({ fixed: s.rate });
    }
  }
  return monteCarlo({
    hitsSamples,
    hits: f.expectedHits,
    eligible: econ.eligible,
    stages,
    payoutMinor: f.payoutPerConversionMinor,
    feeMinor: f.guaranteedFeeMinor,
    costsMinor: f.campaignCostsMinor,
    ...opts,
  });
}
