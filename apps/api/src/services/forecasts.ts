import { and, eq, sql } from "drizzle-orm";
import { forecast, ENGINE_VERSION, type Forecast } from "@kyn/intelligence";
import type { Assumptions } from "@kyn/shared";
import type { DB } from "../db";
import { schema, inIds, type BatchItem } from "../db";
import { newId } from "./crypto";
import { forecastRows, offerDefaults } from "./catalog-view";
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
  if (!sponsors.length) return new Map();
  const [{ programs, products }, ctx] = await Promise.all([loadSponsorBundle(db, sponsors.map((s) => s.id)), forecastContext(db, userId, creator)]);
  return forecastRows({ ...ctx, campaignAssumptions: creator.campaignAssumptions }, sponsors, programs, products, now);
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

/*
 * Batched snapshot writes for hitlist recalculation. Building one Drizzle insert per snapshot costs
 * Worker CPU for every row; here each chunk is a single statement whose rows arrive as one JSON
 * parameter and are expanded by SQLite (json_each), so the per-row work happens inside D1. JSON
 * columns are serialised here exactly as Drizzle would store them.
 */
const SNAPSHOT_COLUMNS = [
  "id", "user_id", "creator_id", "sponsor_id", "program_id", "kind", "label", "profile_version", "program_version", "catalog_version", "horizon_days",
  "assumptions", "benchmark_ids", "model_version", "data_availability", "limitations", "family", "status", "expected_approved", "net_earnings_minor", "currency", "result",
] as const;
export type SnapshotRecord = Record<(typeof SNAPSHOT_COLUMNS)[number], string | number | null>;

export function snapshotRecord(userId: string, creator: CreatorRow, f: Forecast, kind: "hitlist" | "saved" | "campaign_original", programVersion: number | null, resultJson = JSON.stringify(f)): SnapshotRecord {
  return {
    id: newId("fc_"),
    user_id: userId,
    creator_id: creator.id,
    sponsor_id: f.sponsorId,
    program_id: f.programId ?? null,
    kind,
    label: null,
    profile_version: creator.version,
    program_version: programVersion,
    catalog_version: f.inputs.catalogVersion ?? null,
    horizon_days: f.inputs.windowDays,
    assumptions: JSON.stringify(f.assumptions),
    benchmark_ids: JSON.stringify(f.benchmarkIds),
    model_version: MODEL_VERSION,
    data_availability: JSON.stringify({ status: f.status, earningsStatus: f.earningsStatus, missing: f.missing, weakestEvidence: f.weakestEvidence }),
    limitations: JSON.stringify(f.limitations),
    family: f.family,
    status: f.status,
    expected_approved: f.expectedApproved ?? null,
    net_earnings_minor: f.netEarningsMinor == null ? null : Math.round(f.netEarningsMinor),
    currency: f.currency,
    result: resultJson,
  };
}

const SNAPSHOT_COLUMN_LIST = sql.raw(SNAPSHOT_COLUMNS.join(", "));
const SNAPSHOT_PICKS = sql.raw(SNAPSHOT_COLUMNS.map((col) => `json_extract(value, '$.${col}')`).join(", "));

/** Inserts snapshots in statements of up to 50 rows (about 5 KB each, far below D1's 2 MB value limit). */
export function insertSnapshots(db: DB, records: SnapshotRecord[], chunk = 50): BatchItem[] {
  const out: BatchItem[] = [];
  for (let i = 0; i < records.length; i += chunk) {
    out.push(db.run(sql`INSERT INTO forecast_snapshots (${SNAPSHOT_COLUMN_LIST}) SELECT ${SNAPSHOT_PICKS} FROM json_each(${JSON.stringify(records.slice(i, i + chunk))})`));
  }
  return out;
}

/** Points each hitlist entry at its new snapshot, keeping the old one as `previous`, in one statement. */
export function relinkHitlist(db: DB, userId: string, links: Array<{ hitlistId: string; forecastId: string }>): BatchItem {
  const payload = JSON.stringify(links.map((l) => ({ h: l.hitlistId, f: l.forecastId })));
  return db.run(sql`UPDATE creator_hitlists
    SET previous_forecast_id = latest_forecast_id,
        latest_forecast_id = (SELECT json_extract(j.value, '$.f') FROM json_each(${payload}) AS j WHERE json_extract(j.value, '$.h') = creator_hitlists.id)
    WHERE user_id = ${userId} AND id IN (SELECT json_extract(value, '$.h') FROM json_each(${payload}))`);
}

/** The latest snapshots of a hitlist, with the forecast left as stored text (no JSON parsing in the Worker). */
export async function rawSnapshotsByIds(db: DB, userId: string, ids: string[]) {
  if (!ids.length) return [];
  const t = schema.forecastSnapshots;
  return db
    .select({ id: t.id, raw: sql<string>`${t.result}`, profileVersion: t.profileVersion, programVersion: t.programVersion, modelVersion: t.modelVersion })
    .from(t)
    .where(and(eq(t.userId, userId), inIds(t.id, ids)))
    .all();
}

export async function snapshotsByIds(db: DB, userId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(schema.forecastSnapshots).where(and(eq(schema.forecastSnapshots.userId, userId), inIds(schema.forecastSnapshots.id, ids))).all();
}
