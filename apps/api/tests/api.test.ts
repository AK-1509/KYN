import { AUTH_KDF_ITERATIONS, deriveAuthKey } from "@kyn/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { Client, makeApp } from "./harness";

const creatorBody = {
  creatorName: "Test Creator",
  channelName: "TestFit",
  platform: "youtube",
  subscribers: 170000,
  medianViews: 50000,
  uploadsPerMonth: 4,
  primaryNiche: "fitness",
  secondaryNiches: ["nutrition"],
  geography: { US: 0.6, GB: 0.1, CA: 0.08, OTHER: 0.22 },
  scenarioCtr: 0.02,
};

async function signedIn(app: ReturnType<typeof createApp>, email: string) {
  const cl = new Client(app);
  const r = await cl.signup(email, "correct horse battery staple", email.split("@")[0]!);
  expect(r.status).toBe(201);
  return cl;
}

describe("app construction", () => {
  it("refuses development auth in production and staging", async () => {
    const { db } = await makeApp();
    expect(() => createApp(() => db, { mode: "production", devAuth: true })).toThrow();
    expect(() => createApp(() => db, { mode: "staging", devAuth: true })).toThrow();
  });
  it("does not expose the dev-login route in production", async () => {
    const { app } = await makeApp();
    const cl = new Client(app);
    const r = await cl.post("/auth/dev-login");
    expect([401, 403, 404]).toContain(r.status);
  });
});

describe("API", () => {
  let app: ReturnType<typeof createApp>;
  let sqlite: Awaited<ReturnType<typeof makeApp>>["sqlite"];
  let a: Client;
  let b: Client;
  let creatorA: string;
  let creatorB: string;

  beforeAll(async () => {
    ({ app, sqlite } = await makeApp());
    a = await signedIn(app, "alice@example.com");
    b = await signedIn(app, "bob@example.com");
    creatorA = (await a.post("/creators", creatorBody)).data.creator.id;
    creatorB = (await b.post("/creators", { ...creatorBody, channelName: "BobFit" })).data.creator.id;
  });

  it("serves health and security headers", async () => {
    const r = await new Client(app).get("/health");
    expect(r.status).toBe(200);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("default-src");
  });

  it("requires authentication for workspace routes", async () => {
    const anon = new Client(app);
    expect((await anon.get("/creators")).status).toBe(401);
    expect((await anon.get("/me")).data.user).toBeNull();
  });

  it("sets a secure HttpOnly session cookie and supports login/logout", async () => {
    const cl = new Client(app);
    const r = await cl.signup("carol@example.com", "another long password", "Carol");
    const cookie = r.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect((await cl.post("/auth/logout")).status).toBe(200);
    expect((await cl.get("/creators")).status).toBe(401);
    const bad = await cl.login("carol@example.com", "wrong password here");
    expect(bad.status).toBe(401);
    const ok = await cl.login("carol@example.com", "another long password");
    expect(ok.status).toBe(200);
    expect((await cl.get("/creators")).status).toBe(200);
  });

  it("rejects duplicate sign-up", async () => {
    const r = await new Client(app).signup("alice@example.com", "correct horse battery staple", "x");
    expect(r.status).toBe(409);
  });

  it("accepts only a client-derived key, never a raw password", async () => {
    const cl = new Client(app);
    const raw = await cl.post("/auth/signup", { email: "erin@example.com", password: "correct horse battery staple", name: "Erin" });
    expect(raw.status).toBe(400);
    const plain = await cl.post("/auth/signup", { email: "erin@example.com", authKey: "correct horse battery staple", name: "Erin" });
    expect(plain.status).toBe(400);
    const key = await deriveAuthKey("Erin@Example.com ", "correct horse battery staple");
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(key).toBe(await deriveAuthKey("erin@example.com", "correct horse battery staple"));
    expect((await cl.post("/auth/signup", { email: "erin@example.com", authKey: key, name: "Erin", acceptTerms: true })).status).toBe(201);
    const row = sqlite.exec("SELECT password_hash, password_salt, password_iterations FROM users WHERE email = 'erin@example.com'")[0]!.values[0]!;
    expect(row[0]).not.toBe(key); // only a salted hash of the derived key is stored
    expect(row[1]).toBeTruthy();
    expect(row[2]).toBe(AUTH_KDF_ITERATIONS);
    // A key derived for another email does not sign in.
    const other = await deriveAuthKey("someone@example.com", "correct horse battery staple");
    expect((await new Client(app).post("/auth/login", { email: "erin@example.com", authKey: other })).status).toBe(401);
  });

  it("enforces CSRF on state-changing requests", async () => {
    const noToken = new Client(app);
    noToken.cookie = a.cookie;
    const r1 = await noToken.post("/creators", creatorBody);
    expect(r1.status).toBe(403);
    const r2 = await a.req("POST", "/creators", creatorBody, { origin: "https://evil.example" });
    expect(r2.status).toBe(403);
  });

  it("lists the verified catalog and returns forecasts per family", async () => {
    const r = await a.get(`/sponsors?creatorId=${creatorA}`);
    expect(r.status).toBe(200);
    expect(r.data.sponsors.length).toBeGreaterThan(100);
    // No fictional demo programs in real workspaces.
    expect(r.data.sponsors.some((s: { isFictional?: boolean }) => s.isFictional)).toBe(false);
  });

  it("estimates a forecast with evidence labels and saves an immutable snapshot", async () => {
    const est = await a.post("/forecasts/estimate", { creatorId: creatorA, sponsorId: "factor" });
    expect(est.status).toBe(200);
    const f = est.data.forecast;
    expect(["forecast", "scenario", "needs_more_data"]).toContain(f.status);
    expect(f.stages.length).toBeGreaterThan(0);
    for (const s of f.stages) expect(typeof s.evidence).toBe("string");
    const saved = await a.post("/forecasts/save", { creatorId: creatorA, sponsorId: "factor" });
    expect(saved.status).toBe(201);
    const id = saved.data.id;
    expect((await a.get(`/forecasts/${id}`)).status).toBe(200);
    // Ownership isolation: Bob cannot read Alice's snapshot.
    expect((await b.get(`/forecasts/${id}`)).status).toBe(404);
  });

  it("isolates creator profiles between users (acceptance 26)", async () => {
    expect((await b.get(`/audience/${creatorA}`)).status).toBe(404);
    expect((await b.patch(`/creators/${creatorA}`, { medianViews: 1 })).status).toBe(404);
    expect((await b.post("/forecasts/estimate", { creatorId: creatorA, sponsorId: "factor" })).status).toBe(404);
    const list = await b.get("/creators");
    expect(list.data.creators.map((x: { id: string }) => x.id)).toEqual([creatorB]);
  });

  it("reports repeat sponsorships on the creator's own videos, scoped to the owner", async () => {
    const read = "This video is sponsored by NordVPN. Get 60% off at https://nordvpn.com/testfit";
    const videos = [
      { title: "Leg day", description: read, publishedAt: "2023-01-05T00:00:00Z", views: 40000 },
      { title: "Push day", description: read, publishedAt: "2023-01-19T00:00:00Z", views: 42000 },
      { title: "VPN myths", description: "I compared NordVPN and Surfshark for this one.", publishedAt: "2023-02-20T00:00:00Z", views: 30000 },
      { title: "Pull day", description: read, publishedAt: "2023-05-01T00:00:00Z", views: 41000 },
      ...Array.from({ length: 8 }, (_, i) => ({ title: `Workout ${i}`, description: "No equipment needed.", publishedAt: `2023-0${(i % 8) + 1}-10T00:00:00Z`, views: 35000 })),
    ];
    expect((await a.post("/content", { creatorId: creatorA, videos })).status).toBe(201);
    const r = await a.get(`/audience/${creatorA}/sponsorships`);
    expect(r.status).toBe(200);
    expect(r.data.placements.map((p: { brandId: string }) => p.brandId)).toEqual(["nordvpn", "nordvpn", "nordvpn"]);
    expect(r.data.bookings.map((x: { placements: number; renewed: boolean | null }) => [x.placements, x.renewed])).toEqual([[2, true], [1, false]]);
    expect(r.data.channel.retention).toMatchObject({ renewals: 1, eligible: 2, indexStatus: "no_cross_channel_baseline" });
    expect(r.data.channel.cpm.status).toBe("unavailable");
    expect(r.data.baselineChannels).toBe(1);
    expect((await a.get(`/audience/${creatorA}/sponsorships?renewalWindowDays=5`)).status).toBe(400);
    expect((await b.get(`/audience/${creatorA}/sponsorships`)).status).toBe(404);
  });

  it("imports past sponsorships from files as completed campaigns, scoped to the owner", async () => {
    const deals = [
      { brand: "NordVPN", date: "2024-03-01T00:00:00.000Z", videoTitle: "Leg day", family: "sales", views: 41000, clicks: 410, sales: 31, approved: 29, feeMinor: 250000, currency: "USD", attribution: "affiliate_link" },
      { brand: "Tiny Kettle Co", date: "2024-05-01T00:00:00.000Z", family: "leads", views: 30000, clicks: 200, leads: 18, attribution: "brand_reported", vertical: "supplements" },
      { brand: "Bad Row", date: "2024-06-01T00:00:00.000Z", family: "sales", views: 100, clicks: 50, sales: 10, approved: 20, attribution: "affiliate_link" },
    ];
    const r = await a.post("/campaigns/history", { creatorId: creatorA, filenames: ["deals.xlsx"], deals });
    expect(r.status).toBe(201);
    expect(r.data.created.map((x: { brand: string; newSponsor: boolean }) => [x.brand, x.newSponsor])).toEqual([["NordVPN", false], ["Tiny Kettle Co", true]]);
    expect(r.data.skipped).toEqual([{ brand: "Bad Row", reason: "Approved conversions can't exceed sales." }]);
    expect(r.data.mature).toBe(2);

    const list = await a.get("/campaigns");
    const imported = list.data.campaigns.filter((x: { name: string }) => /Leg day|Tiny Kettle/.test(x.name));
    expect(imported).toHaveLength(2);
    expect(imported.every((x: { status: string; originalForecast: unknown }) => x.status === "completed" && x.originalForecast === null)).toBe(true);
    // The new brand is a private sponsor; another user can't see it.
    const priv = r.data.created[1].sponsorId;
    expect((await a.get(`/sponsors/${priv}`)).status).toBe(200);
    expect((await b.get(`/sponsors/${priv}`)).status).toBe(404);
    expect((await a.get("/sponsors/brands")).data.brands.some((x: { id: string }) => x.id === priv)).toBe(true);
    expect((await b.get("/sponsors/brands")).data.brands.some((x: { id: string }) => x.id === priv)).toBe(false);

    // Your own numbers, per conversion family, and your fee per thousand views.
    const sum = (await a.get(`/campaigns/summary?creatorId=${creatorA}`)).data.yourNumbers;
    const fam = (f: string) => sum.families.find((x: { family: string }) => x.family === f);
    expect(fam("sales")).toMatchObject({ campaigns: 1, ctr: { k: 410, n: 41000 }, conversion: { k: 31, n: 410 }, approval: { k: 29, n: 31 } });
    expect(fam("leads")).toMatchObject({ campaigns: 1, conversion: { k: 18, n: 200 } });
    expect(sum.feePerThousandViews).toEqual([{ currency: "USD", medianMinor: 6098, low: 6098, high: 6098, deals: 1 }]);

    // Importing the same file again creates nothing new.
    const again = await a.post("/campaigns/history", { creatorId: creatorA, deals: deals.slice(0, 2) });
    expect(again.data.created).toHaveLength(0);
    expect(again.data.skipped.map((x: { reason: string }) => x.reason)).toEqual(["already imported", "already imported"]);
    expect((await b.post("/campaigns/history", { creatorId: creatorA, deals })).status).toBe(404);
    expect((await a.post("/campaigns/history", { creatorId: creatorA, deals: [{ brand: "X", videoUrl: "javascript:alert(1)" }] })).status).toBe(400);
  });

  it("keeps user-submitted sponsors private to the submitter", async () => {
    const r = await a.post("/sponsors/submit", { brandName: "Alice Private Brand", website: "https://alice-private-brand.example", productVertical: "supplements" });
    expect(r.status).toBe(201);
    const id = r.data.sponsorId;
    expect((await a.get(`/sponsors/${id}`)).status).toBe(200);
    expect((await b.get(`/sponsors/${id}`)).status).toBe(404);
  });

  it("accepts only http(s) links, never javascript: or data:", async () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "ftp://files.example/x"]) {
      expect((await a.post("/sponsors/submit", { brandName: "Bad Link", productVertical: "supplements", website: bad })).status).toBe(400);
      expect((await a.post("/sponsors/submit", { brandName: "Bad Link", productVertical: "supplements", contactUrl: bad })).status).toBe(400);
      expect((await a.patch(`/creators/${creatorA}`, { channelUrl: bad })).status).toBe(400);
    }
    expect((await a.post("/sponsors/submit", { brandName: "Plain Http", productVertical: "supplements", website: "http://plain-http.example" })).status).toBe(201);
  });

  it("evaluates an arbitrary offer with its flat fee (acceptance 9)", async () => {
    const r = await a.post("/sponsors/submit", {
      brandName: "Hydra Bottle Co",
      productVertical: "supplements",
      compensationModels: ["hybrid"],
      guaranteedFeeMinor: 50000,
      commissionPct: 10,
      currency: "USD",
    });
    expect(r.status).toBe(201);
    const est = await a.post("/forecasts/estimate", { creatorId: creatorA, sponsorId: r.data.sponsorId });
    expect(est.status).toBe(200);
    expect(est.data.forecast.guaranteedFeeMinor).toBe(50000);
    // An explicit override still wins over the offer's default.
    const edited = await a.post("/forecasts/estimate", { creatorId: creatorA, sponsorId: r.data.sponsorId, assumptions: { guaranteedFeeMinor: 80000 } });
    expect(edited.data.forecast.guaranteedFeeMinor).toBe(80000);
    // Bulk listings apply the same default.
    const list = await a.get(`/sponsors?creatorId=${creatorA}&q=Hydra`);
    expect(list.data.sponsors[0].forecast.netEarningsMinor ?? 50000).toBeGreaterThanOrEqual(50000);
  });

  it("maintains a hitlist and exports CSV", async () => {
    const add = await a.post("/hitlist", { creatorId: creatorA, sponsorId: "factor" });
    expect([200, 201]).toContain(add.status);
    await a.post("/hitlist", { creatorId: creatorA, sponsorId: "hellofresh" });
    const hl = await a.get(`/hitlist?creatorId=${creatorA}`);
    expect(hl.status).toBe(200);
    const csv = await a.get(`/hitlist/export?creatorId=${creatorA}`);
    expect(csv.status).toBe(200);
    expect(String(csv.data)).toContain("Factor");
    expect((await b.get(`/hitlist?creatorId=${creatorA}`)).status).toBe(404);
  });

  it("runs the outreach CRM flow without auto-sending", async () => {
    const op = await a.post("/outreach/opportunities", { creatorId: creatorA, sponsorId: "factor" });
    expect(op.status).toBe(201);
    const opId = op.data.opportunity.id;
    const dup = await a.post("/outreach/opportunities", { creatorId: creatorA, sponsorId: "factor" });
    expect(dup.data.existed).toBe(true);
    const draft = await a.post(`/outreach/${opId}/generate-draft`, { kind: "initial_inquiry" });
    expect(draft.status).toBe(200);
    expect(draft.data.mailto).toMatch(/^mailto:/);
    // Sent cannot be recorded directly; a draft must be saved and then confirmed by the creator.
    const direct = await a.post(`/outreach/${opId}/messages`, { direction: "outbound", subject: draft.data.draft.subject, body: draft.data.draft.body, status: "sent" });
    expect(direct.status).toBe(400);
    const saved = await a.post(`/outreach/${opId}/messages`, { direction: "outbound", kind: "initial_inquiry", subject: draft.data.draft.subject, body: draft.data.draft.body });
    expect(saved.status).toBe(201);
    // A draft is not "sent" until the creator confirms.
    let detail = await a.get(`/outreach/${opId}`);
    expect(detail.data.messages.every((m: { status: string }) => m.status !== "sent")).toBe(true);
    const sent = await a.post(`/outreach/${opId}/confirm-sent`, { messageId: saved.data.id });
    expect(sent.status).toBe(200);
    detail = await a.get(`/outreach/${opId}`);
    expect(detail.data.messages.some((m: { status: string }) => m.status === "sent")).toBe(true);
    const tasks = await a.get("/outreach/tasks");
    expect(tasks.data.tasks.some((t: { opportunityId: string }) => t.opportunityId === opId)).toBe(true);
    // Bob cannot see Alice's opportunity.
    expect((await b.get(`/outreach/${opId}`)).status).toBe(404);
    // Agreed terms -> campaign
    const patched = await a.patch(`/outreach/opportunities/${opId}`, { stage: "secured", agreedPayoutMinor: 2500, agreedGuaranteedFeeMinor: 0 });
    expect(patched.status).toBe(200);
    const cp = await a.post("/campaigns", { opportunityId: opId, sponsorId: "factor" });
    expect(cp.status).toBe(201);
    const cpId = cp.data.id;
    const obs = await a.post(`/campaigns/${cpId}/observations`, { hits: 54200, outboundClicks: 1420, sales: 81, approvedConversions: 81, maturity: "mature" });
    expect(obs.status).toBe(201);
    const view = await a.get(`/campaigns/${cpId}`);
    expect(view.status).toBe(200);
    expect(view.data.metrics.netMinor).toBe(81 * 2500);
    expect(view.data.comparison.length).toBe(4);
    expect((await b.get(`/campaigns/${cpId}`)).status).toBe(404);
  });

  it("exports account data and deletes the account", async () => {
    const cl = await signedIn(app, "dave@example.com");
    await cl.post("/creators", creatorBody);
    const ex = await cl.get("/account/export");
    expect(ex.status).toBe(200);
    expect(ex.data.creators.length).toBe(1);
    expect(JSON.stringify(ex.data)).not.toContain("passwordHash");
    const authKey = await deriveAuthKey("dave@example.com", "correct horse battery staple");
    expect((await cl.del("/account", { confirm: "nope", authKey })).status).toBe(400);
    // The password is required again: a session cookie alone can't delete the account.
    expect((await cl.del("/account", { confirm: "DELETE" })).status).toBe(400);
    const wrong = await cl.del("/account", { confirm: "DELETE", authKey: await deriveAuthKey("dave@example.com", "not the password at all") });
    expect(wrong.status).toBe(403);
    expect((await cl.get("/creators")).status).toBe(200);
    expect((await cl.del("/account", { confirm: "DELETE", authKey })).status).toBe(200);
    expect((await cl.get("/creators")).status).toBe(401);
    const relog = await new Client(app).login("dave@example.com", "correct horse battery staple");
    expect(relog.status).toBe(401);
  });
});

describe("forecast immutability", () => {
  it("rejects updates to saved forecast snapshots at the database level", async () => {
    const { app, sqlite } = await makeApp();
    const cl = await signedIn(app, "erin@example.com");
    const creatorId = (await cl.post("/creators", creatorBody)).data.creator.id;
    const saved = await cl.post("/forecasts/save", { creatorId, sponsorId: "factor" });
    expect(saved.status).toBe(201);
    expect(() => sqlite.run("UPDATE forecast_snapshots SET result = '{}' WHERE id = ?", [saved.data.id])).toThrow(/immutable/);
  });
});

describe("static asset headers", () => {
  it("ships the same CSP for static assets as the API", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const { CSP } = await import("../src/middleware/security");
    const headers = readFileSync(resolve(import.meta.dirname, "../../web/public/_headers"), "utf8");
    expect(headers).toContain(`Content-Security-Policy: ${CSP}`);
    expect(headers).toContain("X-Frame-Options: DENY");
  });
});
