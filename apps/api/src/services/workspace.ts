/**
 * Loaders that turn persisted records into engine contexts, with server-side ownership checks.
 */
import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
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

export async function loadCreatorContext(db: DB, creator: CreatorRow): Promise<CreatorContext> {
  const [audience, content] = await Promise.all([
    loadLatestAudience(db, creator.id),
    db
      .select({ c: schema.contentRecords, k: schema.contentClassifications })
      .from(schema.contentRecords)
      .leftJoin(schema.contentClassifications, eq(schema.contentClassifications.contentId, schema.contentRecords.id))
      .where(eq(schema.contentRecords.creatorId, creator.id))
      .all(),
  ]);
  return {
    id: creator.id,
    platform: creator.platform,
    medianViews: creator.medianViews,
    primaryNiche: creator.primaryNiche,
    scenarioCtr: creator.scenarioCtr,
    profileVersion: creator.version,
    geography: audience?.geography ?? {},
    videos: content.map(({ c, k }) => ({
      id: c.id,
      title: c.title,
      views: c.views,
      publishedAt: c.publishedAt,
      format: (k?.format as CreatorContext["videos"][number]["format"]) ?? null,
      niche: k?.primaryNiche ?? null,
      topic: k?.topic ?? null,
      isSponsored: c.isSponsored,
    })),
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
