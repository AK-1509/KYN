import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { assumptionsSchema, forecastRequestSchema, toCsv, CONVERSION_FAMILY_LABELS, EVIDENCE_TEXT } from "@kyn/shared";
import { explainRankingChanges, rankHitlist, type Forecast, type HitlistSort } from "@kyn/intelligence";
import type { AppEnv } from "../context";
import { schema, inIds, runBatch } from "../db";
import { body, notFound } from "../middleware/errors";
import { newId } from "../services/crypto";
import { MODEL_VERSION, forecastContext, forecastFor, forecastMany, getOwnedSnapshot, insertSnapshots, rawSnapshotsByIds, relinkHitlist, saveSnapshot, snapshotRecord, snapshotsByIds, type SnapshotRecord } from "../services/forecasts";
import { getOwnedCreator, getVisibleSponsor, loadBenchmarks, loadContacts, loadSponsorBundle } from "../services/workspace";
import { serializeSponsor, sponsorsByIds } from "./sponsors";

export const forecastRoutes = new Hono<AppEnv>();

/* ------------------------------ Forecasts ------------------------------ */

forecastRoutes.post("/forecasts/estimate", async (c) => {
  const b = await body(c, forecastRequestSchema);
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, b.creatorId);
  const { forecast } = await forecastFor(c.var.db, c.var.user!.id, creator, b.sponsorId, { programId: b.programId, assumptions: b.assumptions, now: c.var.config.now?.() });
  return c.json({ forecast });
});

/** Everything the browser needs to recompute forecasts locally while sliders move. */
forecastRoutes.get("/forecasts/context", async (c) => {
  const creatorId = c.req.query("creatorId");
  const sponsorId = c.req.query("sponsorId");
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, creatorId);
  const ctx = await forecastContext(c.var.db, c.var.user!.id, creator);
  let sponsor = null;
  if (sponsorId) {
    const s = await getVisibleSponsor(c.var.db, c.var.user!.id, sponsorId);
    const bundle = await loadSponsorBundle(c.var.db, [s.id]);
    sponsor = { row: s, ...bundle };
  }
  return c.json({ creator: ctx.creatorCtx, benchmarks: ctx.benchmarks, outcomes: ctx.outcomes, campaignAssumptions: creator.campaignAssumptions, sponsor });
});

forecastRoutes.post("/forecasts/save", async (c) => {
  const b = await body(c, forecastRequestSchema.extend({ label: z.string().max(120).optional() }));
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, b.creatorId);
  const { forecast } = await forecastFor(c.var.db, c.var.user!.id, creator, b.sponsorId, { programId: b.programId, assumptions: b.assumptions, now: c.var.config.now?.() });
  const id = await saveSnapshot(c.var.db, c.var.user!.id, creator, forecast, "saved", b.label);
  return c.json({ id, forecast }, 201);
});

forecastRoutes.get("/forecasts", async (c) => {
  const creatorId = c.req.query("creatorId");
  const sponsorId = c.req.query("sponsorId");
  const conds = [eq(schema.forecastSnapshots.userId, c.var.user!.id), eq(schema.forecastSnapshots.kind, "saved")];
  if (creatorId) conds.push(eq(schema.forecastSnapshots.creatorId, creatorId));
  if (sponsorId) conds.push(eq(schema.forecastSnapshots.sponsorId, sponsorId));
  const rows = await c.var.db
    .select({
      id: schema.forecastSnapshots.id,
      sponsorId: schema.forecastSnapshots.sponsorId,
      label: schema.forecastSnapshots.label,
      createdAt: schema.forecastSnapshots.createdAt,
      expectedApproved: schema.forecastSnapshots.expectedApproved,
      netEarningsMinor: schema.forecastSnapshots.netEarningsMinor,
      currency: schema.forecastSnapshots.currency,
      status: schema.forecastSnapshots.status,
      family: schema.forecastSnapshots.family,
      brandName: schema.sponsors.brandName,
    })
    .from(schema.forecastSnapshots)
    .leftJoin(schema.sponsors, eq(schema.sponsors.id, schema.forecastSnapshots.sponsorId))
    .where(and(...conds))
    .orderBy(desc(schema.forecastSnapshots.createdAt))
    .limit(100)
    .all();
  return c.json({ forecasts: rows });
});

forecastRoutes.get("/forecasts/:id", async (c) => {
  const row = await getOwnedSnapshot(c.var.db, c.var.user!.id, c.req.param("id"));
  if (!row) throw notFound("Forecast");
  const sponsor = await c.var.db.select({ brandName: schema.sponsors.brandName }).from(schema.sponsors).where(eq(schema.sponsors.id, row.sponsorId)).get();
  return c.json({ snapshot: { ...row, brandName: sponsor?.brandName ?? null } });
});

forecastRoutes.post("/forecasts/compare", async (c) => {
  const b = await body(c, z.object({ creatorId: z.string(), sponsorIds: z.array(z.string()).min(1).max(3), assumptions: assumptionsSchema.partial().optional() }));
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, b.creatorId);
  const results = [];
  for (const id of b.sponsorIds) {
    const { forecast, sponsor } = await forecastFor(c.var.db, c.var.user!.id, creator, id, { assumptions: b.assumptions, now: c.var.config.now?.() });
    results.push({ sponsorId: id, brandName: sponsor.brandName, forecast });
  }
  const families = new Set(results.map((r) => r.forecast.family));
  return c.json({ results, comparableEvents: families.size === 1, note: families.size > 1 ? "These sponsors pay for different conversion events, so compare earnings rather than conversion counts." : null });
});

forecastRoutes.get("/benchmarks", async (c) => {
  const benchmarks = await loadBenchmarks(c.var.db);
  return c.json({ benchmarks });
});

/* ------------------------------ Hitlist ------------------------------ */

async function hitlistPayload(c: { var: AppEnv["Variables"] }, creatorId: string, sort: HitlistSort) {
  const db = c.var.db;
  const userId = c.var.user!.id;
  const rows = await db
    .select()
    .from(schema.creatorHitlists)
    .where(and(eq(schema.creatorHitlists.userId, userId), eq(schema.creatorHitlists.creatorId, creatorId)))
    .all();
  const sponsors = await sponsorsByIds(c, rows.map((r) => r.sponsorId));
  const snaps = await snapshotsByIds(c.var.db, userId, rows.map((r) => r.latestForecastId).filter((x): x is string => !!x));
  const { programs } = await loadSponsorBundle(db, sponsors.map((s) => s.id));
  const contacts = await loadContacts(db, userId, sponsors.map((s) => s.id));
  const opps = await db.select({ sponsorId: schema.outreachOpportunities.sponsorId, stage: schema.outreachOpportunities.stage, id: schema.outreachOpportunities.id }).from(schema.outreachOpportunities).where(eq(schema.outreachOpportunities.creatorId, creatorId)).all();
  const items = rows
    .map((r) => {
      const s = sponsors.find((x) => x.id === r.sponsorId);
      const snap = snaps.find((x) => x.id === r.latestForecastId);
      if (!s || !snap) return null;
      const f = snap.result as unknown as Forecast;
      const opp = opps.find((o) => o.sponsorId === s.id);
      return {
        hitlistId: r.id,
        sponsorId: s.id,
        brandName: s.brandName,
        programStatus: serializeSponsor(s, programs, contacts).programStatus,
        verifiedAt: s.verifiedAt,
        forecast: f,
        forecastId: snap.id,
        forecastCreatedAt: snap.createdAt,
        sponsor: serializeSponsor(s, programs, contacts),
        outreach: opp ? { id: opp.id, stage: opp.stage } : null,
        savedAt: r.savedAt,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const ranked = rankHitlist(items, sort);
  const flatten = (list: typeof ranked.groups.sales) => list.map((r) => ({ ...r.item, rank: r.rank, group: r.group }));
  return {
    sort,
    total: items.length,
    groups: {
      sales: flatten(ranked.groups.sales),
      subscriptions: flatten(ranked.groups.subscriptions),
      leads: flatten(ranked.groups.leads),
      installs: flatten(ranked.groups.installs),
    },
    needsMoreData: flatten(ranked.needsMoreData),
    stats: {
      saved: items.length,
      contacted: items.filter((i) => i.outreach && !["discovered", "shortlisted", "ready_to_contact"].includes(i.outreach.stage)).length,
      withForecast: items.filter((i) => i.forecast.status !== "needs_more_data").length,
      scenarioBased: items.filter((i) => i.forecast.status === "scenario").length,
    },
  };
}

const sortSchema = z.enum(["expected_sales", "expected_earnings", "conservative_earnings", "epm", "evidence", "accessibility", "recently_verified"]).default("expected_sales");

forecastRoutes.get("/hitlist", async (c) => {
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, c.req.query("creatorId"));
  const sort = sortSchema.parse(c.req.query("sort") ?? undefined);
  return c.json(await hitlistPayload(c, creator.id, sort));
});

forecastRoutes.post("/hitlist", async (c) => {
  const b = await body(c, z.object({ creatorId: z.string(), sponsorId: z.string(), programId: z.string().nullable().optional() }));
  const db = c.var.db;
  const userId = c.var.user!.id;
  const creator = await getOwnedCreator(db, userId, b.creatorId);
  const existing = await db.select().from(schema.creatorHitlists).where(and(eq(schema.creatorHitlists.creatorId, creator.id), eq(schema.creatorHitlists.sponsorId, b.sponsorId))).get();
  if (existing) return c.json({ id: existing.id, existed: true });
  const { forecast } = await forecastFor(db, userId, creator, b.sponsorId, { programId: b.programId, now: c.var.config.now?.() });
  const fid = await saveSnapshot(db, userId, creator, forecast, "hitlist");
  const id = newId("hl_");
  await db.insert(schema.creatorHitlists).values({ id, userId, creatorId: creator.id, sponsorId: b.sponsorId, programId: b.programId ?? forecast.programId, latestForecastId: fid });
  return c.json({ id, forecastId: fid }, 201);
});

forecastRoutes.delete("/hitlist/:id", async (c) => {
  const row = await c.var.db.select().from(schema.creatorHitlists).where(and(eq(schema.creatorHitlists.id, c.req.param("id")), eq(schema.creatorHitlists.userId, c.var.user!.id))).get();
  if (!row) throw notFound("Hitlist entry");
  await c.var.db.delete(schema.creatorHitlists).where(eq(schema.creatorHitlists.id, row.id));
  return c.json({ ok: true });
});

/**
 * Recalculate all hitlist forecasts; previous snapshots are preserved and changes explained.
 * A forecast that comes out identical (same result, profile, program terms and model) keeps its
 * snapshot instead of gaining a duplicate; everything else gets a new immutable snapshot.
 */
export async function recalculateHitlist(c: { var: AppEnv["Variables"] }, creatorId: string, sort: HitlistSort = "expected_sales") {
  const db = c.var.db;
  const userId = c.var.user!.id;
  const creator = await getOwnedCreator(db, userId, creatorId);
  const rows = await db.select().from(schema.creatorHitlists).where(and(eq(schema.creatorHitlists.userId, userId), eq(schema.creatorHitlists.creatorId, creator.id))).all();
  if (!rows.length) return { changes: [], updated: 0, rewritten: 0 };
  const [sponsors, oldSnaps] = await Promise.all([
    sponsorsByIds(c, rows.map((r) => r.sponsorId)),
    rawSnapshotsByIds(db, userId, rows.map((r) => r.latestForecastId).filter((x): x is string => !!x)),
  ]);
  const fresh = await forecastMany(db, userId, creator, sponsors, c.var.config.now?.());
  const before = [];
  const after = [];
  const programIds = [...new Set([...fresh.values()].map((f) => f.programId).filter((x): x is string => !!x))];
  const versions = programIds.length ? await db.select({ id: schema.sponsorPrograms.id, v: schema.sponsorPrograms.version }).from(schema.sponsorPrograms).where(inIds(schema.sponsorPrograms.id, programIds)).all() : [];
  const records: SnapshotRecord[] = [];
  const links: Array<{ hitlistId: string; forecastId: string }> = [];
  for (const r of rows) {
    const s = sponsors.find((x) => x.id === r.sponsorId);
    const f = fresh.get(r.sponsorId);
    if (!s || !f) continue;
    const programVersion = versions.find((p) => p.id === f.programId)?.v ?? null;
    const text = JSON.stringify(f);
    const old = oldSnaps.find((x) => x.id === r.latestForecastId);
    const unchanged = !!old && old.raw === text && old.profileVersion === creator.version && old.programVersion === programVersion && old.modelVersion === MODEL_VERSION;
    // Only changed forecasts need their old version parsed, to explain the change.
    if (old) before.push({ sponsorId: s.id, brandName: s.brandName, forecast: unchanged ? f : (JSON.parse(old.raw) as Forecast) });
    after.push({ sponsorId: s.id, brandName: s.brandName, forecast: f });
    if (unchanged) continue;
    const rec = snapshotRecord(userId, creator, f, "hitlist", programVersion, text);
    records.push(rec);
    links.push({ hitlistId: r.id, forecastId: rec.id as string });
  }
  await runBatch(db, records.length ? [...insertSnapshots(db, records), relinkHitlist(db, userId, links)] : []);
  return { changes: explainRankingChanges(before, after, sort), updated: after.length, rewritten: records.length, sort };
}

forecastRoutes.post("/hitlist/recalculate", async (c) => {
  const b = await body(c, z.object({ creatorId: z.string(), sort: sortSchema.optional() }));
  return c.json(await recalculateHitlist(c, b.creatorId, b.sort ?? "expected_sales"));
});

forecastRoutes.get("/hitlist/export", async (c) => {
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, c.req.query("creatorId"));
  const p = await hitlistPayload(c, creator.id, sortSchema.parse(c.req.query("sort") ?? undefined));
  const rows: Array<Record<string, unknown>> = [];
  for (const [group, list] of Object.entries(p.groups) as Array<[keyof typeof CONVERSION_FAMILY_LABELS, typeof p.groups.sales]>)
    for (const it of list)
      rows.push({
        group: CONVERSION_FAMILY_LABELS[group].title,
        rank: it.rank,
        brand: it.brandName,
        program_status: it.programStatus,
        forecast_status: it.forecast.status,
        expected_hits: Math.round(it.forecast.expectedHits),
        expected_clicks: it.forecast.expectedClicks == null ? "" : Math.round(it.forecast.expectedClicks),
        expected_conversions: it.forecast.expectedApproved == null ? "" : it.forecast.expectedApproved.toFixed(1),
        conversion_event: it.forecast.payableEventLabel,
        expected_net_earnings: it.forecast.netEarningsMinor == null ? "unavailable" : (it.forecast.netEarningsMinor / 100).toFixed(2),
        currency: it.forecast.currency,
        weakest_evidence: EVIDENCE_TEXT[it.forecast.weakestEvidence],
        outreach_stage: it.outreach?.stage ?? "",
      });
  for (const it of p.needsMoreData) rows.push({ group: "Needs more data", rank: "", brand: it.brandName, program_status: it.programStatus, forecast_status: it.forecast.status, conversion_event: it.forecast.payableEventLabel, weakest_evidence: EVIDENCE_TEXT[it.forecast.weakestEvidence] });
  const cols = ["group", "rank", "brand", "program_status", "forecast_status", "expected_hits", "expected_clicks", "expected_conversions", "conversion_event", "expected_net_earnings", "currency", "weakest_evidence", "outreach_stage"];
  const csv = "# KYN hitlist export — forecasts are estimates for a hypothetical campaign, not guarantees\r\n" + toCsv(rows, cols);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="kyn-hitlist-${new Date().toISOString().slice(0, 10)}.csv"` } });
});

