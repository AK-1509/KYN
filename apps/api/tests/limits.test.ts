/**
 * Cloudflare Workers Free plan: at most 50 D1 queries per invocation (a batch counts as one) and
 * at most 100 bound parameters per query. These tests keep heavy requests within those limits.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { TERMS_VERSION } from "@kyn/shared";
import { Client, makeApp, queryCounter } from "./harness";

const FREE_PLAN_QUERY_LIMIT = 50;

async function measured<T>(fn: () => Promise<T>): Promise<{ result: T; queries: number }> {
  queryCounter.count = 0;
  const result = await fn();
  return { result, queries: queryCounter.count };
}

describe("free-plan D1 budget", () => {
  let cl: Client;
  let creatorId: string;
  let sponsorIds: string[];

  beforeAll(async () => {
    const { app } = await makeApp();
    cl = new Client(app);
    await cl.signup("budget@example.com", "correct horse battery staple", "B");
    creatorId = (await cl.post("/creators", { creatorName: "B", channelName: "Budget", platform: "youtube", subscribers: 90000, medianViews: 30000, uploadsPerMonth: 4, primaryNiche: "fitness", secondaryNiches: [], geography: { US: 1 }, scenarioCtr: 0.02 })).data.creator.id;
    sponsorIds = (await cl.get("/sponsors?limit=300")).data.sponsors.map((s: { id: string }) => s.id);
  });

  it("imports 1,000 videos within the budget", async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ title: `Home workout ${i} with protein tips`, description: "Dumbbells and meal prep", views: 1000 + i }));
    const { result, queries } = await measured(() => cl.post("/audience/import", { kind: "videos", creatorId, rows, rejected: [] }));
    expect(result.status).toBe(200);
    expect(queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    const { queries: q2 } = await measured(() => cl.post(`/content/${creatorId}/reclassify`));
    expect(q2).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
  });

  it("lists, recommends and forecasts the whole catalog within the budget", async () => {
    for (const path of [`/sponsors?creatorId=${creatorId}`, `/overview?creatorId=${creatorId}`, `/audience/${creatorId}`, `/audience/${creatorId}/sponsorships`, `/content/${creatorId}`]) {
      const { result, queries } = await measured(() => cl.get(path));
      expect(result.status, path).toBe(200);
      expect(queries, path).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    }
    const { queries } = await measured(() => cl.post("/discovery/recommend", { creatorId, limit: 30 }));
    expect(queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
  });

  it("recalculates a 40-sponsor hitlist within the budget", async () => {
    for (const id of sponsorIds.slice(0, 40)) expect([200, 201]).toContain((await cl.post("/hitlist", { creatorId, sponsorId: id })).status);
    const list = await measured(() => cl.get(`/hitlist?creatorId=${creatorId}`));
    expect(list.queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    const { result, queries } = await measured(() => cl.post("/hitlist/recalculate", { creatorId }));
    expect(result.status).toBe(200);
    expect(result.data.updated).toBe(40);
    expect(queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    const csv = await measured(() => cl.get(`/hitlist/export?creatorId=${creatorId}`));
    expect(csv.queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
  });

  it("imports 200 past sponsorships (new and catalog brands) within the budget", async () => {
    const brands = await measured(() => cl.get("/sponsors/brands"));
    expect(brands.result.status).toBe(200);
    expect(brands.queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    const catalog = brands.result.data.brands as Array<{ id: string; name: string }>;
    const deals = Array.from({ length: 200 }, (_, i) => ({
      brand: i % 2 ? catalog[i % catalog.length]!.name : `Imported Brand ${i}`,
      date: new Date(Date.UTC(2023, 0, 1) + i * 86_400_000).toISOString(),
      videoTitle: `Video ${i}`,
      family: "sales",
      views: 20000 + i,
      clicks: 300,
      sales: 9,
      feeMinor: 150000,
      currency: "USD",
      attribution: "affiliate_link",
    }));
    const { result, queries } = await measured(() => cl.post("/campaigns/history", { creatorId, deals }));
    expect(result.status).toBe(201);
    expect(result.data.created).toHaveLength(200);
    expect(queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
  });

  it("never binds more than 100 parameters in one statement (D1 limit)", () => {
    expect(queryCounter.maxParams).toBeGreaterThan(0);
    expect(queryCounter.maxParams).toBeLessThanOrEqual(100);
  });

  it("records final campaign results (with hitlist recalibration) within the budget", async () => {
    const op = await cl.post("/outreach/opportunities", { creatorId, sponsorId: sponsorIds[0] });
    await cl.patch(`/outreach/opportunities/${op.data.opportunity.id}`, { stage: "secured", agreedPayoutMinor: 2000 });
    const cp = await cl.post("/campaigns", { opportunityId: op.data.opportunity.id, sponsorId: sponsorIds[0] });
    expect(cp.status).toBe(201);
    const { result, queries } = await measured(() => cl.post(`/campaigns/${cp.data.id}/observations`, { hits: 40000, outboundClicks: 900, sales: 30, approvedConversions: 28, maturity: "mature" }));
    expect(result.status).toBe(201);
    expect(queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    for (const path of ["/campaigns", "/campaigns/summary", `/campaigns/${cp.data.id}`, `/campaigns/validation/${creatorId}`, "/outreach/opportunities", "/outreach/tasks", `/outreach/${op.data.opportunity.id}`, "/account/export"]) {
      const r = await measured(() => cl.get(path));
      expect(r.result.status, path).toBe(200);
      expect(r.queries, path).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    }
    const draft = await measured(() => cl.post(`/outreach/${op.data.opportunity.id}/generate-draft`, { kind: "initial_inquiry" }));
    expect(draft.queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
  });

  it("answers the account consent routes within the budget", async () => {
    for (const [method, path, body] of [
      ["GET", "/me", undefined],
      ["PUT", "/account/terms", { version: TERMS_VERSION }],
      ["PUT", "/account/data-sharing", { share: true }],
      ["PUT", "/account/data-sharing", { share: false }],
    ] as const) {
      const r = await measured(() => cl.req(method, path, body));
      expect(r.result.status, path).toBe(200);
      expect(r.queries, path).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    }
  });

  it("looks up a channel and creates a profile with its videos within the budget", async () => {
    const feed = `<feed><title>Budget</title>${Array.from({ length: 15 }, (_, i) => `<entry><yt:videoId>vid${String(i).padStart(8, "0")}</yt:videoId><title>Workout ${i}</title><published>2026-01-0${(i % 9) + 1}T00:00:00Z</published><media:statistics views="${1000 + i}"/></entry>`).join("")}</feed>`;
    const fetchImpl = (async () => new Response(feed)) as unknown as typeof fetch;
    const { app } = await makeApp({ fetchImpl });
    const yt = new Client(app);
    await yt.signup("budget-yt@example.com", "correct horse battery staple", "Y");
    const look = await measured(() => yt.post("/integrations/youtube/lookup", { url: "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv" }));
    expect(look.result.status, JSON.stringify(look.result.data)).toBe(200);
    expect(look.queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
    const videos = Array.from({ length: 500 }, (_, i) => ({ title: `Home workout ${i}`, views: 1000 + i, publishedAt: "2026-01-01T00:00:00Z", externalId: `v${i}` }));
    const create = await measured(() => yt.post("/creators", { creatorName: "Y", channelName: "Budget", platform: "youtube", medianViews: 1200, primaryNiche: "fitness", videos, videoSource: "youtube_link" }));
    expect(create.result.status).toBe(201);
    expect(create.queries).toBeLessThanOrEqual(FREE_PLAN_QUERY_LIMIT);
  });
});
