/**
 * The web app lists, searches and recommends sponsors in the browser (apps/web/src/lib/localDiscovery.ts)
 * from the static public catalog plus GET /discovery/context. These tests check that this produces
 * exactly what the Worker's own routes return, so moving the work to the browser changes no result.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { exportPublicCatalog } from "../src/services/catalog-export";
import { listSchema, localList, localRecommend, type DiscoveryContext, type PublicCatalog } from "../src/services/catalog-view";
import { getOwnedCreator, loadContentVerticals, loadCreatorContext, loadDiscoveryCreator, loadOutcomes } from "../src/services/workspace";
import { schema, type DB } from "../src/db";
import { eq } from "drizzle-orm";
import { Client, makeApp, queryCounter } from "./harness";

const NOW = new Date("2026-12-01T12:00:00Z");

describe("browser-side discovery matches the Worker", () => {
  let cl: Client;
  let creatorId: string;
  let pub: PublicCatalog;
  let ctx: DiscoveryContext;
  let db: DB;
  let userId: string;

  beforeAll(async () => {
    const made = await makeApp({ now: () => NOW });
    const app = made.app;
    db = made.db;
    cl = new Client(app);
    await cl.signup("local@example.com", "correct horse battery staple", "Local");
    creatorId = (
      await cl.post("/creators", { creatorName: "L", channelName: "LocalFit", platform: "youtube", subscribers: 150000, medianViews: 42000, uploadsPerMonth: 4, primaryNiche: "fitness", secondaryNiches: ["nutrition"], geography: { US: 0.7, GB: 0.3 }, scenarioCtr: 0.02 })
    ).data.creator.id;
    // Private rows, a saved sponsor and classified content, so every input to the views is exercised.
    expect((await cl.post("/sponsors/submit", { brandName: "Zeta Private Shakes", productVertical: "supplements", compensationModels: ["hybrid"], guaranteedFeeMinor: 40000, commissionPct: 12, contactEmail: "partners@zeta-shakes.example", priceMinMinor: 3900 })).status).toBe(201);
    expect((await cl.post("/sponsors/submit", { brandName: "Alpha Private Apps", productVertical: "productivity_software", conversionEvent: "trial", targetMarkets: ["GB"] })).status).toBe(201);
    const rows = Array.from({ length: 30 }, (_, i) => ({ title: `Budget meal prep and protein ${i}`, description: "Supplements, groceries and home workouts", views: 20000 + i * 500 }));
    expect((await cl.post("/audience/import", { kind: "videos", creatorId, rows, rejected: [] })).status).toBe(200);
    const first = (await cl.get("/sponsors?limit=5")).data.sponsors[0];
    expect((await cl.post("/hitlist", { creatorId, sponsorId: first.id })).status).toBe(201);

    userId = (await cl.get("/me")).data.user.id;
    pub = await exportPublicCatalog(db);
    const r = await cl.get(`/discovery/context?creatorId=${creatorId}&catalogVersion=${pub.catalogVersion}&catalogCount=${pub.sponsors.length}`);
    expect(r.status).toBe(200);
    ctx = r.data;
  });

  it("ships a browser catalog generated from the current seed (run `pnpm seed:sponsors` if this fails)", () => {
    const shipped = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../web/src/generated/catalog.json"), "utf8"));
    expect(shipped).toEqual(JSON.parse(JSON.stringify(pub)));
  });

  it("reports whether the shipped catalog matches the database", async () => {
    expect(ctx.catalog.matches).toBe(true);
    expect(ctx.own.sponsors.map((s) => s.brandName).sort()).toEqual(["Alpha Private Apps", "Zeta Private Shakes"]);
    const stale = await cl.get(`/discovery/context?catalogVersion=catalog-other&catalogCount=${pub.sponsors.length}`);
    expect(stale.data.catalog.matches).toBe(false);
    expect(stale.data.creator).toBeNull();
    const fewer = await cl.get(`/discovery/context?catalogVersion=${pub.catalogVersion}&catalogCount=${pub.sponsors.length - 1}`);
    expect(fewer.data.catalog.matches).toBe(false);
  });

  it("ships benchmarks in the static catalog, under its version, and leaves them out of the context", () => {
    expect(pub.benchmarks.length).toBeGreaterThan(0);
    expect(ctx.creator).not.toBeNull();
    expect(ctx.creator).not.toHaveProperty("benchmarks");
    expect(ctx.creator!.creatorCtx.videos.length).toBeGreaterThan(0);
  });

  const cases: Array<Record<string, string>> = [
    {},
    { limit: "20" },
    { q: "protein" },
    { q: "PRIVATE" },
    { q: "fit", limit: "20" },
    { industry: "software" },
    { vertical: "supplements" },
    { market: "gb" },
    { verifiedOnly: "true" },
    { status: "prospective" },
    { programType: "affiliate" },
    { compensation: "percent_of_sale" },
    { hasContact: "1" },
  ];

  for (const params of cases) {
    for (const withCreator of [false, true]) {
      it(`GET /sponsors ${JSON.stringify(params)}${withCreator ? " with forecasts" : ""}`, async () => {
        const query = { ...params, ...(withCreator ? { creatorId } : {}) };
        const server = await cl.get(`/sponsors?${new URLSearchParams(query)}`);
        expect(server.status).toBe(200);
        const local = localList(pub, ctx, listSchema.parse(query), NOW);
        expect(JSON.parse(JSON.stringify(local))).toEqual(server.data);
      });
    }
  }

  it("POST /discovery/search with hasForecast", async () => {
    const query = { creatorId, hasForecast: "true", q: "e" };
    const server = await cl.post("/discovery/search", { creatorId, hasForecast: "true", q: "e" });
    expect(server.status).toBe(200);
    expect(server.data.sponsors.length).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(localList(pub, ctx, listSchema.parse(query), NOW)))).toEqual(server.data);
  });

  it("POST /discovery/recommend", async () => {
    for (const limit of [6, 12]) {
      const server = await cl.post("/discovery/recommend", { creatorId, limit });
      expect(server.status).toBe(200);
      expect(server.data.sponsors.length).toBeGreaterThan(0);
      expect(JSON.parse(JSON.stringify(localRecommend(pub, ctx, creatorId, limit, NOW)))).toEqual(server.data);
    }
  });

  it("marks saved sponsors the same way", () => {
    const local = localList(pub, ctx, listSchema.parse({ creatorId }), NOW);
    expect(local.sponsors.filter((s) => (s as { saved?: boolean }).saved).length).toBe(1);
  });

  it("serves the context within the free-plan query budget and never another user's rows", async () => {
    queryCounter.count = 0;
    const r = await cl.get(`/discovery/context?creatorId=${creatorId}&catalogVersion=${pub.catalogVersion}&catalogCount=${pub.sponsors.length}`);
    expect(r.status).toBe(200);
    expect(queryCounter.count).toBeLessThanOrEqual(15);
    const other = new Client(cl.app);
    await other.signup("other@example.com", "correct horse battery staple", "Other");
    const theirs = await other.get(`/discovery/context?creatorId=${creatorId}`);
    expect(theirs.status).toBe(404);
    const mine = await other.get(`/discovery/context`);
    expect(mine.data.own.sponsors).toEqual([]);
    expect(mine.data.own.contacts).toEqual([]);
    expect((await new Client(cl.app).get("/discovery/context")).status).toBe(401);
  });

  // Last, because it adds a campaign, which changes the forecasts the tests above compare.
  it("loads the creator in one statement with exactly the separate loaders' values, outcomes included", async () => {
    const check = async () => {
      const row = await getOwnedCreator(db, userId, creatorId);
      const got = await loadDiscoveryCreator(db, userId, creatorId);
      expect(got.creatorCtx).toStrictEqual(await loadCreatorContext(db, row));
      expect(got.creatorCtx.videos.length).toBe(30);
      expect(got.primaryNiche).toBe(row.primaryNiche);
      expect(got.secondaryNiches).toStrictEqual(row.secondaryNiches);
      expect(got.campaignAssumptions).toStrictEqual(row.campaignAssumptions);
      expect([...got.contentVerticals].sort()).toStrictEqual([...(await loadContentVerticals(db, creatorId))].sort());
      expect(got.contentVerticals.length).toBeGreaterThan(0);
      const hits = await db.select({ s: schema.creatorHitlists.sponsorId }).from(schema.creatorHitlists).where(eq(schema.creatorHitlists.creatorId, creatorId)).all();
      expect([...got.savedSponsorIds].sort()).toStrictEqual(hits.map((h) => h.s).sort());
      return got;
    };
    expect((await check()).hasCampaigns).toBe(false);

    const op = (await cl.post("/outreach/opportunities", { creatorId, sponsorId: "factor" })).data.opportunity.id;
    expect((await cl.patch(`/outreach/opportunities/${op}`, { stage: "secured", agreedPayoutMinor: 2500, agreedGuaranteedFeeMinor: 0 })).status).toBe(200);
    const cp = (await cl.post("/campaigns", { opportunityId: op, sponsorId: "factor" })).data.id;
    expect((await cl.post(`/campaigns/${cp}/observations`, { hits: 54200, outboundClicks: 1420, sales: 81, approvedConversions: 81, maturity: "mature" })).status).toBe(201);
    expect((await check()).hasCampaigns).toBe(true);

    const fresh = (await cl.get(`/discovery/context?creatorId=${creatorId}&catalogVersion=${pub.catalogVersion}&catalogCount=${pub.sponsors.length}`)).data as DiscoveryContext;
    expect(fresh.creator!.outcomes).toStrictEqual(JSON.parse(JSON.stringify(await loadOutcomes(db, userId, creatorId))));
    expect(fresh.creator!.outcomes.length).toBe(1);
    const server = await cl.get(`/sponsors?creatorId=${creatorId}&limit=300`);
    expect(JSON.parse(JSON.stringify(localList(pub, fresh, listSchema.parse({ creatorId, limit: "300" }), NOW)))).toStrictEqual(server.data);
  });
});
