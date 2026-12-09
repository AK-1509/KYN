/**
 * Batched writes for imported content. Each statement inserts many rows: the rows travel as one
 * JSON parameter and SQLite expands them with json_each, so a 1,000-video import costs a few
 * statements instead of 2,000 query builders (the CPU limit on Workers is 10 ms). JSON columns are
 * stringified here, exactly as Drizzle would store them; `content-import.test.ts` checks that the
 * stored rows are identical, value and type, to a Drizzle insert.
 */
import { sql, type SQL } from "drizzle-orm";
import type { ChannelProfile } from "@kyn/intelligence";
import type { VideoInput } from "@kyn/shared";
import { newId } from "./crypto";

export const CLASSIFIER_VERSION = "kyn-lexicon-tfidf-1.0";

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
  profile: ChannelProfile,
  source: string,
  batchId: string | null,
): SQL[] {
  const records: Array<Row<typeof RECORD_COLUMNS>> = [];
  const classifications: Array<Row<typeof CLASSIFICATION_COLUMNS>> = [];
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
    const k = profile.items[i]!;
    classifications.push({
      id: newId("cc_"),
      content_id: cid,
      user_id: userId,
      primary_niche: k.primaryNiche,
      secondary_niche: k.secondaryNiche,
      topic: k.topic,
      format: k.format,
      commercial_intent: k.commercialIntent,
      product_verticals: JSON.stringify(k.productVerticals.map((p) => ({ label: p.label, score: p.score }))),
      placements: JSON.stringify(k.placements),
      offer_types: JSON.stringify(k.offerTypes),
      markets: JSON.stringify(k.markets),
      explanation: k.explanation,
      evidence: JSON.stringify({ topics: k.topics, format: k.formatEvidence, intent: k.intentEvidence }),
      confidence_note: k.confidenceNote,
      classifier_version: CLASSIFIER_VERSION,
    });
  });
  return [...insertJson("content_records", RECORD_COLUMNS, records), ...insertJson("content_classifications", CLASSIFICATION_COLUMNS, classifications)];
}
