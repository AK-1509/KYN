import { describe, expect, it } from "vitest";
import {
  betaCdf,
  betaQuantile,
  bootstrapInterval,
  chainConversions,
  classifyChannel,
  classifyOne,
  commissionForTarget,
  computeEconomics,
  explainRankingChanges,
  feeToMatch,
  forecast,
  leaveOneOutBacktest,
  loadRegistry,
  monteCarlo,
  monteCarloFromForecast,
  ndcgAtK,
  pairwiseAccuracy,
  posteriorMean,
  quantile,
  rankHitlist,
  salesForTarget,
  sensitivityGrid,
  spearman,
  brier,
  logLoss,
  type CreatorOutcome,
} from "../src";
import { CurrencyMismatchError, assertSameCurrency, sumMoney, toCsv, sanitizeCell, addBusinessDays, isoDate } from "@kyn/shared";
import { bm, creator, NOW, sponsor } from "./fixtures";

describe("statistics", () => {
  it("computes the Beta-Binomial posterior (m·p0 + k)/(m + n)", () => {
    expect(posteriorMean(0.02, 200, 30, 1000)).toBeCloseTo((200 * 0.02 + 30) / 1200, 12);
    // no data => prior
    expect(posteriorMean(0.05, 100, 0, 0)).toBe(0.05);
    // lots of data => approaches observed rate
    expect(posteriorMean(0.05, 100, 1000, 100000)).toBeCloseTo(0.01, 3);
  });
  it("rejects invalid counts", () => {
    expect(() => posteriorMean(0.1, 10, 5, 3)).toThrow();
  });
  it("beta CDF/quantile are inverse and match known values", () => {
    expect(betaCdf(0.5, 2, 2)).toBeCloseTo(0.5, 10);
    expect(betaCdf(0.3, 1, 1)).toBeCloseTo(0.3, 10);
    const q = betaQuantile(0.9, 5, 20);
    expect(betaCdf(q, 5, 20)).toBeCloseTo(0.9, 8);
  });
  it("quantiles match numpy type-7", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75);
  });
  it("bootstrap is reproducible with a seed", () => {
    const xs = [3, 5, 7, 9, 11, 30];
    const a = bootstrapInterval(xs, (s) => s.reduce((x, y) => x + y, 0) / s.length, { seed: 7 });
    const b = bootstrapInterval(xs, (s) => s.reduce((x, y) => x + y, 0) / s.length, { seed: 7 });
    expect(a).toEqual(b);
  });
});

describe("funnel forecast — direct sale", () => {
  const benchmarks = [bm({})];
  it("uses comparable videos for hits and keeps every stage traceable", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, now: NOW });
    expect(f.expectedHits).toBe(58000); // median of the seven videos
    const hits = f.stages.find((s) => s.key === "hits")!;
    expect(hits.evidence).toBe("creator_observed");
    expect(hits.range).toEqual({ low: 50000, high: 63500, basis: expect.any(String) });
    // eligibility: US+CA = 0.7 of audience
    expect(f.qualifiedExposures).toBeCloseTo(58000 * 0.7, 6);
    const clicks = f.stages.find((s) => s.key === "clicks")!;
    expect(clicks.evidence).toBe("user_assumption"); // scenario CTR from profile
    expect(f.expectedClicks).toBeCloseTo(58000 * 0.7 * 0.01, 6);
    const conv = f.stages.find((s) => s.key === "conversions")!;
    expect(conv.evidence).toBe("broad_proxy");
    expect(conv.source.benchmarkId).toBe("b1");
    expect(f.status).toBe("scenario");
  });
  it("calculates commission on order value with correct denominators", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, now: NOW, assumptions: { approvalRate: 0.9 } });
    const approved = 58000 * 0.7 * 0.01 * 0.03 * 0.9;
    expect(f.expectedApproved).toBeCloseTo(approved, 9);
    // 20% × midpoint(40,60)=$50 → $10 per sale
    expect(f.payoutPerConversionMinor).toBe(1000);
    expect(f.grossEarningsMinor).toBeCloseTo(approved * 1000, 6);
    expect(f.netEarningsMinor).toBeCloseTo(approved * 1000, 6);
    expect(f.epcMinor).toBeCloseTo((approved * 1000) / f.expectedClicks!, 6);
    expect(f.epmMinor).toBeCloseTo((approved * 1000 * 1000) / 58000, 6);
  });
  it("marks earnings unavailable when terms are unknown, without inventing them", () => {
    const s = sponsor();
    s.program = { ...s.program!, commissionPct: null, payoutPerConversionMinor: null, compensationModels: ["unknown"] };
    const f = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW });
    expect(f.expectedApproved).not.toBeNull();
    expect(f.netEarningsMinor).toBeNull();
    expect(f.earningsStatus).toBe("unavailable");
    expect(f.missing.join(" ")).toMatch(/Commission/);
  });
  it("routes to needs_more_data when no defensible CVR exists", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor({ vertical: "audio" }), benchmarks, now: NOW });
    expect(f.status).toBe("needs_more_data");
    expect(f.expectedApproved).toBeNull();
    expect(f.stages.find((s) => s.key === "conversions")!.evidence).toBe("unavailable");
  });
  it("routes to needs_more_data when no CTR evidence and no scenario CTR exist", () => {
    const f = forecast({ creator: creator({ scenarioCtr: null }), sponsor: sponsor(), benchmarks, now: NOW });
    expect(f.status).toBe("needs_more_data");
  });
  it("applies explicit overrides and labels them as user assumptions", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, now: NOW, assumptions: { expectedHits: 10000, ctr: 0.02, cvr: 0.05, approvalRate: 1 } });
    expect(f.expectedApproved).toBeCloseTo(10000 * 0.7 * 0.02 * 0.05, 9);
    expect(f.stages.every((s) => s.key === "qualified" || s.evidence === "user_assumption")).toBe(true);
  });
  it("probabilities stay within [0,1]", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, now: NOW });
    for (const s of f.stages) if (s.rate != null) expect(s.rate >= 0 && s.rate <= 1).toBe(true);
  });
});

describe("compensation models", () => {
  const benchmarks = [bm({})];
  it("fixed-fee: guaranteed compensation minus costs", () => {
    const s = sponsor();
    s.program = { ...s.program!, compensationModels: ["flat_fee"], commissionPct: null };
    const f = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW, assumptions: { guaranteedFeeMinor: 150000, campaignCostsMinor: 20000 } });
    expect(f.funnelType).toBe("fixed_fee");
    expect(f.netEarningsMinor).toBe(130000);
    expect(f.grossEarningsMinor).toBe(150000);
  });
  it("hybrid: fee + performance − costs", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, now: NOW, assumptions: { guaranteedFeeMinor: 50000, campaignCostsMinor: 10000, approvalRate: 1 } });
    expect(f.funnelType).toBe("hybrid");
    expect(f.netEarningsMinor).toBeCloseTo(50000 + f.expectedApproved! * 1000 - 10000, 6);
  });
  it("flat per-conversion payout from published terms", () => {
    const s = sponsor();
    s.program = { ...s.program!, compensationModels: ["cps_flat"], commissionPct: null, payoutPerConversionMinor: 2500 };
    const f = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW });
    expect(f.payoutPerConversionMinor).toBe(2500);
    expect(f.payoutEvidence).toBe("merchant_observed");
  });
  it("recurring commission uses a finite horizon and declared retention", () => {
    const s = sponsor();
    s.program = { ...s.program!, compensationModels: ["recurring_percent"], commissionPct: 30 };
    const one = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW });
    const three = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW, assumptions: { recurringMonths: 3, monthlyRetention: 0.5 } });
    expect(three.payoutPerConversionMinor).toBe(Math.round(5000 * 0.3 * (1 + 0.5 + 0.25)));
    expect(one.payoutPerConversionMinor).toBe(1500);
    const noRet = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW, assumptions: { recurringMonths: 12 } });
    expect(noRet.payoutPerConversionMinor).toBe(1500); // no retention => first payment only
  });
  it("refunds are not deducted twice: approval applies once to attributed conversions", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, now: NOW, assumptions: { approvalRate: 0.8 } });
    expect(f.expectedApproved! / f.expectedConversions!).toBeCloseTo(0.8, 12);
  });
  it("does not mix currencies", () => {
    const s = sponsor();
    s.program = { ...s.program!, currency: "EUR" };
    const f = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW });
    expect(f.netEarningsMinor).toBeNull();
    expect(() => assertSameCurrency("USD", "EUR")).toThrow(CurrencyMismatchError);
    expect(sumMoney([{ amountMinor: 100, currency: "USD" }, { amountMinor: 50, currency: "EUR" }, { amountMinor: 5, currency: "USD" }])).toEqual([
      { currency: "USD", amountMinor: 105 },
      { currency: "EUR", amountMinor: 50 },
    ]);
  });
});

describe("break-even and negotiation math", () => {
  it("computes break-even conversions and required rates", () => {
    const e = computeEconomics({ hits: 50000, eligible: 1, ctr: 0.01, cvr: 0.02, downstream: 1, payoutMinor: 1000, feeMinor: 0, costsMinor: 25000 });
    expect(e.breakEvenConversions).toBe(25);
    expect(e.clicks).toBe(500);
    expect(e.approved).toBe(10);
    expect(e.requiredCvr).toBeCloseTo(25 / 500, 12);
    expect(e.requiredCtr).toBeCloseTo(25 / (50000 * 0.02), 12);
    expect(e.netMinor).toBe(10 * 1000 - 25000);
  });
  it("fee covering costs => zero break-even", () => {
    const e = computeEconomics({ hits: 1000, eligible: 1, ctr: 0.01, cvr: 0.1, downstream: 1, payoutMinor: 500, feeMinor: 30000, costsMinor: 10000 });
    expect(e.breakEvenConversions).toBe(0);
  });
  it("negotiation calculators", () => {
    expect(feeToMatch(200000, 20, 1000, 5000)).toBe(200000 + 5000 - 20000);
    expect(salesForTarget(100000, 2000, 20000, 0)).toBe(40);
    expect(commissionForTarget(50000, 100, 5000, 0, 0)).toBeCloseTo(10, 12);
  });
  it("sensitivity grid is monotone in CTR and CVR", () => {
    const g = sensitivityGrid({ hits: 10000, eligible: 1, ctr: 0.01, cvr: 0.02, downstream: 1, payoutMinor: 1000, feeMinor: 0, costsMinor: 0 }, [0.01, 0.02], [0.01, 0.02]);
    expect(g.map((c) => c.netMinor)).toEqual([1000, 2000, 2000, 4000]);
  });
  it("chainConversions returns null when a stage is unavailable", () => {
    expect(chainConversions(1000, 1, [0.1, null])).toBeNull();
  });
});

describe("Bayesian personalisation from campaign outcomes", () => {
  const benchmarks = [bm({})];
  const outcome = (o: Partial<CreatorOutcome>): CreatorOutcome => ({
    campaignId: "camp1",
    sponsorId: "s1",
    vertical: "supplements",
    family: "sales",
    hits: 50000,
    clicks: 1000,
    conversions: 50,
    approved: 45,
    mature: true,
    ...o,
  });
  it("same-merchant outcomes update CTR and CVR with explicit prior strength", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, outcomes: [outcome({})], now: NOW, assumptions: { priorStrength: 200 } });
    const clicks = f.stages.find((s) => s.key === "clicks")!;
    expect(clicks.evidence).toBe("creator_observed");
    expect(clicks.rate).toBeCloseTo((200 * 0.01 + 1000) / (200 + 50000), 12);
    const conv = f.stages.find((s) => s.key === "conversions")!;
    expect(conv.rate).toBeCloseTo((200 * 0.03 + 50) / (200 + 1000), 12);
    expect(conv.bayes?.priorEvidence).toBe("broad_proxy");
    expect(f.status).toBe("forecast");
  });
  it("immature outcomes are ignored", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks, outcomes: [outcome({ mature: false })], now: NOW });
    expect(f.stages.find((s) => s.key === "conversions")!.evidence).toBe("broad_proxy");
  });
  it("comparable-product outcomes update other sponsors in the same vertical", () => {
    const other = sponsor({ id: "s2", brandName: "Other Supps" });
    const f = forecast({ creator: creator(), sponsor: other, benchmarks, outcomes: [outcome({})], now: NOW });
    expect(f.stages.find((s) => s.key === "conversions")!.source.label).toMatch(/comparable/);
  });
  it("other-category outcomes of the same conversion type fill in only where no merchant evidence exists, with a caveat", () => {
    // No benchmark for audio: the creator's own sales rate from supplements is used, Laplace-smoothed.
    const audio = forecast({ creator: creator(), sponsor: sponsor({ id: "s3", vertical: "audio" }), benchmarks, outcomes: [outcome({})], now: NOW });
    const conv = audio.stages.find((s) => s.key === "conversions")!;
    expect(conv.evidence).toBe("creator_observed");
    expect(conv.source.label).toMatch(/other product categories with the same conversion type/);
    expect(conv.rate).toBeCloseTo((2 * 0.5 + 50) / (2 + 1000), 12);
    expect(audio.limitations.join(" ")).toMatch(/other product categories/);
    // A different conversion family is never used.
    const leads = forecast({ creator: creator(), sponsor: sponsor({ id: "s4", vertical: "audio" }), benchmarks, outcomes: [outcome({ family: "leads" })], now: NOW });
    expect(leads.stages.find((s) => s.key === "conversions")!.evidence).toBe("unavailable");
    // Merchant-observed evidence outranks it.
    const merchant = forecast({ creator: creator(), sponsor: sponsor({ id: "s5", vertical: "audio" }), benchmarks: [bm({ id: "m5", merchant: "s5", productVertical: "audio", rate: 0.04 })], outcomes: [outcome({})], now: NOW });
    expect(merchant.stages.find((s) => s.key === "conversions")!.evidence).toBe("merchant_observed");
  });
  it("fictional programs use their own fictional assumptions ahead of real benchmarks, still updated by creator outcomes", () => {
    const s = sponsor({
      isFictional: true,
      program: { ...sponsor().program!, isFictional: true },
      fallbackAssumptions: { ctr: 0.02, cvr: 0.06, approvalRate: 0.9, label: "Fictional demo assumption" },
    });
    const f = forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW });
    const conv = f.stages.find((x) => x.key === "conversions")!;
    expect(conv.rate).toBe(0.06);
    expect(conv.source.label).toBe("Fictional demo assumption");
    expect(f.benchmarkIds).not.toContain("b1");
    const upd = forecast({ creator: creator(), sponsor: s, benchmarks, outcomes: [outcome({})], now: NOW });
    expect(upd.stages.find((x) => x.key === "conversions")!.rate).toBeCloseTo((200 * 0.06 + 50) / (200 + 1000), 12);
  });
  it("leave-one-out backtest reports prior vs posterior error", () => {
    const r = leaveOneOutBacktest([{ id: "a", k: 20, n: 1000 }, { id: "b", k: 25, n: 1000 }, { id: "c", k: 22, n: 1000 }], 0.05, 200)!;
    expect(r.maePosterior).toBeLessThan(r.maePrior);
  });
});

describe("ranking", () => {
  const benchmarks = [bm({}), bm({ id: "b2", productVertical: "meal_kits", rate: 0.05 }), bm({ id: "b3", funnelStage: "click_to_install", productVertical: "mobile_games", rate: 0.2 })];
  const items = [
    { s: sponsor({ id: "a", brandName: "A", vertical: "supplements" }) },
    { s: sponsor({ id: "b", brandName: "B", vertical: "meal_kits" }) },
    { s: sponsor({ id: "c", brandName: "C", vertical: "audio" }) },
    {
      s: sponsor({
        id: "g",
        brandName: "G",
        vertical: "mobile_games",
        program: { id: "pg", name: "G", status: "verified_open", conversionEvent: "install", compensationModels: ["cpi"], commissionPct: null, payoutPerConversionMinor: 200, currency: "USD", cookieDays: null, termsSourceUrl: null },
      }),
    },
  ].map(({ s }) => ({ sponsorId: s.id, brandName: s.brandName, forecast: forecast({ creator: creator(), sponsor: s, benchmarks, now: NOW, assumptions: { secondaryCvr: 0.5 } }) }));

  it("ranks by expected approved sales within a family and separates installs and missing data", () => {
    const r = rankHitlist(items, "expected_sales");
    expect(r.groups.sales.map((x) => x.item.sponsorId)).toEqual(["b", "a"]);
    expect(r.groups.sales.map((x) => x.rank)).toEqual([1, 2]);
    expect(r.groups.installs.map((x) => x.item.sponsorId)).toEqual(["g"]);
    expect(r.needsMoreData.map((x) => x.item.sponsorId)).toEqual(["c"]);
  });
  it("can switch to expected earnings", () => {
    const r = rankHitlist(items, "expected_earnings");
    expect(r.groups.sales.length).toBe(2);
  });
  it("explains ranking changes after calibration", () => {
    const after = items.map((i) =>
      i.sponsorId === "b"
        ? { ...i, forecast: forecast({ creator: creator(), sponsor: sponsor({ id: "b", brandName: "B", vertical: "meal_kits" }), benchmarks, now: NOW, outcomes: [{ campaignId: "x", sponsorId: "b", vertical: "meal_kits", family: "sales", hits: 60000, clicks: 600, conversions: 1, approved: 1, mature: true }] }) }
        : i,
    );
    const changes = explainRankingChanges(items, after);
    const b = changes.find((c) => c.sponsorId === "b")!;
    expect(b.newRank).toBe(2);
    expect(b.reasons.join(" ")).toMatch(/Observed in your campaigns with B/);
  });
});

describe("Monte Carlo (seeded, reproducible)", () => {
  it("same seed => same result; probability of break-even only when defensible", () => {
    const input = { hitsSamples: [40000, 50000, 60000], hits: 50000, eligible: 1, stages: [{ beta: { a: 11, b: 990 } }, { beta: { a: 21, b: 980 } }], payoutMinor: 1000, feeMinor: 0, costsMinor: 5000, iterations: 2000, seed: 1 };
    const a = monteCarlo(input);
    const b = monteCarlo(input);
    expect(a).toEqual(b);
    expect(a.probBreakEven).not.toBeNull();
    const fixed = monteCarlo({ ...input, stages: [{ fixed: 0.01 }, { beta: { a: 21, b: 980 } }] });
    expect(fixed.probBreakEven).toBeNull();
  });
  it("builds from a forecast", () => {
    const f = forecast({ creator: creator(), sponsor: sponsor(), benchmarks: [bm({})], now: NOW });
    const mc = monteCarloFromForecast(f, [40000, 58000, 70000], { iterations: 500, seed: 3 });
    expect(mc?.iterations).toBe(500);
  });
});

describe("validation metrics", () => {
  it("log loss, Brier, Spearman, pairwise accuracy, NDCG", () => {
    expect(brier([1, 0], [1, 0])).toBe(0);
    expect(logLoss([0.5], [1])).toBeCloseTo(Math.log(2), 12);
    expect(spearman([1, 2, 3], [10, 20, 30])).toBeCloseTo(1, 12);
    expect(pairwiseAccuracy([3, 2, 1], [30, 20, 10])).toBe(1);
    expect(ndcgAtK([3, 2, 1], [3, 2, 1], 3)).toBeCloseTo(1, 12);
  });
});

describe("benchmark registry validation", () => {
  it("rejects records with fabricated or inconsistent counts", () => {
    const { records, errors } = loadRegistry([bm({}), bm({ id: "bad", numerator: 5, denominator: null }), bm({ id: "bad2", numerator: 10, denominator: 100, rate: 0.5 })]);
    expect(records.map((r) => r.id)).toEqual(["b1"]);
    expect(errors.length).toBe(2);
  });
});

describe("content classification", () => {
  it("returns explainable categories", () => {
    const c = classifyOne({ title: "Supplements I Actually Use", description: "Creatine, protein powder and vitamins — honest review." });
    expect(c.primaryNiche).toBe("nutrition");
    expect(c.topic).toBe("supplement_reviews");
    expect(c.commercialIntent).toBe("commercial_investigation");
    expect(c.productVerticals[0]?.label).toBe("supplements");
    expect(c.explanation).toMatch(/supplement/);
  });
  it("distinguishes fitness entertainment from supplement reviews", () => {
    const c = classifyOne({ title: "Gym prank challenge gone wrong (funny)" });
    expect(c.topic).toBe("fitness_entertainment");
    expect(c.commercialIntent).toBe("entertainment");
  });
  it("classifies a channel and computes distributions", () => {
    const p = classifyChannel([
      { title: "My Current Workout Split" },
      { title: "What I Eat in a Day" },
      { title: "Building Muscle on a Budget" },
      { title: "My Morning Fitness Routine" },
      { title: "Supplements I Actually Use" },
      { title: "Everything I Learned From a Year of Lifting" },
    ]);
    expect(p.items).toHaveLength(6);
    expect(p.nicheDistribution[0]?.niche).toBe("fitness");
    expect(p.items[1]?.topic).toBe("what_i_eat");
  });
});

describe("shared utilities", () => {
  it("neutralises spreadsheet formula injection in CSV exports", () => {
    expect(sanitizeCell("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(sanitizeCell("-12.5")).toBe("-12.5");
    expect(toCsv([{ a: "@cmd", b: "x,y" }])).toBe("a,b\r\n'@cmd,\"x,y\"");
  });
  it("adds business days", () => {
    expect(isoDate(addBusinessDays("2026-12-04T10:00:00Z", 5))).toBe("2026-12-11"); // Fri + 5bd = next Fri
  });
});
