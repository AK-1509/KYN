/**
 * New-creator path (Beta): a channel without five videos to compare. Its typical views are the
 * creator's own expectation, so hits are a labelled assumption and the forecast is a Scenario.
 */
import { describe, expect, it } from "vitest";
import { estimateHits, forecast } from "../src";
import { NOW, bm, creator, sponsor } from "./fixtures";

const opts = { placement: "integration" as const, windowDays: 30, now: NOW };
const video = (i: number, views: number) => ({ id: `n${i}`, title: `First video ${i}`, views, publishedAt: new Date(NOW.getTime() - (10 + i) * 86400000).toISOString(), format: "tutorial" as const, niche: "fitness" });

describe("new-channel hits", () => {
  it("labels the creator's expected views as an assumption, never as observed", () => {
    const h = estimateHits(creator({ stage: "new", medianViews: 2000, videos: [] }), opts);
    expect(h.expected).toBe(2000);
    expect(h.stage.evidence).toBe("user_assumption");
    expect(h.stage.source.label).toMatch(/expected views per video \(new channel\)/);
    expect(h.stage.range).toBeNull(); // no invented spread
    expect(h.stage.limitations.join(" ")).toMatch(/New channel \(Beta\)/);
  });

  it("uses the median of the first videos when it is lower than the expectation", () => {
    const h = estimateHits(creator({ stage: "new", medianViews: 5000, videos: [video(1, 800), video(2, 1200), video(3, 1000)] }), opts);
    expect(h.expected).toBe(1000);
    expect(h.sampleSize).toBe(3);
    expect(h.stage.assumptions.join(" ")).toMatch(/median of 1,000 views/);
  });

  it("keeps the expectation when the first videos did better (conservative: never the higher figure)", () => {
    const h = estimateHits(creator({ stage: "new", medianViews: 900, videos: [video(1, 3000), video(2, 4000)] }), opts);
    expect(h.expected).toBe(900);
  });

  it("switches to observed comparable videos once there are five", () => {
    const h = estimateHits(creator({ stage: "new", medianViews: 900 }), opts);
    expect(h.stage.evidence).toBe("creator_observed");
    expect(h.expected).toBe(58000);
  });

  it("leaves the established path unchanged", () => {
    const h = estimateHits(creator({ medianViews: 2000, videos: [] }), opts);
    expect(h.stage.evidence).toBe("creator_observed");
    expect(h.stage.source.label).toBe("Creator-reported median views per video");
  });

  it("makes the whole forecast a Scenario", () => {
    const established = forecast({ creator: creator(), sponsor: sponsor(), benchmarks: [bm({})], now: NOW, assumptions: {} });
    const fresh = forecast({ creator: creator({ stage: "new", medianViews: 2000, videos: [] }), sponsor: sponsor(), benchmarks: [bm({})], now: NOW, assumptions: {} });
    expect(fresh.expectedHits).toBe(2000);
    expect(fresh.status).toBe("scenario");
    expect(fresh.stages.find((s) => s.key === "hits")!.evidence).toBe("user_assumption");
    expect(established.stages.find((s) => s.key === "hits")!.evidence).toBe("creator_observed");
  });
});
