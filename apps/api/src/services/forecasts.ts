import { and, eq} from "drizzle-orm";
import { forecast, ENGINE_VERSION, type Forecast } from "@kyn/intelligence";
import type { Assumptions } from "@kyn/shared";
import type { DB } from "../db";
import { schema, inIds } from "../db";
import { newId } from "./crypto";
import {
  getVisibleSponsor,
  loadBenchmarks,
  loadCreatorContext,
  loadOutcomes,
  loadSponsorBundle,
  mergeAssumptions,
  sponsorContext,
  type CreatorRow,
  type SponsorRow,
} from "./workspace";

/**
 * Terms of an offer the creator entered themselves (e.g. "Evaluate an offer"): its flat fee becomes
 * the default fee assumption. Explicit assumption overrides still win. Catalog programs have none.
 */
function offerDefaults(programs: Array<{ id: string; offeredFeeMinor: number | null }>, programId?: string | null): Partial<Assumptions> {
  const p = (programId ? programs.find((x) => x.id === programId) : null) ?? programs.find((x) => x.offeredFeeMinor != null);
  return p?.offeredFeeMinor != null ? { guaranteedFeeMinor: p.offeredFeeMinor } : {};
}

export const MODEL_VERSION = `${ENGINE_VERSION}+beta-binomial`;

export async function forecastContext(db: DB, userId: string, creator: CreatorRow) {
  const [creatorCtx, benchmarks, outcomes] = await Promise.all([loadCreatorContext(db, creator), loadBenchmarks(db), loadOutcomes(db, userId, creator.id)]);
  return { creatorCtx, benchmarks, outcomes };
}

export async function forecastFor(
  db: DB,
  userId: string,
  creator: CreatorRow,
  sponsorId: string,
  opts: { programId?: string | null; assumptions?: Partial<Assumptions> | null; now?: Date } = {},
): Promise<{ forecast: Forecast; sponsor: SponsorRow }> {
  const sponsor = await getVisibleSponsor(db, userId, sponsorId);
  const { programs, products } = await loadSponsorBundle(db, [sponsor.id]);
  const ctx = await forecastContext(db, userId, creator);
  const f = forecast({
    creator: ctx.creatorCtx,
    sponsor: sponsorContext(sponsor, programs, products, opts.programId),
    benchmarks: ctx.benchmarks,
    outcomes: ctx.outcomes,
    assumptions: mergeAssumptions(creator.campaignAssumptions, { ...offerDefaults(programs, opts.programId), ...(opts.assumptions ?? {}) }),
    now: opts.now,
  });
  return { forecast: f, sponsor };
}

/** Bulk forecasts for many sponsors with a single context load. */
export async function forecastMany(db: DB, userId: string, creator: CreatorRow, sponsors: SponsorRow[], now?: Date): Promise<Map<string, Forecast>> {
  const out = new Map<string, Forecast>();
  if (!sponsors.length) return out;
  const [{ programs, products }, ctx] = await Promise.all([loadSponsorBundle(db, sponsors.map((s) => s.id)), forecastContext(db, userId, creator)]);
  const base = mergeAssumptions(creator.campaignAssumptions);
  for (const s of sponsors) {
    const own = programs.filter((p) => p.sponsorId === s.id);
    const offer = offerDefaults(own);
    const assumptions = offer.guaranteedFeeMinor != null ? mergeAssumptions(creator.campaignAssumptions, offer) : base;
    out.set(
      s.id,
      forecast({
        creator: ctx.creatorCtx,
        sponsor: sponsorContext(
          s,
          own,
          products.filter((p) => p.sponsorId === s.id),
        ),
        benchmarks: ctx.benchmarks,
        outcomes: ctx.outcomes,
        assumptions,
        now,
      }),
    );
  }
  return out;
}

/** Persists an immutable forecast snapshot with full traceability (spec §25). */
export async function saveSnapshot(
  db: DB,
  userId: string,
  creator: CreatorRow,
  f: Forecast,
  kind: "hitlist" | "saved" | "campaign_original",
  label?: string | null,
  /** Explicit id/timestamp, for deterministic seeding (the demo workspace). Defaults: random id, now. */
  meta: { id?: string; createdAt?: string } = {},
): Promise<string> {
  let programVersion: number | null = null;
  if (f.programId) {
    const p = await db.select({ v: schema.sponsorPrograms.version }).from(schema.sponsorPrograms).where(eq(schema.sponsorPrograms.id, f.programId)).get();
    programVersion = p?.v ?? null;
  }
  const { id, query } = snapshotInsert(db, userId, creator, f, kind, label, programVersion, meta);
  await query;
  return id;
}

/** Builds (without running) the insert for an immutable forecast snapshot, for batching. */
export function snapshotInsert(
  db: DB,
  userId: string,
  creator: CreatorRow,
  f: Forecast,
  kind: "hitlist" | "saved" | "campaign_original",
  label: string | null | undefined,
  programVersion: number | null,
  meta: { id?: string; createdAt?: string } = {},
) {
  const id = meta.id ?? newId("fc_");
  const query = db.insert(schema.forecastSnapshots).values({
    id,
    userId,
    creatorId: creator.id,
    sponsorId: f.sponsorId,
    programId: f.programId,
    kind,
    label: label ?? null,
    profileVersion: creator.version,
    programVersion,
    catalogVersion: f.inputs.catalogVersion,
    horizonDays: f.inputs.windowDays,
    assumptions: f.assumptions as unknown as Record<string, unknown>,
    benchmarkIds: f.benchmarkIds,
    modelVersion: MODEL_VERSION,
    dataAvailability: { status: f.status, earningsStatus: f.earningsStatus, missing: f.missing, weakestEvidence: f.weakestEvidence },
    limitations: f.limitations,
    family: f.family,
    status: f.status,
    expectedApproved: f.expectedApproved,
    netEarningsMinor: f.netEarningsMinor == null ? null : Math.round(f.netEarningsMinor),
    currency: f.currency,
    result: f as unknown as Record<string, unknown>,
    ...(meta.createdAt ? { createdAt: meta.createdAt } : {}),
  });
  return { id, query };
}

export async function getOwnedSnapshot(db: DB, userId: string, id: string) {
  return db.select().from(schema.forecastSnapshots).where(and(eq(schema.forecastSnapshots.id, id), eq(schema.forecastSnapshots.userId, userId))).get();
}

export async function snapshotsByIds(db: DB, userId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(schema.forecastSnapshots).where(and(eq(schema.forecastSnapshots.userId, userId), inIds(schema.forecastSnapshots.id, ids))).all();
}
