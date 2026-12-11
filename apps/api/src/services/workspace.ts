/**
 * Loaders that turn persisted records into engine contexts, with server-side ownership checks.
 */
import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import { familyOfEvent, type ConversionEvent } from "@kyn/shared";
import { loadRegistry, type BenchmarkRecord, type CreatorContext, type CreatorOutcome } from "@kyn/intelligence";
import type { DB } from "../db";
import { schema, inIds } from "../db";
import { notFound } from "../middleware/errors";

export type CreatorRow = typeof schema.creatorProfiles.$inferSelect;
export type SponsorRow = typeof schema.sponsors.$inferSelect;
export type ProgramRow = typeof schema.sponsorPrograms.$inferSelect;
export type ProductRow = typeof schema.sponsorProducts.$inferSelect;
export type ContactRow = typeof schema.sponsorContacts.$inferSelect;

export async function getOwnedCreator(db: DB, userId: string, creatorId?: string | null): Promise<CreatorRow> {
  const row = creatorId
    ? await db.select().from(schema.creatorProfiles).where(and(eq(schema.creatorProfiles.id, creatorId), eq(schema.creatorProfiles.userId, userId))).get()
    : await db.select().from(schema.creatorProfiles).where(eq(schema.creatorProfiles.userId, userId)).orderBy(asc(schema.creatorProfiles.createdAt)).get();
  if (!row) throw notFound("Creator profile");
  return row;
}

/** Sponsors visible to a user: the shared catalog plus the user's own submissions. */
export function visibleSponsorFilter(userId: string) {
  return or(isNull(schema.sponsors.ownerUserId), eq(schema.sponsors.ownerUserId, userId));
}

export async function getVisibleSponsor(db: DB, userId: string, sponsorId: string): Promise<SponsorRow> {
  const row = await db.select().from(schema.sponsors).where(and(eq(schema.sponsors.id, sponsorId), visibleSponsorFilter(userId))).get();
  if (!row) throw notFound("Sponsor");
  return row;
}

export async function loadLatestAudience(db: DB, creatorId: string) {
  return db.select().from(schema.audienceSnapshots).where(eq(schema.audienceSnapshots.creatorId, creatorId)).orderBy(desc(schema.audienceSnapshots.capturedAt)).get();
}

/**
 * The engine's view of a creator. Selects only the columns the engine reads: a creator can have
 * a thousand imported videos, and mapping full rows (descriptions, classification details) costs
 * Worker CPU on every forecast request.
 */
export async function loadCreatorContext(db: DB, creator: CreatorRow): Promise<CreatorContext> {
  const cr = schema.contentRecords;
  const k = schema.contentClassifications;
  const a = schema.audienceSnapshots;
  const [audience, content] = await Promise.all([
    db.select({ geography: a.geography }).from(a).where(eq(a.creatorId, creator.id)).orderBy(desc(a.capturedAt)).get(),
    db
      .select({ id: cr.id, title: cr.title, views: cr.views, publishedAt: cr.publishedAt, isSponsored: cr.isSponsored, format: k.format, niche: k.primaryNiche, topic: k.topic })
      .from(cr)
      .leftJoin(k, eq(k.contentId, cr.id))
      .where(eq(cr.creatorId, creator.id))
      // Insertion order, explicitly: forecasts list comparable videos in this order (loadDiscoveryCreator matches it).
      .orderBy(sql`${cr}.rowid`)
      .all(),
  ]);
  return {
    id: creator.id,
    platform: creator.platform,
    medianViews: creator.medianViews,
    primaryNiche: creator.primaryNiche,
    scenarioCtr: creator.scenarioCtr,
    profileVersion: creator.version,
    stage: creator.stage === "new" ? "new" : "established",
    geography: audience?.geography ?? {},
    videos: content.map((v) => ({
      id: v.id,
      title: v.title,
      views: v.views,
      publishedAt: v.publishedAt,
      format: (v.format as CreatorContext["videos"][number]["format"]) ?? null,
      niche: v.niche ?? null,
      topic: v.topic ?? null,
      isSponsored: v.isSponsored,
    })),
  };
}

/** Distinct product-vertical labels across the creator's classified content, computed inside the database. */
export async function loadContentVerticals(db: DB, creatorId: string): Promise<string[]> {
  // values(), not all(): raw rows are objects on D1 but arrays on sqlite-proxy; values() is arrays on both.
  const rows = await db.values<[string | null]>(sql`
    SELECT DISTINCT json_extract(v.value, '$.label') AS label
    FROM ${schema.contentClassifications} AS k
    JOIN ${schema.contentRecords} AS r ON r.id = k.content_id
    JOIN json_each(k.product_verticals) AS v
    WHERE r.creator_id = ${creatorId}`);
  return rows.map((r) => r[0]).filter((l): l is string => typeof l === "string");
}

export interface DiscoveryCreator {
  creatorCtx: CreatorContext;
  primaryNiche: string;
  secondaryNiches: string[];
  campaignAssumptions: Record<string, unknown>;
  savedSponsorIds: string[];
  contentVerticals: string[];
  hasCampaigns: boolean;
}

/**
 * Everything GET /discovery/context needs about a creator, in one statement: the same values as
 * getOwnedCreator + loadCreatorContext, the saved sponsor ids, loadContentVerticals and whether
 * any campaigns exist (outcomes are loaded separately, only then). One statement instead of six
 * keeps the route inside the free plan's CPU budget. `catalog-view.test.ts` checks it against the
 * separate loaders.
 */
export async function loadDiscoveryCreator(db: DB, userId: string, creatorId: string): Promise<DiscoveryCreator> {
  type Raw = [
    id: string, platform: string, medianViews: number, primaryNiche: string, secondaryNiches: string, scenarioCtr: number | null,
    campaignAssumptions: string, version: number, geography: string | null, videos: string, hits: string, verticals: string, hasCampaigns: number, stage: string,
  ];
  // values(): positional rows on both D1 and sqlite-proxy (raw all() returns objects on one and arrays on the other).
  const [raw] = await db.values<Raw>(sql`
    SELECT c.id, c.platform, c.median_views, c.primary_niche, c.secondary_niches, c.scenario_ctr, c.campaign_assumptions, c.version,
      (SELECT a.geography FROM audience_snapshots AS a WHERE a.creator_id = c.id ORDER BY a.created_at DESC LIMIT 1) AS geography,
      (SELECT json_group_array(json_array(v.id, v.title, v.views, v.published_at, v.is_sponsored, v.format, v.primary_niche, v.topic)) FROM (
        SELECT r.id, r.title, r.views, r.published_at, r.is_sponsored, k.format, k.primary_niche, k.topic
        FROM content_records AS r LEFT JOIN content_classifications AS k ON k.content_id = r.id
        WHERE r.creator_id = c.id ORDER BY r.rowid) AS v) AS videos,
      (SELECT json_group_array(h.sponsor_id) FROM creator_hitlists AS h WHERE h.creator_id = c.id) AS hits,
      (SELECT json_group_array(l.label) FROM (
        SELECT DISTINCT json_extract(pv.value, '$.label') AS label
        FROM content_classifications AS k JOIN content_records AS r ON r.id = k.content_id JOIN json_each(k.product_verticals) AS pv
        WHERE r.creator_id = c.id) AS l WHERE l.label IS NOT NULL) AS verticals,
      EXISTS (SELECT 1 FROM campaigns AS g WHERE g.user_id = c.user_id AND g.creator_id = c.id) AS has_campaigns,
      c.stage
    FROM creator_profiles AS c
    WHERE c.id = ${creatorId} AND c.user_id = ${userId}`);
  if (!raw) throw notFound("Creator profile");
  const [id, platform, medianViews, primaryNiche, secondaryNiches, scenarioCtr, campaignAssumptions, version, geography, videosJson, hits, verticals, hasCampaigns, stage] = raw;
  type Video = CreatorContext["videos"][number];
  const videos = (JSON.parse(videosJson) as [string, string, number | null, string | null, number, string | null, string | null, string | null][]).map(
    ([vid, title, views, publishedAt, isSponsored, format, niche, topic]): Video => ({
      id: vid, title, views, publishedAt, format: (format as Video["format"]) ?? null, niche: niche ?? null, topic: topic ?? null, isSponsored: Boolean(isSponsored),
    }),
  );
  return {
    creatorCtx: {
      id,
      platform,
      medianViews,
      primaryNiche,
      scenarioCtr,
      profileVersion: version,
      stage: stage === "new" ? "new" : "established",
      geography: geography ? (JSON.parse(geography) as Record<string, number>) : {},
      videos,
    },
    primaryNiche,
    secondaryNiches: JSON.parse(secondaryNiches) as string[],
    campaignAssumptions: JSON.parse(campaignAssumptions) as Record<string, unknown>,
    savedSponsorIds: JSON.parse(hits) as string[],
    contentVerticals: (JSON.parse(verticals) as unknown[]).filter((l): l is string => typeof l === "string"),
    hasCampaigns: Boolean(hasCampaigns),
  };
}

import { sortContacts } from "./catalog-view";

export { defaultProgram, mergeAssumptions, sponsorContext } from "./catalog-view";

export async function loadSponsorBundle(db: DB, sponsorIds: string[]) {
  if (sponsorIds.length === 0) return { programs: [] as ProgramRow[], products: [] as ProductRow[] };
  const [programs, products] = await Promise.all([
    db.select().from(schema.sponsorPrograms).where(inIds(schema.sponsorPrograms.sponsorId, sponsorIds)).all(),
    db.select().from(schema.sponsorProducts).where(inIds(schema.sponsorProducts.sponsorId, sponsorIds)).all(),
  ]);
  return { programs, products };
}

export async function loadContacts(db: DB, userId: string, sponsorIds: string[]): Promise<ContactRow[]> {
  if (!sponsorIds.length) return [];
  const rows = await db
    .select()
    .from(schema.sponsorContacts)
    .where(and(inIds(schema.sponsorContacts.sponsorId, sponsorIds), or(isNull(schema.sponsorContacts.ownerUserId), eq(schema.sponsorContacts.ownerUserId, userId))))
    .all();
  return sortContacts(rows);
}

let registryCache: BenchmarkRecord[] | null = null;
export async function loadBenchmarks(db: DB): Promise<BenchmarkRecord[]> {
  if (registryCache) return registryCache;
  const rows = await db.select({ record: schema.marketingBenchmarks.record }).from(schema.marketingBenchmarks).all();
  const { records } = loadRegistry(rows.map((r) => r.record));
  registryCache = records;
  return records;
}
export function clearBenchmarkCache() {
  registryCache = null;
}

/** Mature campaign outcomes for the creator (latest cumulative observation per campaign). */
export async function loadOutcomes(db: DB, userId: string, creatorId: string): Promise<CreatorOutcome[]> {
  const camps = await db
    .select()
    .from(schema.campaigns)
    .where(and(eq(schema.campaigns.userId, userId), eq(schema.campaigns.creatorId, creatorId)))
    .all();
  if (!camps.length) return [];
  const obs = await db
    .select()
    .from(schema.campaignObservations)
    .where(inIds(schema.campaignObservations.campaignId, camps.map((c) => c.id)))
    .orderBy(desc(schema.campaignObservations.observedAt), desc(schema.campaignObservations.createdAt))
    .all();
  const sponsorRows = await db.select({ id: schema.sponsors.id, v: schema.sponsors.productVerticals }).from(schema.sponsors).where(inIds(schema.sponsors.id, [...new Set(camps.map((c) => c.sponsorId))])).all();
  const programs = await db.select().from(schema.sponsorPrograms).where(inIds(schema.sponsorPrograms.sponsorId, [...new Set(camps.map((c) => c.sponsorId))])).all();
  const out: CreatorOutcome[] = [];
  for (const camp of camps) {
    const latest = obs.find((o) => o.campaignId === camp.id);
    if (!latest) continue;
    const program = programs.find((p) => p.id === camp.programId);
    const family = familyOfEvent((program?.conversionEvent as ConversionEvent | null) ?? (camp.funnelType === "lead_generation" ? "lead" : camp.funnelType === "app_install" ? "install" : camp.funnelType === "subscription" ? "trial" : "purchase"));
    const first = family === "leads" || family === "subscriptions" ? latest.leads : latest.sales;
    const secondary = family === "subscriptions" || family === "installs" ? latest.sales : null;
    // Approved conversions are net of reversals; if missing, derive once from sales − refunds (never twice).
    const approved = latest.approvedConversions ?? (latest.sales != null ? Math.max(0, latest.sales - (latest.refunds ?? 0)) : null);
    out.push({
      campaignId: camp.id,
      sponsorId: camp.sponsorId,
      vertical: ((sponsorRows.find((s) => s.id === camp.sponsorId)?.v as string[]) ?? [])[0] ?? "unknown",
      placement: camp.placement,
      family,
      hits: latest.hits,
      clicks: latest.outboundClicks,
      conversions: first ?? (family === "sales" ? approved : null),
      secondaryConversions: secondary,
      approved,
      mature: latest.maturity === "mature",
    });
  }
  return out;
}
