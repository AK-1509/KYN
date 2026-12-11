import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  assumptionsPatchSchema,
  AUDIENCE_CSV_ALIASES,
  classificationCorrectionSchema,
  classifyRequestSchema,
  creatorInputSchema,
  creatorPatchSchema,
  distributionSchema,
  videoInputSchema,
} from "@kyn/shared";
import { analyzeSponsorships, classifyChannel, TOPIC_TO_NICHE, type FeeAnchor, type SponsorBrand, type SponsorshipChannel } from "@kyn/intelligence";
import type { AppEnv } from "../context";
import { schema, inIds, runBatch, runRawBatch, type BatchItem } from "../db";
import { CLASSIFIER_VERSION, contentInserts } from "../services/content";
import { badRequest, body, notFound } from "../middleware/errors";
import { newId } from "../services/crypto";
import { getOwnedCreator, loadBenchmarks, loadLatestAudience, visibleSponsorFilter } from "../services/workspace";

export const creatorRoutes = new Hono<AppEnv>();

const MAX_CREATORS = 5;

creatorRoutes.get("/creators", async (c) => {
  const rows = await c.var.db.select().from(schema.creatorProfiles).where(eq(schema.creatorProfiles.userId, c.var.user!.id)).all();
  return c.json({ creators: rows });
});

const createSchema = creatorInputSchema.extend({
  videos: z.array(videoInputSchema).max(500).optional(),
  /** Where the videos and geography came from. "youtube" is data from the signed-in connection, removed on disconnect. */
  videoSource: z.enum(["manual", "csv_import", "youtube_link", "youtube"]).default("manual"),
  geographySource: z.enum(["manual", "youtube", "csv_import"]).default("manual"),
});

creatorRoutes.post("/creators", async (c) => {
  const b = await body(c, createSchema);
  const db = c.var.db;
  const userId = c.var.user!.id;
  const count = await db.select({ n: sql<number>`count(*)` }).from(schema.creatorProfiles).where(eq(schema.creatorProfiles.userId, userId)).get();
  if ((count?.n ?? 0) >= MAX_CREATORS) throw badRequest(`You can manage up to ${MAX_CREATORS} creator profiles`);
  const id = newId("cr_");
  await db.insert(schema.creatorProfiles).values({
    id,
    userId,
    creatorName: b.creatorName,
    channelName: b.channelName,
    platform: b.platform,
    channelUrl: b.channelUrl ?? null,
    subscribers: b.subscribers ?? null,
    medianViews: b.medianViews,
    uploadsPerMonth: b.uploadsPerMonth ?? null,
    primaryNiche: b.primaryNiche,
    secondaryNiches: b.secondaryNiches,
    scenarioCtr: b.scenarioCtr ?? null,
    avatarUrl: b.avatarUrl ?? null,
    stage: b.stage,
    profileSource: b.videoSource,
  });
  if (Object.keys(b.geography).length || Object.keys(b.ageDistribution).length || Object.keys(b.genderDistribution).length) {
    await db.insert(schema.audienceSnapshots).values({ id: newId("as_"), userId, creatorId: id, source: b.geographySource, geography: b.geography, ageDistribution: b.ageDistribution, genderDistribution: b.genderDistribution });
  }
  if (b.videos?.length) await runRawBatch(db, videoInserts(c, id, b.videos, b.videoSource, null));
  // A YouTube connection made during onboarding belongs to the profile it just filled in.
  await db.update(schema.socialConnections).set({ creatorId: id }).where(and(eq(schema.socialConnections.userId, userId), isNull(schema.socialConnections.creatorId)));
  const creator = await db.select().from(schema.creatorProfiles).where(eq(schema.creatorProfiles.id, id)).get();
  return c.json({ creator }, 201);
});

creatorRoutes.patch("/creators/:id", async (c) => {
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, c.req.param("id"));
  const b = await body(c, creatorPatchSchema.extend({ campaignAssumptions: assumptionsPatchSchema.optional() }));
  const { geography, ageDistribution, genderDistribution, campaignAssumptions, ...rest } = b;
  const updates: Record<string, unknown> = { ...rest, version: creator.version + 1, updatedAt: new Date().toISOString() };
  // Partial updates merge with the stored defaults; send null for a field to clear it.
  if (campaignAssumptions) updates.campaignAssumptions = { ...((creator.campaignAssumptions as Record<string, unknown>) ?? {}), ...campaignAssumptions };
  await c.var.db.update(schema.creatorProfiles).set(updates).where(eq(schema.creatorProfiles.id, creator.id));
  if (geography || ageDistribution || genderDistribution) {
    const prev = await loadLatestAudience(c.var.db, creator.id);
    await c.var.db.insert(schema.audienceSnapshots).values({
      id: newId("as_"),
      userId: c.var.user!.id,
      creatorId: creator.id,
      source: "manual",
      geography: geography ?? prev?.geography ?? {},
      ageDistribution: ageDistribution ?? prev?.ageDistribution ?? {},
      genderDistribution: genderDistribution ?? prev?.genderDistribution ?? {},
    });
  }
  const updated = await c.var.db.select().from(schema.creatorProfiles).where(eq(schema.creatorProfiles.id, creator.id)).get();
  return c.json({ creator: updated });
});

/** Classifies the videos as one channel and returns the statements that store them. */
function videoInserts(c: Context<AppEnv>, creatorId: string, videos: z.infer<typeof videoInputSchema>[], source: string, batchId: string | null): SQL[] {
  const profile = classifyChannel(videos.map((v) => ({ title: v.title, description: v.description, transcript: v.transcript, durationSeconds: v.durationSeconds })));
  return contentInserts(c.var.user!.id, creatorId, videos, profile, source, batchId);
}

/* ---------------------------- Audience ---------------------------- */

const importSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("videos"), creatorId: z.string(), filename: z.string().max(200).optional(), replace: z.boolean().default(false), rows: z.array(videoInputSchema).min(1).max(1000), rejected: z.array(z.string().max(300)).max(1000).default([]) }),
  z.object({
    kind: z.literal("audience"),
    creatorId: z.string(),
    filename: z.string().max(200).optional(),
    geography: distributionSchema.optional(),
    ageDistribution: distributionSchema.optional(),
    genderDistribution: distributionSchema.optional(),
    rejected: z.array(z.string().max(300)).max(1000).default([]),
  }),
]);

creatorRoutes.post("/audience/import", async (c) => {
  const b = await body(c, importSchema);
  const db = c.var.db;
  const userId = c.var.user!.id;
  const creator = await getOwnedCreator(db, userId, b.creatorId);
  const batchId = newId("ib_");
  if (b.kind === "videos") {
    // One atomic batch: the import record, the optional replacement, the content and the profile's median.
    const statements: SQL[] = [
      db.insert(schema.importBatches).values({ id: batchId, userId, creatorId: creator.id, kind: "videos", filename: b.filename ?? null, rowCount: b.rows.length + b.rejected.length, accepted: b.rows.length, rejected: b.rejected.length, errors: b.rejected.slice(0, 50) }).getSQL(),
    ];
    if (b.replace) statements.push(db.delete(schema.contentRecords).where(eq(schema.contentRecords.creatorId, creator.id)).getSQL());
    statements.push(...videoInserts(c, creator.id, b.rows, "csv_import", batchId));
    // keep the profile's median in sync with imported data
    const views = b.rows.map((r) => r.views).filter((v): v is number => v != null).sort((x, y) => x - y);
    if (views.length >= 5) {
      const mid = Math.floor(views.length / 2);
      const median = views.length % 2 ? views[mid]! : Math.round((views[mid - 1]! + views[mid]!) / 2);
      statements.push(db.update(schema.creatorProfiles).set({ medianViews: median, version: creator.version + 1, updatedAt: new Date().toISOString() }).where(eq(schema.creatorProfiles.id, creator.id)).getSQL());
    }
    await runRawBatch(db, statements);
    return c.json({ batchId, accepted: b.rows.length, rejected: b.rejected.length });
  }
  const prev = await loadLatestAudience(db, creator.id);
  await db.insert(schema.importBatches).values({ id: batchId, userId, creatorId: creator.id, kind: "audience", filename: b.filename ?? null, rowCount: 1, accepted: 1, rejected: b.rejected.length, errors: b.rejected.slice(0, 50) });
  await db.insert(schema.audienceSnapshots).values({
    id: newId("as_"),
    userId,
    creatorId: creator.id,
    source: "csv_import",
    importBatchId: batchId,
    geography: b.geography ?? prev?.geography ?? {},
    ageDistribution: b.ageDistribution ?? prev?.ageDistribution ?? {},
    genderDistribution: b.genderDistribution ?? prev?.genderDistribution ?? {},
  });
  return c.json({ batchId, accepted: 1, rejected: b.rejected.length });
});

creatorRoutes.get("/audience/csv-aliases", (c) => c.json({ audience: AUDIENCE_CSV_ALIASES }));

creatorRoutes.get("/audience/:creatorId", async (c) => {
  const db = c.var.db;
  const creator = await getOwnedCreator(db, c.var.user!.id, c.req.param("creatorId"));
  const [audience, history, content, benchmarks, campaigns] = await Promise.all([
    loadLatestAudience(db, creator.id),
    db.select().from(schema.audienceSnapshots).where(eq(schema.audienceSnapshots.creatorId, creator.id)).orderBy(desc(schema.audienceSnapshots.capturedAt)).limit(10).all(),
    contentWithClassifications(c, creator.id),
    loadBenchmarks(db),
    db.select().from(schema.campaigns).where(eq(schema.campaigns.creatorId, creator.id)).all(),
  ]);
  const nicheCounts = new Map<string, number>();
  for (const it of content) if (it.classification?.primaryNiche) nicheCounts.set(it.classification.primaryNiche, (nicheCounts.get(it.classification.primaryNiche) ?? 0) + 1);
  const verticalAffinity = new Map<string, number>();
  for (const it of content) for (const v of (it.classification?.productVerticals ?? []) as Array<{ label: string; score: number }>) verticalAffinity.set(v.label, (verticalAffinity.get(v.label) ?? 0) + v.score);
  const connection = await db.select({ provider: schema.socialConnections.provider, status: schema.socialConnections.status, lastSyncedAt: schema.socialConnections.lastSyncedAt }).from(schema.socialConnections).where(eq(schema.socialConnections.creatorId, creator.id)).all();
  return c.json({
    creator,
    audience: audience ?? null,
    audienceHistory: history,
    content,
    nicheDistribution: [...nicheCounts.entries()].map(([niche, count]) => ({ niche, count, share: count / Math.max(1, content.length) })).sort((a, b) => b.count - a.count),
    verticalAffinity: [...verticalAffinity.entries()].map(([vertical, score]) => ({ vertical, score })).sort((a, b) => b.score - a.score).slice(0, 10),
    benchmarks: benchmarks.filter((b) => b.funnelStage !== "average_order_value" || b.productVertical),
    campaignCount: campaigns.length,
    connections: connection,
  });
});

const sponsorshipQuery = z.object({
  packageGapDays: z.coerce.number().int().min(1).max(120).optional(),
  renewalWindowDays: z.coerce.number().int().min(30).max(730).optional(),
});

/**
 * Repeat-sponsorship signals: which brands came back to this channel, and what that suggests about
 * the audience. The baseline set is every creator profile this user manages (never other users'),
 * so the brand-adjusted index is available only to users with more than one channel.
 */
creatorRoutes.get("/audience/:creatorId/sponsorships", async (c) => {
  const db = c.var.db;
  const userId = c.var.user!.id;
  const q = sponsorshipQuery.safeParse(c.req.query());
  if (!q.success) throw badRequest("Invalid sponsorship parameters", q.error.issues);
  const creator = await getOwnedCreator(db, userId, c.req.param("creatorId"));
  const [creators, content, brandRows, campaigns] = await Promise.all([
    db.select({ id: schema.creatorProfiles.id, name: schema.creatorProfiles.channelName, niche: schema.creatorProfiles.primaryNiche }).from(schema.creatorProfiles).where(eq(schema.creatorProfiles.userId, userId)).all(),
    db
      .select({ id: schema.contentRecords.id, creatorId: schema.contentRecords.creatorId, title: schema.contentRecords.title, description: schema.contentRecords.description, publishedAt: schema.contentRecords.publishedAt, views: schema.contentRecords.views, format: schema.contentClassifications.format, topic: schema.contentClassifications.topic })
      .from(schema.contentRecords)
      .leftJoin(schema.contentClassifications, eq(schema.contentClassifications.contentId, schema.contentRecords.id))
      .where(eq(schema.contentRecords.userId, userId))
      .all(),
    db
      .select({ id: schema.sponsors.id, name: schema.sponsors.brandName, website: schema.sponsors.website, verticals: schema.sponsors.productVerticals, productVertical: schema.sponsorProducts.vertical, priceMinor: schema.sponsorProducts.priceMinMinor, currency: schema.sponsorProducts.currency })
      .from(schema.sponsors)
      .leftJoin(schema.sponsorProducts, eq(schema.sponsorProducts.sponsorId, schema.sponsors.id))
      .where(visibleSponsorFilter(userId))
      .all(),
    db.select({ id: schema.campaigns.id, creatorId: schema.campaigns.creatorId, name: schema.campaigns.name, feeMinor: schema.campaigns.guaranteedFeeMinor, currency: schema.campaigns.currency }).from(schema.campaigns).where(and(eq(schema.campaigns.userId, userId), sql`${schema.campaigns.guaranteedFeeMinor} > 0`)).all(),
  ]);
  const hits = campaigns.length
    ? await db.select({ campaignId: schema.campaignObservations.campaignId, hits: schema.campaignObservations.hits, observedAt: schema.campaignObservations.observedAt }).from(schema.campaignObservations).where(inIds(schema.campaignObservations.campaignId, campaigns.map((x) => x.id))).orderBy(desc(schema.campaignObservations.observedAt)).all()
    : [];

  const brands = new Map<string, SponsorBrand>();
  for (const r of brandRows) {
    const b = brands.get(r.id) ?? { id: r.id, name: r.name, website: r.website, vertical: r.productVertical ?? r.verticals[0] ?? null, priceMinor: null, priceCurrency: null };
    if (b.priceMinor == null && r.priceMinor != null && r.currency) Object.assign(b, { priceMinor: r.priceMinor, priceCurrency: r.currency, vertical: r.productVertical ?? b.vertical });
    brands.set(r.id, b);
  }
  const channels: SponsorshipChannel[] = creators.map((cr) => ({
    id: cr.id,
    name: cr.name,
    niche: cr.niche,
    videos: content.filter((v) => v.creatorId === cr.id).map((v) => ({ id: v.id, title: v.title, description: v.description, publishedAt: v.publishedAt, views: v.views, format: v.format, topic: v.topic })),
  }));
  const latestHits = new Map<string, number>();
  for (const h of hits) if (h.hits != null && !latestHits.has(h.campaignId)) latestHits.set(h.campaignId, h.hits);
  const anchors: FeeAnchor[] = campaigns.filter((x) => latestHits.has(x.id)).map((x) => ({ channelId: x.creatorId, feeMinor: x.feeMinor, currency: x.currency, views: latestHits.get(x.id)!, label: x.name }));

  const report = analyzeSponsorships(channels, [...brands.values()], { asOf: new Date().toISOString(), ...q.data }, anchors);
  const channel = report.channels.find((x) => x.channelId === creator.id)!;
  return c.json({
    engineVersion: report.engineVersion,
    parameters: report.parameters,
    channel,
    niche: report.niches.find((n) => n.niche === (creator.primaryNiche ?? "unclassified")) ?? null,
    baselineChannels: creators.length,
    placements: report.placements.filter((x) => x.channelId === creator.id),
    bookings: report.bookings.filter((x) => x.channelId === creator.id),
    method: report.method,
    limitations: report.limitations,
  });
});

async function contentWithClassifications(c: { var: AppEnv["Variables"] }, creatorId: string) {
  const rows = await c.var.db
    .select({ c: schema.contentRecords, k: schema.contentClassifications })
    .from(schema.contentRecords)
    .leftJoin(schema.contentClassifications, eq(schema.contentClassifications.contentId, schema.contentRecords.id))
    .where(eq(schema.contentRecords.creatorId, creatorId))
    .orderBy(desc(schema.contentRecords.publishedAt))
    .all();
  return rows.map((r) => ({ ...r.c, transcript: r.c.transcript ? `${r.c.transcript.slice(0, 200)}…` : null, classification: r.k }));
}

/* ---------------------------- Content ---------------------------- */

creatorRoutes.post("/content/classify", async (c) => {
  const b = await body(c, classifyRequestSchema);
  const profile = classifyChannel(b.items);
  return c.json({ classifierVersion: CLASSIFIER_VERSION, ...profile });
});

creatorRoutes.get("/content/:creatorId", async (c) => {
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, c.req.param("creatorId"));
  return c.json({ content: await contentWithClassifications(c, creator.id) });
});

const videoCreateSchema = z.object({ creatorId: z.string(), videos: z.array(videoInputSchema).min(1).max(100) });
creatorRoutes.post("/content", async (c) => {
  const b = await body(c, videoCreateSchema);
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, b.creatorId);
  await runRawBatch(c.var.db, videoInserts(c, creator.id, b.videos, "manual", null));
  return c.json({ ok: true }, 201);
});

creatorRoutes.delete("/content/:id", async (c) => {
  const res = await c.var.db.select({ id: schema.contentRecords.id }).from(schema.contentRecords).where(and(eq(schema.contentRecords.id, c.req.param("id")), eq(schema.contentRecords.userId, c.var.user!.id))).get();
  if (!res) throw notFound("Content");
  await c.var.db.delete(schema.contentRecords).where(eq(schema.contentRecords.id, res.id));
  return c.json({ ok: true });
});

/** Creator correction of a classification. Corrections are marked and kept. */
creatorRoutes.post("/content/correct", async (c) => {
  const b = await body(c, classificationCorrectionSchema);
  const db = c.var.db;
  const rec = await db.select().from(schema.contentClassifications).where(and(eq(schema.contentClassifications.contentId, b.contentId), eq(schema.contentClassifications.userId, c.var.user!.id))).get();
  if (!rec) throw notFound("Classification");
  const niche = b.topic ? TOPIC_TO_NICHE[b.topic] ?? b.primaryNiche ?? rec.primaryNiche : b.primaryNiche ?? rec.primaryNiche;
  await db
    .update(schema.contentClassifications)
    .set({
      primaryNiche: niche,
      topic: b.topic ?? rec.topic,
      format: b.format ?? rec.format,
      commercialIntent: b.commercialIntent ?? rec.commercialIntent,
      isCorrected: true,
      explanation: `Corrected by creator. Original: ${rec.explanation}`.slice(0, 2000),
    })
    .where(eq(schema.contentClassifications.id, rec.id));
  return c.json({ ok: true });
});

/** Re-run classification on all stored content (keeps creator corrections). */
creatorRoutes.post("/content/:creatorId/reclassify", async (c) => {
  const db = c.var.db;
  const creator = await getOwnedCreator(db, c.var.user!.id, c.req.param("creatorId"));
  const rows = await db.select().from(schema.contentRecords).where(eq(schema.contentRecords.creatorId, creator.id)).all();
  if (!rows.length) return c.json({ updated: 0 });
  const existing = await db.select().from(schema.contentClassifications).where(inIds(schema.contentClassifications.contentId, rows.map((r) => r.id))).all();
  const profile = classifyChannel(rows.map((r) => ({ title: r.title, description: r.description, transcript: r.transcript ?? undefined, durationSeconds: r.durationSeconds })));
  let updated = 0;
  const writes: BatchItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const prev = existing.find((e) => e.contentId === rows[i]!.id);
    if (prev?.isCorrected) continue;
    const k = profile.items[i]!;
    const values = {
      primaryNiche: k.primaryNiche,
      secondaryNiche: k.secondaryNiche,
      topic: k.topic,
      format: k.format,
      commercialIntent: k.commercialIntent,
      productVerticals: k.productVerticals.map((p) => ({ label: p.label, score: p.score })),
      placements: k.placements,
      offerTypes: k.offerTypes,
      markets: k.markets,
      explanation: k.explanation,
      evidence: { topics: k.topics, format: k.formatEvidence, intent: k.intentEvidence },
      confidenceNote: k.confidenceNote,
      classifierVersion: CLASSIFIER_VERSION,
    };
    if (prev) writes.push(db.update(schema.contentClassifications).set(values).where(eq(schema.contentClassifications.id, prev.id)));
    else writes.push(db.insert(schema.contentClassifications).values({ id: newId("cc_"), contentId: rows[i]!.id, userId: c.var.user!.id, ...values }));
    updated++;
  }
  await runBatch(db, writes);
  return c.json({ updated });
});

