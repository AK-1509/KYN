/**
 * Terms acceptance at sign-up, the data-sharing opt-in, and the pooled dataset built from it:
 * only opted-in accounts, only creator-supplied data, and nothing that identifies the creator.
 */
import { describe, expect, it } from "vitest";
import type { Database } from "sql.js";
import { DATA_SHARING_VERSION, deriveAuthKey, TERMS_VERSION } from "@kyn/shared";
import { buildDataset, datasetQueries, type DatasetRows, type Row } from "../src/services/dataset";
import { Client, makeApp } from "./harness";

const PW = "correct horse battery staple";

function rowsOf(sqlite: Database, sql: string): Row[] {
  const res = sqlite.exec(sql)[0];
  if (!res) return [];
  return res.values.map((v) => Object.fromEntries(res.columns.map((c, i) => [c, v[i]])));
}
function dataset(sqlite: Database) {
  const q = datasetQueries();
  const rows: DatasetRows = { creators: rowsOf(sqlite, q.creators), audience: rowsOf(sqlite, q.audience), content: rowsOf(sqlite, q.content), campaigns: rowsOf(sqlite, q.campaigns) };
  return buildDataset(rows, (id) => `p_${id.length}_${id.slice(-3)}`, new Date("2026-12-11T00:00:00Z"));
}

async function creatorWithData(cl: Client, name: string, extra: Record<string, unknown> = {}) {
  const r = await cl.post("/creators", {
    creatorName: name,
    channelName: `${name}'s Secret Channel`,
    platform: "youtube",
    channelUrl: `https://www.youtube.com/@${name.toLowerCase()}`,
    subscribers: 50000,
    medianViews: 20000,
    uploadsPerMonth: 4,
    primaryNiche: "fitness",
    geography: { US: 0.6, GB: 0.2, OTHER: 0.2 },
    videos: Array.from({ length: 6 }, (_, i) => ({ title: `${name} private title ${i}`, description: "Personal description", views: 15000 + i * 1000, publishedAt: `2026-0${i + 1}-15T10:00:00Z` })),
    ...extra,
  });
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  return r.data.creator.id as string;
}

describe("Terms of Service", () => {
  it("must be accepted to sign up, and the accepted version is recorded", async () => {
    const { app, sqlite } = await makeApp();
    const cl = new Client(app);
    const authKey = await deriveAuthKey("t@example.com", PW);
    const refused = await cl.post("/auth/signup", { email: "t@example.com", name: "T", authKey });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.data)).toMatch(/Terms of Service/);
    expect((await cl.post("/auth/signup", { email: "t@example.com", name: "T", authKey, acceptTerms: false })).status).toBe(400);
    expect((await cl.post("/auth/signup", { email: "t@example.com", name: "T", authKey, acceptTerms: true })).status).toBe(201);
    const [version, at] = sqlite.exec("SELECT terms_version, terms_accepted_at FROM users WHERE email = 't@example.com'")[0]!.values[0]!;
    expect(version).toBe(TERMS_VERSION);
    expect(String(at)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const me = await cl.get("/me");
    expect(me.data.terms).toEqual({ accepted: TERMS_VERSION, current: TERMS_VERSION });
  });

  it("asks accounts from before the Terms to accept the current version, and only that version", async () => {
    const { app, sqlite } = await makeApp();
    const cl = new Client(app);
    await cl.signup("old@example.com", PW, "Old");
    sqlite.exec("UPDATE users SET terms_version = NULL, terms_accepted_at = NULL WHERE email = 'old@example.com'");
    expect((await cl.get("/me")).data.terms).toEqual({ accepted: null, current: TERMS_VERSION });
    expect((await cl.req("PUT", "/account/terms", { version: "2020-01-01" })).status).toBe(400);
    expect((await new Client(app).req("PUT", "/account/terms", { version: TERMS_VERSION })).status).toBe(401);
    const ok = await cl.req("PUT", "/account/terms", { version: TERMS_VERSION });
    expect(ok.status).toBe(200);
    expect((await cl.get("/me")).data.terms).toEqual({ accepted: TERMS_VERSION, current: TERMS_VERSION });
  });
});

describe("data-sharing opt-in", () => {
  it("is unanswered until the creator chooses, can be changed, and is in the account export", async () => {
    const { app, sqlite } = await makeApp();
    const cl = new Client(app);
    await cl.signup("c@example.com", PW, "C");
    expect((await cl.get("/me")).data.dataSharing).toBeNull();
    const yes = await cl.req("PUT", "/account/data-sharing", { share: true });
    expect(yes.status).toBe(200);
    expect(yes.data).toMatchObject({ dataSharing: true, version: DATA_SHARING_VERSION });
    expect((await cl.get("/me")).data.dataSharing).toBe(true);
    expect((await cl.req("PUT", "/account/data-sharing", { share: false })).status).toBe(200);
    expect((await cl.get("/me")).data.dataSharing).toBe(false);
    const exported = await cl.get("/account/export");
    expect(exported.data.user).toMatchObject({ dataSharing: false, dataSharingVersion: DATA_SHARING_VERSION, termsVersion: TERMS_VERSION });
    // A yes given to an older wording of the question counts as unanswered.
    sqlite.exec("UPDATE users SET data_sharing = 1, data_sharing_version = '2020-01-01' WHERE email = 'c@example.com'");
    expect((await cl.get("/me")).data.dataSharing).toBeNull();
  });

  it("needs sign-in, CSRF and a boolean", async () => {
    const { app } = await makeApp();
    const anon = new Client(app);
    expect((await anon.req("PUT", "/account/data-sharing", { share: true })).status).toBe(401);
    const cl = new Client(app);
    await cl.signup("d@example.com", PW, "D");
    expect((await cl.req("PUT", "/account/data-sharing", { share: "yes" })).status).toBe(400);
    const csrf = cl.csrf;
    cl.csrf = "";
    expect((await cl.req("PUT", "/account/data-sharing", { share: true })).status).toBe(403);
    cl.csrf = csrf;
  });
});

describe("pooled dataset", () => {
  it("includes only opted-in creators' own data, pseudonymised, and never YouTube data", async () => {
    const { app, sqlite } = await makeApp();
    const sharer = new Client(app);
    await sharer.signup("sharer@example.com", PW, "Sharer");
    const sharerId = await creatorWithData(sharer, "Sharer");
    // The same account's second profile came from a channel link: its YouTube numbers stay out.
    const linkedId = await creatorWithData(sharer, "Linked", { videoSource: "youtube_link" });
    await sharer.req("PUT", "/account/data-sharing", { share: true });

    const decliner = new Client(app);
    await decliner.signup("decliner@example.com", PW, "Decliner");
    await creatorWithData(decliner, "Decliner");
    await decliner.req("PUT", "/account/data-sharing", { share: false });

    const silent = new Client(app);
    await silent.signup("silent@example.com", PW, "Silent");
    await creatorWithData(silent, "Silent");

    // A campaign result recorded by the sharer.
    const sponsorId = (await sharer.get("/sponsors?limit=1")).data.sponsors[0].id;
    const op = await sharer.post("/outreach/opportunities", { creatorId: sharerId, sponsorId });
    await sharer.patch(`/outreach/opportunities/${op.data.opportunity.id}`, { stage: "secured", agreedPayoutMinor: 50000 });
    const cp = await sharer.post("/campaigns", { opportunityId: op.data.opportunity.id, sponsorId });
    expect(cp.status, JSON.stringify(cp.data)).toBe(201);
    expect((await sharer.post(`/campaigns/${cp.data.id}/observations`, { hits: 21000, outboundClicks: 400, sales: 12, approvedConversions: 11, maturity: "mature", notes: "Private note about the deal" })).status).toBe(201);

    const d = dataset(sqlite);
    expect(d.counts).toEqual({ creators: 2, videos: 6, campaignObservations: 1 });
    const own = d.creators.find((c) => c.medianViews != null)!;
    expect(own).toMatchObject({ platform: "youtube", stage: "established", primaryNiche: "fitness", subscribers: 50000, medianViews: 20000, uploadsPerMonth: 4 });
    expect(own.audience).toMatchObject({ source: "manual", geography: { US: 0.6, GB: 0.2, OTHER: 0.2 } });
    const linked = d.creators.find((c) => c !== own)!;
    expect(linked).toMatchObject({ subscribers: null, medianViews: null, uploadsPerMonth: null });
    expect(d.content.every((v) => v.source === "manual" && v.publishedMonth?.length === 7)).toBe(true);
    expect(d.campaigns[0]).toMatchObject({ hits: 21000, outboundClicks: 400, sales: 12, maturity: "mature" });

    const text = JSON.stringify(d);
    for (const secret of ["sharer@", "decliner", "Decliner", "silent", "Silent", "Secret Channel", "private title", "Personal description", "youtube.com/@", "Private note", sharerId, linkedId])
      expect(text, secret).not.toContain(secret);
    // Dates are cut to the month; only the export time and the consent version (a date) are full dates.
    expect(JSON.stringify({ ...d, exportedAt: null, consentVersion: null })).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("refuses anything but a version-shaped consent value in its SQL", () => {
    expect(() => datasetQueries("1' OR '1'='1")).toThrow();
  });
});
