/**
 * Batched writes for imported content. Each statement inserts many rows: the rows travel as one
 * JSON parameter and SQLite expands them with json_each, so a 1,000-video import costs a few
 * statements instead of 2,000 query builders (the CPU limit on Workers is 10 ms). JSON columns are
 * stringified here, exactly as Drizzle would store them; `content-import.test.ts` checks that the
 * stored rows are identical, value and type, to a Drizzle insert.
 */
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { CLASSIFICATION_LABELS as L, CLASSIFIER_VERSION, type StoredClassification } from "@kyn/intelligence";
import type { VideoInput } from "@kyn/shared";
import { newId } from "./crypto";

export { CLASSIFIER_VERSION };

/*
 * A classification computed in the browser (the same classifier, CLASSIFIER_VERSION). It only
 * affects the importing user's own workspace, where they can already correct any classification,
 * so the API checks its shape rather than recomputing it: every label must be one the classifier
 * can emit, and every size and number is bounded. Keys are declared in the order the classifier
 * writes them, so the stored JSON is byte-identical to a server-side classification.
 */
const score = z.number().finite().min(0).max(1e6);
const evidenceSchema = z.object({ term: z.string().max(80), field: z.enum(["title", "description", "transcript"]), weight: score });
const evidenceList = z.array(evidenceSchema).max(6);
export const storedClassificationSchema = z.object({
  primaryNiche: z.enum(L.niches).nullable(),
  secondaryNiche: z.enum(L.niches).nullable(),
  topic: z.enum(L.topics).nullable(),
  format: z.enum(L.formats),
  commercialIntent: z.enum(L.intents),
  productVerticals: z.array(z.object({ label: z.enum(L.verticals), score })).max(4),
  placements: z.array(z.enum(L.placements)).max(L.placements.length),
  offerTypes: z.array(z.enum(L.offerTypes)).max(L.offerTypes.length),
  markets: z.array(z.enum(L.markets)).max(L.markets.length),
  explanation: z.string().max(600),
  evidence: z.object({ topics: z.array(z.object({ label: z.enum(L.topics), score, evidence: evidenceList })).max(5), format: evidenceList, intent: evidenceList }),
  confidenceNote: z.string().max(120),
}) satisfies z.ZodType<StoredClassification>;

const RECORD_COLUMNS = [
  "id", "user_id", "creator_id", "external_id", "title", "description", "transcript", "views", "likes", "comments", "published_at",
  "duration_seconds", "thumbnail_url", "is_sponsored", "source", "import_batch_id",
] as const;
const CLASSIFICATION_COLUMNS = [
  "id", "content_id", "user_id", "primary_niche", "secondary_niche", "topic", "format", "commercial_intent", "product_verticals",
  "placements", "offer_types", "markets", "explanation", "evidence", "confidence_note", "classifier_version",
] as const;
type Row<C extends readonly string[]> = Record<C[number], string | number | null>;

/** About 1 MB of JSON per statement at most (D1 allows 2 MB per value), and at most 200 rows. */
const MAX_CHARS = 1_000_000;
const MAX_ROWS = 200;

function insertJson(table: string, columns: readonly string[], rows: Array<Record<string, unknown>>): SQL[] {
  const list = sql.raw(columns.join(", "));
  const picks = sql.raw(columns.map((c) => `json_extract(value, '$.${c}')`).join(", "));
  const out: SQL[] = [];
  let part: string[] = [];
  let chars = 0;
  const flush = () => {
    if (part.length) out.push(sql`INSERT INTO ${sql.raw(table)} (${list}) SELECT ${picks} FROM json_each(${`[${part.join(",")}]`})`);
    part = [];
    chars = 0;
  };
  for (const r of rows) {
    const json = JSON.stringify(r);
    if (part.length && (chars + json.length > MAX_CHARS || part.length >= MAX_ROWS)) flush();
    part.push(json);
    chars += json.length + 1;
  }
  flush();
  return out;
}

/** Statements that insert the videos and their classifications, in order (rowid order = input order). */
export function contentInserts(
  userId: string,
  creatorId: string,
  videos: VideoInput[],
  classifications: StoredClassification[],
  source: string,
  batchId: string | null,
): SQL[] {
  const records: Array<Row<typeof RECORD_COLUMNS>> = [];
  const classificationRows: Array<Row<typeof CLASSIFICATION_COLUMNS>> = [];
  videos.forEach((v, i) => {
    const cid = newId("ct_");
    records.push({
      id: cid,
      user_id: userId,
      creator_id: creatorId,
      external_id: v.externalId ?? null,
      title: v.title,
      description: v.description ?? "",
      transcript: v.transcript ?? null,
      views: v.views ?? null,
      likes: v.likes ?? null,
      comments: v.comments ?? null,
      published_at: v.publishedAt ?? null,
      duration_seconds: v.durationSeconds ?? null,
      thumbnail_url: v.thumbnailUrl ?? null,
      is_sponsored: v.isSponsored ? 1 : 0,
      source,
      import_batch_id: batchId,
    });
    const k = classifications[i]!;
    classificationRows.push({
      id: newId("cc_"),
      content_id: cid,
      user_id: userId,
      primary_niche: k.primaryNiche,
      secondary_niche: k.secondaryNiche,
      topic: k.topic,
      format: k.format,
      commercial_intent: k.commercialIntent,
      product_verticals: JSON.stringify(k.productVerticals),
      placements: JSON.stringify(k.placements),
      offer_types: JSON.stringify(k.offerTypes),
      markets: JSON.stringify(k.markets),
      explanation: k.explanation,
      evidence: JSON.stringify(k.evidence),
      confidence_note: k.confidenceNote,
      classifier_version: CLASSIFIER_VERSION,
    });
  });
  return [...insertJson("content_records", RECORD_COLUMNS, records), ...insertJson("content_classifications", CLASSIFICATION_COLUMNS, classificationRows)];
}
