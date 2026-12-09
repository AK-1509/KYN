/**
 * Hitlist recalculation writes snapshots in batched statements (services/forecasts.ts) and skips
 * forecasts that did not change. These tests pin both: stored rows are byte-identical to what a
 * Drizzle insert would write, and nothing is lost or duplicated.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { forecastFor, insertSnapshots, snapshotInsert, snapshotRecord } from "../src/services/forecasts";
import { getOwnedCreator } from "../src/services/workspace";
import { runRawBatch } from "../src/db";
import { Client, makeApp } from "./harness";

describe("hitlist recalculation", () => {
  let cl: Client;
  let creatorId: string;
  let ctx: Awaited<ReturnType<typeof makeApp>>;
  const snapshotCount = () => Number(ctx.sqlite.exec("SELECT count(*) FROM forecast_snapshots")[0]!.values[0]![0]);
  const links = () => ctx.sqlite.exec("SELECT sponsor_id, latest_forecast_id, previous_forecast_id FROM creator_hitlists ORDER BY sponsor_id")[0]!.values;

  beforeAll(async () => {
    ctx = await makeApp();
    cl = new Client(ctx.app);
    await cl.signup("recalc@example.com", "correct horse battery staple", "R");
    creatorId = (await cl.post("/creators", { creatorName: "R", channelName: "Recalc", platform: "youtube", subscribers: 120000, medianViews: 40000, uploadsPerMonth: 4, primaryNiche: "fitness", secondaryNiches: [], geography: { US: 1 }, scenarioCtr: 0.02 })).data.creator.id;
    for (const s of ["factor", "ag1", "nordvpn", "myprotein"]) expect((await cl.post("/hitlist", { creatorId, sponsorId: s })).status).toBe(201);
  });

  it("keeps the existing snapshot when a forecast comes out identical", async () => {
    const n = snapshotCount();
    const before = links();
    const r = await cl.post("/hitlist/recalculate", { creatorId });
    expect(r.status).toBe(200);
    expect(r.data.updated).toBe(4);
    expect(r.data.rewritten).toBe(0);
    expect(r.data.changes).toEqual([]);
    expect(snapshotCount()).toBe(n);
    expect(links()).toEqual(before);
  });

  it("writes a new snapshot for each changed forecast and keeps the old one as previous", async () => {
    const n = snapshotCount();
    const before = links();
    expect((await cl.patch(`/creators/${creatorId}`, { scenarioCtr: 0.04 })).status).toBe(200);
    const r = await cl.post("/hitlist/recalculate", { creatorId });
    expect(r.status).toBe(200);
    expect(r.data.rewritten).toBe(4);
    expect(snapshotCount()).toBe(n + 4);
    const after = links();
    after.forEach((row, i) => {
      expect(row[2]).toBe(before[i]![1]);
      expect(row[1]).not.toBe(before[i]![1]);
    });
    // The hitlist reads the new snapshots back through Drizzle, with every JSON column intact.
    const list = await cl.get(`/hitlist?creatorId=${creatorId}`);
    expect(list.status).toBe(200);
    const fresh = await cl.post("/forecasts/estimate", { creatorId, sponsorId: "factor" });
    const stored = ctx.sqlite.exec(`SELECT result FROM forecast_snapshots WHERE id = '${after.find((x) => x[0] === "factor")![1]}'`)[0]!.values[0]![0] as string;
    expect(JSON.parse(stored)).toEqual(fresh.data.forecast);
    // Snapshots stay immutable.
    expect(() => ctx.sqlite.exec(`UPDATE forecast_snapshots SET status = 'x' WHERE id = '${after[0]![1]}'`)).toThrow();
  });

  it("stores exactly what a Drizzle insert stores", async () => {
    const user = ctx.sqlite.exec("SELECT id FROM users WHERE email = 'recalc@example.com'")[0]!.values[0]![0] as string;
    const creator = await getOwnedCreator(ctx.db, user, creatorId);
    const { forecast } = await forecastFor(ctx.db, user, creator, "ag1");
    const viaDrizzle = snapshotInsert(ctx.db, user, creator, forecast, "hitlist", null, 3);
    await viaDrizzle.query;
    const rec = snapshotRecord(user, creator, forecast, "hitlist", 3);
    await runRawBatch(ctx.db, insertSnapshots([rec]));
    const cols = "user_id, creator_id, sponsor_id, program_id, kind, label, profile_version, program_version, catalog_version, horizon_days, assumptions, benchmark_ids, model_version, data_availability, limitations, family, status, expected_approved, net_earnings_minor, currency, result";
    const typed = cols.split(", ").map((c) => `typeof(${c})`).join(", ");
    const [a, b] = [viaDrizzle.id, rec.id].map((id) => ctx.sqlite.exec(`SELECT ${cols}, ${typed} FROM forecast_snapshots WHERE id = '${id}'`)[0]!.values[0]);
    expect(b).toEqual(a);
  });
});
