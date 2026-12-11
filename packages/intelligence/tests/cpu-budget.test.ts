/**
 * Workers Free plan: 10 ms of CPU per request. D1 time doesn't count, so the engine is the part
 * that has to fit. The heaviest server-side path is recalculating a hitlist: one forecast per saved
 * sponsor, for a channel with a long history. Median of several runs, to keep the check stable.
 */
import { describe, expect, it } from "vitest";
import { forecast } from "../src";
import { NOW, bm, creator, sponsor } from "./fixtures";
import { establishedVideos } from "../../../apps/api/tests/fixtures/established-channel";

const WORKER_CPU_MS = 10;

function medianMs(fn: () => void, runs = 7) {
  fn(); // warm up the JIT, as a warm isolate would be
  const times = Array.from({ length: runs }, () => {
    const t = performance.now();
    fn();
    return performance.now() - t;
  }).sort((a, b) => a - b);
  return times[Math.floor(runs / 2)]!;
}

describe("engine CPU budget", () => {
  it("forecasts a 40-sponsor hitlist for a 460-video channel within the Worker CPU limit", () => {
    const rows = establishedVideos(NOW, 460);
    // A request loads its own copy of the videos, so each run starts with fresh objects (no cached dates).
    const fresh = () => creator({ videos: rows.map((v) => ({ id: v.externalId, title: v.title, views: v.views, publishedAt: v.publishedAt, format: "tutorial" as const, niche: "fitness" })) });
    const verticals = ["supplements", "meal_kits", "apparel", "fitness_equipment", "software"];
    const sponsors = Array.from({ length: 40 }, (_, i) => sponsor({ id: `s${i}`, vertical: verticals[i % verticals.length]! }));
    const benchmarks = [bm({})];
    const ms = medianMs(() => {
      const c = fresh();
      for (const s of sponsors) forecast({ creator: c, sponsor: s, benchmarks, now: NOW });
    });
    expect(ms, `${ms.toFixed(2)} ms`).toBeLessThan(WORKER_CPU_MS);
  });
});
