/**
 * Loaders that turn persisted records into engine contexts, with server-side ownership checks.
 */
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import {
  CONTACT_PRIORITY,
  familyOfEvent,
  type Assumptions,
  type CompensationModel,
  type ContactType,
  type ConversionEvent,
  type ProgramStatus,
} from "@kyn/shared";
import { loadRegistry, type BenchmarkRecord, type CreatorContext, type CreatorOutcome, type SponsorContext } from "@kyn/intelligence";
import type { DB } from "../db";
import { schema } from "../db";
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

/** Picks the program used for comparable forecasts: open programs with stated terms first. */
export function defaultProgram(programs: ProgramRow[]): ProgramRow | null {
  const order: Record<string, number> = { verified_open: 0, prospective: 1, historical: 2, unavailable: 3 };
  const typeOrder: Record<string, number> = { affiliate: 0, creator_partnership: 1, referral: 2, ambassador: 3, sponsorship: 4 };
  const termsKnown = (p: ProgramRow) => (p.commissionRatePct != null || p.payoutPerConversionMinor != null ? 0 : 1);
  return (
    [...programs].sort(
      (a, b) =>
        (order[a.status] ?? 9) - (order[b.status] ?? 9) || termsKnown(a) - termsKnown(b) || (typeOrder[a.programType] ?? 9) - (typeOrder[b.programType] ?? 9),
    )[0] ?? null
  );
}

export function sponsorContext(s: SponsorRow, programs: ProgramRow[], products: ProductRow[], programId?: string | null): SponsorContext {
  const program = programId ? programs.find((p) => p.id === programId) ?? null : defaultProgram(programs);
  const vertical = (s.productVerticals as string[])[0] ?? "unknown";
  const priced = products.filter((p) => p.priceMinMinor != null && (p.vertical === vertical || products.length === 1));
  const priceMin = priced.length ? Math.min(...priced.map((p) => p.priceMinMinor!)) : null;
  const priceMax = priced.length ? Math.max(...priced.map((p) => p.priceMaxMinor ?? p.priceMinMinor!)) : null;
  const demo = program?.demoAssumptions as SponsorContext["fallbackAssumptions"] | null | undefined;
  return {
    id: s.id,
    brandName: s.brandName,
    industry: s.industry,
    vertical,
    targetMarkets: (s.targetMarkets as string[]) ?? [],
    priceMinMinor: priceMin,
    priceMaxMinor: priceMax,
    priceCurrency: priced[0]?.currency ?? null,
    priceSourceUrl: priced[0]?.sourceUrl ?? null,
    isFictional: s.isFictional,
    catalogVersion: s.catalogVersion ?? undefined,
    fallbackAssumptions: program?.isFictional && demo ? demo : undefined,
    program: program
      ? {
          id: program.id,
          name: program.name,
          status: program.status as ProgramStatus,
          conversionEvent: (program.conversionEvent as ConversionEvent | null) ?? null,
          compensationModels: program.compensationModels as CompensationModel[],
          commissionPct: program.commissionRatePct,
          payoutPerConversionMinor: program.payoutPerConversionMinor,
          currency: program.currency,
          cookieDays: program.cookieDays,
          termsSourceUrl: program.termsSourceUrl ?? program.programUrl,
          isFictional: program.isFictional,
        }
      : null,
  };
}

export async function loadSponsorBundle(db: DB, sponsorIds: string[]) {
  if (sponsorIds.length === 0) return { programs: [] as ProgramRow[], products: [] as ProductRow[] };
  const [programs, products] = await Promise.all([
    db.select().from(schema.sponsorPrograms).where(inArray(schema.sponsorPrograms.sponsorId, sponsorIds)).all(),
    db.select().from(schema.sponsorProducts).where(inArray(schema.sponsorProducts.sponsorId, sponsorIds)).all(),
  ]);
  return { programs, products };
}

export async function loadContacts(db: DB, userId: string, sponsorIds: string[]): Promise<ContactRow[]> {
  if (!sponsorIds.length) return [];
  const rows = await db
    .select()
    .from(schema.sponsorContacts)
    .where(and(inArray(schema.sponsorContacts.sponsorId, sponsorIds), or(isNull(schema.sponsorContacts.ownerUserId), eq(schema.sponsorContacts.ownerUserId, userId))))
    .all();
  return rows.sort((a, b) => (CONTACT_PRIORITY[a.type as ContactType] ?? 9) - (CONTACT_PRIORITY[b.type as ContactType] ?? 9));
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
    .where(inArray(schema.campaignObservations.campaignId, camps.map((c) => c.id)))
    .orderBy(desc(schema.campaignObservations.observedAt), desc(schema.campaignObservations.createdAt))
    .all();
  const sponsorRows = await db.select({ id: schema.sponsors.id, v: schema.sponsors.productVerticals }).from(schema.sponsors).where(inArray(schema.sponsors.id, [...new Set(camps.map((c) => c.sponsorId))])).all();
  const programs = await db.select().from(schema.sponsorPrograms).where(inArray(schema.sponsorPrograms.sponsorId, [...new Set(camps.map((c) => c.sponsorId))])).all();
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

export function mergeAssumptions(base: unknown, override?: Partial<Assumptions> | null): Partial<Assumptions> {
  return { ...((base as Partial<Assumptions>) ?? {}), ...(override ?? {}) };
}
