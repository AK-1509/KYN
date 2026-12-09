/**
 * Imported content is written with batched JSON statements (services/content.ts). These tests pin
 * that the stored rows are identical, value and type, to what Drizzle inserts wrote before, that
 * input order is kept across statements, and that an import is all or nothing.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { classifyChannel } from "@kyn/intelligence";
import type { VideoInput } from "@kyn/shared";
import { runRawBatch, schema } from "../src/db";
import { CLASSIFIER_VERSION, contentInserts } from "../src/services/content";
import { Client, makeApp } from "./harness";

const RECORD_COLS = "user_id, creator_id, external_id, title, description, transcript, views, likes, comments, published_at, duration_seconds, thumbnail_url, is_sponsored, source, import_batch_id";
const CLASS_COLS = "user_id, primary_niche, secondary_niche, topic, format, commercial_intent, product_verticals, placements, offer_types, markets, explanation, evidence, confidence_note, is_corrected, classifier_version";
const typed = (cols: string) => `${cols}, ${cols.split(", ").map((c) => `typeof(${c})`).join(", ")}, typeof(created_at)`;

const videos: VideoInput[] = [
  { externalId: "yt-1", title: "Budget meal prep: 5 high-protein lunches (\"cheap\" & quick) — ünïcode", description: "Groceries, supplements and a home workout.\nUse code KYN.", transcript: "today we prep protein bowls with rice and chicken ".repeat(20), views: 40210, likes: 1200, comments: 85, publishedAt: "2026-05-01T15:00:00.000Z", durationSeconds: 742, thumbnailUrl: "https://i.ytimg.com/vi/abc/hq.jpg", isSponsored: true },
  { title: "#shorts 30 second ab finisher", description: "", views: null, durationSeconds: 31 },
  { title: "VPN review — is it worth it?", description: "", isSponsored: false },
];

describe("content import", () => {
  let ctx: Awaited<ReturnType<typeof makeApp>>;
  let cl: Client;
  let creatorId: string;
  let userId: string;
  const exec = (q: string) => ctx.sqlite.exec(q)[0]?.values ?? [];

  beforeAll(async () => {
    ctx = await makeApp();
    cl = new Client(ctx.app);
    await cl.signup("import@example.com", "correct horse battery staple", "I");
    creatorId = (await cl.post("/creators", { creatorName: "I", channelName: "Import", platform: "youtube", subscribers: 1000, medianViews: 1000, uploadsPerMonth: 4, primaryNiche: "fitness", geography: { US: 1 } })).data.creator.id;
    userId = (await cl.get("/me")).data.user.id;
  });

  it("stores exactly what the previous Drizzle inserts stored", async () => {
    const profile = classifyChannel(videos);
    // The previous implementation: one Drizzle insert per row.
    const drizzleIds: string[] = [];
    for (let i = 0; i < videos.length; i++) {
      const v = videos[i]!, k = profile.items[i]!, cid = `ct_drizzle_${i}`;
      drizzleIds.push(cid);
      await ctx.db.insert(schema.contentRecords).values({ id: cid, userId, creatorId, externalId: v.externalId ?? null, title: v.title, description: v.description ?? "", transcript: v.transcript ?? null, views: v.views ?? null, likes: v.likes ?? null, comments: v.comments ?? null, publishedAt: v.publishedAt ?? null, durationSeconds: v.durationSeconds ?? null, thumbnailUrl: v.thumbnailUrl ?? null, isSponsored: v.isSponsored ?? false, source: "csv_import", importBatchId: null });
      await ctx.db.insert(schema.contentClassifications).values({ id: `cc_drizzle_${i}`, contentId: cid, userId, primaryNiche: k.primaryNiche, secondaryNiche: k.secondaryNiche, topic: k.topic, format: k.format, commercialIntent: k.commercialIntent, productVerticals: k.productVerticals.map((p) => ({ label: p.label, score: p.score })), placements: k.placements, offerTypes: k.offerTypes, markets: k.markets, explanation: k.explanation, evidence: { topics: k.topics, format: k.formatEvidence, intent: k.intentEvidence }, confidenceNote: k.confidenceNote, classifierVersion: CLASSIFIER_VERSION });
    }
    const before = new Set(exec("SELECT id FROM content_records").map((r) => r[0]));
    await runRawBatch(ctx.db, contentInserts(userId, creatorId, videos, profile, "csv_import", null));
    const batchedIds = exec("SELECT id FROM content_records ORDER BY rowid").map((r) => r[0] as string).filter((id) => !before.has(id));
    expect(batchedIds).toHaveLength(videos.length);
    for (let i = 0; i < videos.length; i++) {
      const [a, b] = [drizzleIds[i], batchedIds[i]].map((id) => exec(`SELECT ${typed(RECORD_COLS)} FROM content_records WHERE id = '${id}'`)[0]);
      expect(b).toEqual(a);
      const [ka, kb] = [drizzleIds[i], batchedIds[i]].map((id) => exec(`SELECT ${typed(CLASS_COLS)} FROM content_classifications WHERE content_id = '${id}'`)[0]);
      expect(kb).toEqual(ka);
    }
    // And Drizzle reads them back with every JSON and boolean column intact.
    const read = await cl.get(`/content/${creatorId}`);
    const one = read.data.content.find((c: { id: string }) => c.id === batchedIds[0]);
    expect(one.isSponsored).toBe(true);
    expect(Array.isArray(one.classification.productVerticals)).toBe(true);
    expect(one.classification.evidence.topics).toBeDefined();
  });

  it("keeps input order across statements and splits long payloads", async () => {
    const big = Array.from({ length: 450 }, (_, i): VideoInput => ({ title: `Video ${i}`, description: "protein recipe", transcript: i % 10 === 0 ? "x".repeat(20000) : undefined, views: i }));
    const statements = contentInserts(userId, creatorId, big, classifyChannel(big), "csv_import", null);
    expect(statements.length).toBeGreaterThan(4); // 200-row limit for both tables, plus the size limit
    const r = await cl.post("/audience/import", { kind: "videos", creatorId, rows: big, rejected: [], replace: true });
    expect(r.status).toBe(200);
    const stored = exec(`SELECT r.title, r.views, k.content_id IS NOT NULL FROM content_records AS r LEFT JOIN content_classifications AS k ON k.content_id = r.id WHERE r.creator_id = '${creatorId}' ORDER BY r.rowid`);
    expect(stored.map((s) => s[0])).toEqual(big.map((v) => v.title));
    expect(stored.every((s) => s[2] === 1)).toBe(true);
    expect(exec(`SELECT median_views FROM creator_profiles WHERE id = '${creatorId}'`)[0]![0]).toBe(225);
  });

  it("imports all or nothing", async () => {
    const count = () => Number(exec(`SELECT count(*) FROM content_records WHERE creator_id = '${creatorId}'`)[0]![0]);
    const n = count();
    // Make the classification insert fail after the import record, the deletion and the videos ran.
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    ctx.sqlite.exec("CREATE TRIGGER fail_import BEFORE INSERT ON content_classifications BEGIN SELECT RAISE(ABORT, 'boom'); END;");
    const r = await cl.post("/audience/import", { kind: "videos", creatorId, rows: videos, rejected: [], replace: true });
    ctx.sqlite.exec("DROP TRIGGER fail_import");
    quiet.mockRestore();
    expect(r.status).toBe(500);
    expect(count()).toBe(n);
  });
});
