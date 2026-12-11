/**
 * The established-creator path, end to end against the real API on a realistic channel
 * (fixtures/established-channel.ts): every number a forecast shows is traceable to the channel's
 * own data, edits never silently reset other settings, results personalise later forecasts, and
 * every request stays inside the Workers Free plan (50 D1 queries, 100 bound parameters).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { forecast as runForecast } from "@kyn/intelligence";
import { sponsorContext } from "../src/services/catalog-view";
import { Client, makeApp, queryCounter } from "./harness";
import { establishedGeography, establishedProfile, establishedVideos, matureMedian } from "./fixtures/established-channel";

const NOW = new Date("2026-12-01T12:00:00Z");
const QUERY_LIMIT = 50;
const PARAM_LIMIT = 100;

type Stage = { key: string; evidence: string; count: number | null; rate: number | null; source: { label: string }; range: { low: number; high: number } | null };

/** Every request made through `call` is checked against the free-plan limits and recorded. */
const budget: Array<{ route: string; queries: number; params: number }> = [];
async function call<T = any>(cl: Client, method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  queryCounter.count = 0;
  queryCounter.maxParams = 0;
  const r = await cl.req(method, path, body);
  budget.push({ route: `${method} ${path.replace(/[?].*$/, "").replace(/(cr|sp|op|cp|fc|hl)_[\w-]+/g, ":id")}`, queries: queryCounter.count, params: queryCounter.maxParams });
  expect(queryCounter.count, `${method} ${path} D1 queries`).toBeLessThanOrEqual(QUERY_LIMIT);
  expect(queryCounter.maxParams, `${method} ${path} bound parameters`).toBeLessThanOrEqual(PARAM_LIMIT);
  return r as { status: number; data: T };
}

describe("established creator journey", () => {
  let cl: Client;
  let creatorId: string;
  const profile = establishedProfile(NOW);

  beforeAll(async () => {
    const { app } = await makeApp({ now: () => NOW });
    cl = new Client(app);
    await cl.signup("established@example.com", "correct horse battery staple", "Established Creator");
    const created = await call(cl, "POST", "/creators", profile);
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    creatorId = created.data.creator.id;
    expect(created.data.creator.stage).toBe("established");
    expect((await call(cl, "PUT", "/account/data-sharing", { share: true })).status).toBe(200);
  });

  it("forecasts hits from the median of mature comparable videos, with their spread", async () => {
    const { median, count } = matureMedian(profile.videos, NOW);
    expect(count).toBeGreaterThanOrEqual(30); // the fixture is a real history, not a handful
    const r = await call(cl, "POST", "/forecasts/estimate", { creatorId, sponsorId: "factor" });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    const f = r.data.forecast;
    const hits = f.stages.find((s: Stage) => s.key === "hits") as Stage;
    expect(hits.evidence).toBe("creator_observed");
    expect(f.expectedHits).toBe(Math.round(median));
    expect(hits.source.label).toBe(`Median of ${count} comparable long-form videos`);
    // Not the typed-in profile median, and not the mean of everything: the mature, comparable median.
    expect(f.expectedHits).not.toBe(profile.medianViews);
    expect(hits.range!.low).toBeLessThan(f.expectedHits);
    expect(hits.range!.high).toBeGreaterThan(f.expectedHits);
  });

  it("keeps only viewers inside the sponsor's markets", async () => {
    const sponsor = (await call(cl, "GET", "/sponsors/factor")).data;
    const markets: string[] = (sponsor.sponsor ?? sponsor).targetMarkets ?? [];
    const f = (await call(cl, "POST", "/forecasts/estimate", { creatorId, sponsorId: "factor" })).data.forecast;
    const qualified = f.stages.find((s: Stage) => s.key === "qualified") as Stage;
    expect(markets.length).toBeGreaterThan(0);
    const share = markets.reduce((t, m) => t + ((establishedGeography as Record<string, number>)[m] ?? 0), 0);
    expect(qualified.rate).toBeCloseTo(share, 6);
    expect(qualified.count).toBeCloseTo(f.expectedHits * share, 0);
    expect(qualified.evidence).toBe("creator_observed");
  });

  it("matches the engine run directly on the same inputs (the API adds nothing of its own)", async () => {
    const ctx = (await call(cl, "GET", `/forecasts/context?creatorId=${creatorId}&sponsorId=factor`)).data;
    expect(ctx.creator.videos).toHaveLength(profile.videos.length);
    expect(ctx.creator.stage).toBe("established");
    const api = (await call(cl, "POST", "/forecasts/estimate", { creatorId, sponsorId: "factor" })).data.forecast;
    // The browser recomputes forecasts from this context while sliders move: it must agree exactly.
    const sponsor = sponsorContext(ctx.sponsor.row, ctx.sponsor.programs, ctx.sponsor.products);
    const local = runForecast({ creator: ctx.creator, sponsor, benchmarks: ctx.benchmarks, outcomes: ctx.outcomes, now: NOW, assumptions: ctx.campaignAssumptions ?? {} });
    for (const k of ["status", "expectedHits", "expectedClicks", "expectedApproved", "netEarningsMinor", "earningsStatus"] as const) expect(local[k], k).toEqual(api[k]);
  });

  it("never resets other settings when one field is edited", async () => {
    // Regression: Zod 4 applies defaults inside .partial(), so a one-field PATCH used to wipe
    // geography, secondary niches and saved campaign assumptions.
    const saved = { placement: "dedicated", windowDays: 60, guaranteedFeeMinor: 150_000, campaignCostsMinor: 20_000, currency: "USD" };
    expect((await call(cl, "PATCH", `/creators/${creatorId}`, { campaignAssumptions: saved })).status).toBe(200);
    const edited = await call(cl, "PATCH", `/creators/${creatorId}`, { uploadsPerMonth: 4 });
    expect(edited.status).toBe(200);
    expect(edited.data.creator).toMatchObject({ uploadsPerMonth: 4, secondaryNiches: ["nutrition"], primaryNiche: "fitness", stage: "established", subscribers: 184_000 });
    expect(edited.data.creator.campaignAssumptions).toMatchObject(saved);
    const audience = (await call(cl, "GET", `/audience/${creatorId}`)).data.audience;
    expect(audience.geography).toEqual(establishedGeography);
    expect(audience.ageDistribution).toMatchObject({ "25-34": 0.42 });

    // A partial assumption change merges into the saved ones.
    const ctr = await call(cl, "PATCH", `/creators/${creatorId}`, { campaignAssumptions: { ctr: 0.012 } });
    expect(ctr.data.creator.campaignAssumptions).toMatchObject({ ...saved, ctr: 0.012 });

    // A one-off forecast tweak keeps the saved placement, window and fee.
    const f = (await call(cl, "POST", "/forecasts/estimate", { creatorId, sponsorId: "factor", assumptions: { ctr: 0.02 } })).data.forecast;
    expect(f.assumptions).toMatchObject({ placement: "dedicated", windowDays: 60, guaranteedFeeMinor: 150_000, ctr: 0.02 });

    // Restore the defaults for the rest of the journey.
    await call(cl, "PATCH", `/creators/${creatorId}`, { campaignAssumptions: { placement: "integration", windowDays: 30, guaranteedFeeMinor: 0, campaignCostsMinor: 0, ctr: null } });
  });

  it("runs discovery, hitlist, outreach and campaign results within the free plan", async () => {
    expect((await call(cl, "GET", `/discovery/context?creatorId=${creatorId}`)).status).toBe(200);
    expect((await call(cl, "GET", `/overview?creatorId=${creatorId}`)).status).toBe(200);
    expect((await call(cl, "GET", `/content/${creatorId}`)).status).toBe(200);
    const sponsors = (await call(cl, "GET", "/sponsors?limit=300")).data.sponsors.map((s: { id: string }) => s.id);
    for (const id of sponsors.slice(0, 30)) expect([200, 201]).toContain((await call(cl, "POST", "/hitlist", { creatorId, sponsorId: id })).status);
    const hl = await call(cl, "GET", `/hitlist?creatorId=${creatorId}&sort=expected_earnings`);
    expect(hl.status).toBe(200);
    expect((await call(cl, "POST", "/hitlist/recalculate", { creatorId })).status).toBeLessThan(300);

    const op = await call(cl, "POST", "/outreach/opportunities", { creatorId, sponsorId: "factor" });
    expect(op.status).toBe(201);
    const draft = await call(cl, "POST", `/outreach/${op.data.opportunity.id}/generate-draft`, { kind: "initial_inquiry" });
    expect(draft.status).toBe(200);
    // The pitch uses the channel's own name and numbers, and promises nothing.
    expect(draft.data.draft.body).toContain("Iron & Oats");
    expect(draft.data.draft.body).not.toMatch(/guarantee/i);
    expect(draft.data.mailto).toMatch(/^mailto:/);

    expect((await call(cl, "PATCH", `/outreach/opportunities/${op.data.opportunity.id}`, { stage: "secured", agreedPayoutMinor: 2500, agreedGuaranteedFeeMinor: 0 })).status).toBe(200);
    const cp = await call(cl, "POST", "/campaigns", { opportunityId: op.data.opportunity.id, sponsorId: "factor", publishedAt: "2026-09-01T00:00:00Z" });
    expect(cp.status, JSON.stringify(cp.data)).toBe(201);
    const before = (await call(cl, "POST", "/forecasts/estimate", { creatorId, sponsorId: "factor" })).data.forecast;
    const obs = await call(cl, "POST", `/campaigns/${cp.data.id}/observations`, { hits: 46_800, outboundClicks: 1_310, sales: 74, approvedConversions: 70, maturity: "mature" });
    expect(obs.status, JSON.stringify(obs.data)).toBe(201);
    const after = (await call(cl, "POST", "/forecasts/estimate", { creatorId, sponsorId: "factor" })).data.forecast;
    // The creator's own result now drives the click-through stage for this merchant.
    const clicks = after.stages.find((s: Stage) => s.key === "clicks") as Stage;
    expect(clicks.evidence).toBe("creator_observed");
    expect((before.stages.find((s: Stage) => s.key === "clicks") as Stage).evidence).not.toBe("creator_observed");
    expect(JSON.stringify(after.stages)).not.toBe(JSON.stringify(before.stages));
    expect(after.expectedHits).toBe(before.expectedHits); // results don't change view history

    for (const path of ["/campaigns", "/campaigns/summary", `/campaigns/${cp.data.id}`, `/campaigns/validation/${creatorId}`, "/outreach/opportunities", "/outreach/tasks", "/account/export", "/me"]) {
      expect((await call(cl, "GET", path)).status, path).toBe(200);
    }
  });

  it("imports a second year of history in one request and stays within budget", async () => {
    const older = establishedVideos(new Date(NOW.getTime() - 540 * 86_400_000), 400).map((v) => ({ ...v, externalId: `old-${v.externalId}` }));
    const r = await call(cl, "POST", "/audience/import", { kind: "videos", creatorId, filename: "older.csv", rows: older, rejected: [] });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    // Videos older than ~400 days don't drag the estimate: hits are unchanged.
    const f = (await call(cl, "POST", "/forecasts/estimate", { creatorId, sponsorId: "factor" })).data.forecast;
    expect(f.expectedHits).toBe(Math.round(matureMedian(profile.videos, NOW).median));
  });

  it("recorded every route's cost", () => {
    // Printed so the budget table in IMPLEMENTATION_STATUS.md can be refreshed from a test run.
    const worst = new Map<string, { queries: number; params: number }>();
    for (const b of budget) {
      const w = worst.get(b.route) ?? { queries: 0, params: 0 };
      worst.set(b.route, { queries: Math.max(w.queries, b.queries), params: Math.max(w.params, b.params) });
    }
    if (process.env.PRINT_BUDGET) console.table([...worst].map(([route, w]) => ({ route, ...w })).sort((a, b) => b.queries - a.queries));
    expect(worst.size).toBeGreaterThan(20);
  });
});

describe("new-creator path (Beta)", () => {
  it("labels hits as the creator's assumption until there is history, then uses the history", async () => {
    const { app } = await makeApp({ now: () => NOW });
    const cl = new Client(app);
    await cl.signup("new@example.com", "correct horse battery staple", "New Creator");
    const firstVideos = establishedVideos(NOW, 3); // 4, 13 and 22 days old
    const created = await call(cl, "POST", "/creators", { ...establishedProfile(NOW), channelName: "Day One", medianViews: 900_000, stage: "new", videos: firstVideos, videoSource: "manual" });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const id = created.data.creator.id;
    expect(created.data.creator.stage).toBe("new");

    const f = (await call(cl, "POST", "/forecasts/estimate", { creatorId: id, sponsorId: "factor" })).data.forecast;
    const hits = f.stages.find((s: Stage) => s.key === "hits") as Stage;
    expect(hits.evidence).toBe("user_assumption");
    expect(f.status).not.toBe("forecast"); // never presented as an evidence-backed forecast
    // A hopeful 900k expectation is capped by what the first three videos actually did.
    const firstMedian = [...firstVideos.map((v) => v.views)].sort((a, b) => a - b)[1]!;
    expect(f.expectedHits).toBe(firstMedian);
    expect((await call(cl, "GET", `/discovery/context?creatorId=${id}`)).data.creator.creatorCtx.stage).toBe("new");

    // Switching to established uses the profile's numbers as observed again.
    expect((await call(cl, "PATCH", `/creators/${id}`, { stage: "established" })).data.creator.stage).toBe("established");
    const g = (await call(cl, "POST", "/forecasts/estimate", { creatorId: id, sponsorId: "factor" })).data.forecast;
    expect((g.stages.find((s: Stage) => s.key === "hits") as Stage).evidence).toBe("creator_observed");
  });
});
