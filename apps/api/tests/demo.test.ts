import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq, like } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { schema } from "../src/db";
import { DEMO_CAMPAIGN_ID, DEMO_NOW, DEMO_USER_ID, seedDemo } from "../src/demo/seed";
import { clearBenchmarkCache } from "../src/services/workspace";
import { drizzleSqlJs } from "../src/sqljs";
import { Client, makeDb } from "./harness";

async function demoWorkspace(opts: { withRegistry?: boolean } = {}) {
  const sqlite = await makeDb();
  const db = drizzleSqlJs(sqlite);
  if (opts.withRegistry) {
    // Simulates a regenerated catalog seed that includes the real benchmark registry.
    const registry = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../packages/intelligence/benchmarks/registry.json"), "utf8")) as Array<Record<string, unknown>>;
    for (const b of registry)
      await db.insert(schema.marketingBenchmarks).values({
        id: String(b.id),
        source: String(b.source),
        sourceUrl: String(b.sourceUrl),
        funnelStage: String(b.funnelStage),
        acquisitionChannel: String(b.acquisitionChannel),
        productVertical: (b.productVertical as string | null) ?? null,
        rate: (b.rate as number | null) ?? null,
        evidenceClass: String(b.evidenceClass),
        record: b,
      }).onConflictDoNothing();
  } else {
    // Baseline without any real benchmarks (the regenerated seed may already include them).
    sqlite.run("DELETE FROM marketing_benchmarks");
  }
  clearBenchmarkCache();
  const { userId, creatorId } = await seedDemo(db, { now: DEMO_NOW });
  const app = createApp(() => db, { mode: "demo", demoUserId: DEMO_USER_ID, now: () => DEMO_NOW });
  return { db, app, client: new Client(app), userId, creatorId };
}

type Item = { sponsorId: string; brandName: string; rank: number; forecast: { expectedApproved: number; netEarningsMinor: number; family: string; status: string } };

const SALES: Array<[string, number, number]> = [
  ["Everyday Dose", 184, 184000],
  ["Factor", 156, 156000],
  ["MANSCAPED", 112, 112000],
  ["Scentbird", 88, 88000],
  ["NordVPN", 61, 122000],
  ["Raycon", 42, 63000],
];

const summary = (groups: Record<string, Item[]>) =>
  Object.fromEntries(Object.entries(groups).map(([g, list]) => [g, list.map((i) => [i.brandName, i.forecast.expectedApproved, i.forecast.netEarningsMinor])]));

describe("demo workspace", () => {
  it("reproduces the demo hitlist with the real engine, grouped by conversion family", async () => {
    const { client, creatorId } = await demoWorkspace();
    expect(creatorId).toBeTruthy();
    const r = await client.get(`/hitlist?creatorId=${creatorId}`);
    expect(r.status).toBe(200);
    const groups = r.data.groups as Record<string, Item[]>;
    expect(r.data.total).toBe(7);
    expect(r.data.needsMoreData).toHaveLength(0);
    // Sales family, ranked by expected approved sales.
    expect(groups.sales!.map((i) => i.brandName)).toEqual(SALES.map((s) => s[0]));
    groups.sales!.forEach((it, idx) => {
      const [, sales, earnings] = SALES[idx]!;
      expect(it.rank).toBe(idx + 1);
      expect(it.forecast.family).toBe("sales");
      expect(it.forecast.expectedApproved).toBe(sales);
      expect(it.forecast.netEarningsMinor).toBe(earnings);
      expect(it.sponsorId).toMatch(/^demo-/);
    });
    // Installs are a separate family and never mixed into the sales ranking.
    expect(groups.installs!.map((i) => i.brandName)).toEqual(["RAID: Shadow Legends"]);
    expect(groups.installs![0]!.forecast.family).toBe("installs");
    expect(groups.installs![0]!.forecast.expectedApproved).toBe(18);
    expect(groups.installs![0]!.forecast.netEarningsMinor).toBe(36000);
    expect(groups.subscriptions).toHaveLength(0);
    expect(groups.leads).toHaveLength(0);
  });

  it("personalises Everyday Dose from the completed campaign (Beta-Binomial, m = 200)", async () => {
    const { client, creatorId } = await demoWorkspace();
    const r = await client.get(`/hitlist?creatorId=${creatorId}`);
    const ed = (r.data.groups.sales as Array<Item & { forecast: { stages: Array<{ key: string; rate: number; evidence: string; bayes: { k: number; n: number; m: number } | null }> } }>)[0]!;
    const conv = ed.forecast.stages.find((s) => s.key === "conversions")!;
    expect(conv.evidence).toBe("creator_observed");
    expect(conv.bayes).toMatchObject({ k: 84, n: 1420, m: 200 });
    const clicks = ed.forecast.stages.find((s) => s.key === "clicks")!;
    expect(clicks.bayes).toMatchObject({ k: 1420, n: 54200, m: 200 });
  });

  it("serves the completed Everyday Dose campaign", async () => {
    const { client } = await demoWorkspace();
    const r = await client.get(`/campaigns/${DEMO_CAMPAIGN_ID}`);
    expect(r.status).toBe(200);
    expect(r.data.campaign.status).toBe("completed");
    expect(r.data.campaign.guaranteedFeeMinor).toBe(0);
    expect(r.data.campaign.campaignCostsMinor).toBe(0);
    expect(r.data.campaign.payoutPerConversionMinor).toBe(2500);
    expect(r.data.metrics).toMatchObject({ hits: 54200, clicks: 1420, approved: 81, netMinor: 202500, maturity: "mature" });
    expect(r.data.sponsor.brandName).toBe("Everyday Dose");
    expect(r.data.originalForecast).not.toBeNull();
  });

  it("gives every module content", async () => {
    const { client, creatorId } = await demoWorkspace();
    const opps = (await client.get(`/outreach/opportunities?creatorId=${creatorId}`)).data.opportunities as Array<{ brandName: string; stage: string }>;
    const stage = (b: string) => opps.find((o) => o.brandName === b)?.stage;
    expect(stage("Everyday Dose")).toBe("completed");
    expect(stage("Factor")).toBe("in_discussion");
    expect(stage("MANSCAPED")).toBe("contacted");
    expect(stage("NordVPN")).toBe("shortlisted");
    const tasks = (await client.get("/outreach/tasks")).data.tasks as Array<{ brandName: string }>;
    expect(tasks.some((t) => t.brandName === "MANSCAPED")).toBe(true);
    const creators = (await client.get("/creators")).data.creators;
    expect(creators[0]).toMatchObject({ creatorName: "AK", channelName: "VestigialHeart", platform: "youtube", subscribers: 170000, primaryNiche: "fitness" });
    const audience = (await client.get(`/audience/${creatorId}`)).data;
    expect(audience).toBeTruthy();
    const discover = (await client.get("/sponsors")).data.sponsors as Array<{ brandName: string; isFictional: boolean }>;
    expect(discover.filter((s) => s.brandName === "Factor")).toHaveLength(1);
    expect(discover.find((s) => s.brandName === "Factor")!.isFictional).toBe(true);
    expect(discover.filter((s) => !s.isFictional).length).toBeGreaterThan(50);
  });

  it("labels every demo sponsor and program fictional and keeps them private to the demo user", async () => {
    const { db } = await demoWorkspace();
    const sponsors = await db.select().from(schema.sponsors).where(like(schema.sponsors.id, "demo-%")).all();
    expect(sponsors).toHaveLength(7);
    for (const s of sponsors) {
      expect(s.isFictional).toBe(true);
      expect(s.ownerUserId).toBe(DEMO_USER_ID);
      expect(s.description).toMatch(/fictional/i);
    }
    const programs = await db.select().from(schema.sponsorPrograms).where(like(schema.sponsorPrograms.sponsorId, "demo-%")).all();
    expect(programs).toHaveLength(7);
    for (const p of programs) {
      expect(p.isFictional).toBe(true);
      expect(p.termsExcerpt).toMatch(/fictional/i);
      expect((p.demoAssumptions as { label?: string }).label).toBe("Fictional demo assumption");
    }
    // The real catalog rows for the seven brands are gone from this demo database only.
    for (const id of ["everyday-dose", "factor", "manscaped", "scentbird", "nordvpn", "raycon", "raid-shadow-legends"])
      expect(await db.select().from(schema.sponsors).where(eq(schema.sponsors.id, id)).get()).toBeUndefined();

    // A real (non-demo) user on the same database never sees demo records.
    const prod = createApp(() => db, { mode: "production" });
    const other = new Client(prod);
    expect((await other.post("/auth/signup", { email: "real@example.com", password: "correct horse battery staple", name: "Real" })).status).toBe(201);
    expect((await other.get("/sponsors/demo-factor")).status).toBe(404);
    const list = (await other.get("/sponsors")).data.sponsors as Array<{ id: string; isFictional: boolean }>;
    expect(list.some((s) => s.id.startsWith("demo-") || s.isFictional)).toBe(false);
  });

  it("keeps the demo figures when real benchmarks are present (fictional programs never blend real benchmarks)", async () => {
    const plain = await demoWorkspace();
    const withReg = await demoWorkspace({ withRegistry: true });
    expect((await withReg.client.get("/benchmarks")).data.benchmarks.length).toBeGreaterThan(0);
    const ra = await plain.client.get(`/hitlist?creatorId=${plain.creatorId}`);
    const rb = await withReg.client.get(`/hitlist?creatorId=${withReg.creatorId}`);
    expect(summary(rb.data.groups)).toEqual(summary(ra.data.groups));
    clearBenchmarkCache();
  });

  it("is deterministic", async () => {
    const a = await demoWorkspace();
    const b = await demoWorkspace();
    const ra = await a.client.get(`/hitlist?creatorId=${a.creatorId}`);
    const rb = await b.client.get(`/hitlist?creatorId=${b.creatorId}`);
    expect(summary(ra.data.groups)).toEqual(summary(rb.data.groups));
    expect(ra.data.groups.sales.map((i: { forecastId: string }) => i.forecastId)).toEqual(rb.data.groups.sales.map((i: { forecastId: string }) => i.forecastId));
    // Seeding twice is a no-op.
    expect(await seedDemo(a.db, { now: DEMO_NOW })).toEqual({ userId: a.userId, creatorId: a.creatorId });
  });
});
