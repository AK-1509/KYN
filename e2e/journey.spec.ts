/**
 * End-to-end commercial journey against the real Worker and a local D1 database.
 * Covers spec §32 acceptance tests that are verified through the HTTP API in a browser
 * session (same cookies, Origin and CSRF headers as the SPA). UI-level checks for the
 * same features live in the page specs.
 */
import { expect, test } from "@playwright/test";
import { deriveAuthKey } from "../packages/shared/src/authKey";
import { Api, PASSWORD, creatorBody, signUpApi, workspace } from "./helpers";
import { resetLocalRateLimits } from "./global-setup";

// Each file signs up several accounts; the local sign-up limit is 10 an hour per address.
test.beforeAll(() => resetLocalRateLimits());

const videos = [
  { title: "Full upper body workout at home with dumbbells", description: "45 minute hypertrophy session, protein tips at the end", views: 51000 },
  { title: "What I eat in a day for muscle gain", description: "High protein meal prep, creatine and supplements I use", views: 64000 },
  { title: "Best budget home gym equipment 2026", description: "Adjustable dumbbells, bench and resistance bands reviewed", views: 38000 },
  { title: "Leg day for beginners", description: "Squats, lunges and mobility drills", views: 29000 },
  { title: "Meal prep for the week on a budget", description: "Chicken, rice and greens; macros explained", views: 47000 },
];

test.describe.configure({ mode: "serial" });

test("journey: onboarding → import → classify → discover → hitlist → outreach → campaign → recalibration", async ({ page, baseURL }) => {
  const { api, creatorId } = await workspace(page, baseURL!, "journey", { scenarioCtr: 0.02 });

  // 2. Import analytics (video CSV rows as parsed by the onboarding importer).
  const imp = await api.post("/audience/import", { kind: "videos", creatorId, filename: "videos.csv", rows: videos, rejected: [] });
  expect(imp.status, JSON.stringify(imp.data)).toBe(200);
  expect(imp.data.accepted).toBe(5);
  const aud = await api.post("/audience/import", { kind: "audience", creatorId, geography: { US: 0.55, GB: 0.15, OTHER: 0.3 }, ageDistribution: { "18-24": 0.3, "25-34": 0.45, "35-44": 0.25 } });
  expect(aud.status).toBe(200);

  // 3. Content classification returns explainable categories.
  const cls = await api.post("/content/classify", { items: videos });
  expect(cls.status).toBe(200);
  const content = await api.get(`/content/${creatorId}`);
  expect(content.status).toBe(200);
  const items = content.data.items ?? content.data.content ?? content.data;
  expect(Array.isArray(items) && items.length).toBeTruthy();
  const first = items[0];
  const cl = first.classification ?? first;
  expect(typeof (cl.explanation ?? cl.primaryNiche)).toBe("string");

  // 4. Catalog records are source-linked.
  const all = await api.get(`/sponsors?creatorId=${creatorId}`);
  expect(all.status).toBe(200);
  expect(all.data.sponsors.length).toBeGreaterThan(100);
  const factor = await api.get("/sponsors/factor");
  expect(factor.status).toBe(200);
  const fsponsor = factor.data.sponsor ?? factor.data;
  expect(String(fsponsor.website)).toMatch(/^https:\/\//);
  const programs = await api.get("/sponsors/factor/programs");
  expect(JSON.stringify(programs.data)).toMatch(/https:\/\//);
  expect(all.data.sponsors.some((s: { isFictional: boolean }) => s.isFictional)).toBe(false);

  // 5. Search and filters.
  const search = await api.get(`/sponsors?q=protein&creatorId=${creatorId}`);
  expect(search.status).toBe(200);
  expect(search.data.sponsors.length).toBeGreaterThan(0);
  expect(search.data.sponsors.length).toBeLessThan(all.data.sponsors.length);
  const verified = await api.get(`/sponsors?verifiedOnly=true`);
  expect(verified.data.sponsors.every((s: { programStatus: string }) => s.programStatus === "verified_open")).toBe(true);
  const notFiltered = await api.get(`/sponsors?verifiedOnly=false`);
  expect(notFiltered.data.sponsors.length).toBeGreaterThanOrEqual(verified.data.sponsors.length);

  // 6/7. Hitlist ranks within conversion families; ranking switches to earnings.
  for (const id of ["factor", "hellofresh", "ag1", "1st-phorm"]) {
    const r = await api.post("/hitlist", { creatorId, sponsorId: id });
    expect([200, 201], `${id}: ${JSON.stringify(r.data)}`).toContain(r.status);
  }
  const bySales = await api.get(`/hitlist?creatorId=${creatorId}&sort=expected_sales`);
  expect(bySales.status).toBe(200);
  expect(bySales.data.sort).toBe("expected_sales");
  const byEarnings = await api.get(`/hitlist?creatorId=${creatorId}&sort=expected_earnings`);
  expect(byEarnings.data.sort).toBe("expected_earnings");
  for (const fam of ["sales", "subscriptions", "leads", "installs"] as const) {
    for (const item of bySales.data.groups[fam]) expect(item.forecast.family).toBe(fam);
  }

  // 8. Unsupported forecasts are labelled, not ranked.
  for (const item of bySales.data.needsMoreData) expect(item.forecast.status).toBe("needs_more_data");
  const unsupported = all.data.sponsors.find((s: { forecast: { status: string } }) => s.forecast?.status === "needs_more_data");
  if (unsupported) expect(unsupported.forecast.missing.length).toBeGreaterThan(0);

  // 10/11. Evidence and editable assumptions.
  const est = await api.post("/forecasts/estimate", { creatorId, sponsorId: "factor" });
  expect(est.status).toBe(200);
  for (const s of est.data.forecast.stages) expect(typeof s.evidence).toBe("string");
  const edited = await api.post("/forecasts/estimate", { creatorId, sponsorId: "factor", assumptions: { ctr: 0.04 } });
  expect(edited.status).toBe(200);
  if (est.data.forecast.expectedClicks != null) expect(edited.data.forecast.expectedClicks).toBeGreaterThan(est.data.forecast.expectedClicks);

  // 13. Compare multiple sponsors.
  const cmp = await api.post("/forecasts/compare", { creatorId, sponsorIds: ["factor", "hellofresh", "ag1"] });
  expect(cmp.status, JSON.stringify(cmp.data)).toBe(200);

  // 14. Snapshots are immutable: re-saving creates a new version, old one is unchanged.
  const s1 = await api.post("/forecasts/save", { creatorId, sponsorId: "factor" });
  expect(s1.status).toBe(201);
  const snap1 = (await api.get(`/forecasts/${s1.data.id}`)).data;
  await api.patch(`/creators/${creatorId}`, { scenarioCtr: 0.03 });
  const s2 = await api.post("/forecasts/save", { creatorId, sponsorId: "factor" });
  expect(s2.data.id).not.toBe(s1.data.id);
  expect((await api.get(`/forecasts/${s1.data.id}`)).data).toEqual(snap1);

  // 15–21. Outreach pipeline, drafts, compose links, explicit sent confirmation, tasks, stages.
  const op = await api.post("/outreach/opportunities", { creatorId, sponsorId: "factor" });
  expect(op.status).toBe(201);
  const opId = op.data.opportunity.id;
  const draft = await api.post(`/outreach/${opId}/generate-draft`, { kind: "initial_inquiry" });
  expect(draft.status).toBe(200);
  expect(draft.data.draft.body).toContain(creatorBody.channelName);
  expect(draft.data.mailto).toMatch(/^mailto:/);
  const direct = await api.post(`/outreach/${opId}/messages`, { direction: "outbound", subject: "x", body: "y", status: "sent" });
  expect(direct.status).toBe(400);
  const saved = await api.post(`/outreach/${opId}/messages`, { direction: "outbound", kind: "initial_inquiry", subject: draft.data.draft.subject, body: `${draft.data.draft.body}\n\nEdited by the creator.` });
  expect(saved.status).toBe(201);
  let detail = await api.get(`/outreach/${opId}`);
  expect(detail.data.messages.every((m: { status: string }) => m.status !== "sent")).toBe(true);
  expect((await api.post(`/outreach/${opId}/confirm-sent`, { messageId: saved.data.id })).status).toBe(200);
  detail = await api.get(`/outreach/${opId}`);
  expect(detail.data.messages.some((m: { status: string }) => m.status === "sent")).toBe(true);
  const tasks = await api.get("/outreach/tasks");
  const task = tasks.data.tasks.find((t: { opportunityId: string }) => t.opportunityId === opId);
  expect(task).toBeTruthy();
  expect((await api.patch(`/outreach/tasks/${task.id}`, { status: "done" })).status).toBe(200);
  expect((await api.patch(`/outreach/opportunities/${opId}`, { stage: "negotiating" })).status).toBe(200);
  await page.reload();
  expect((await api.get(`/outreach/${opId}`)).data.opportunity.stage).toBe("negotiating");

  // 22. Secured opportunity becomes a campaign.
  expect((await api.patch(`/outreach/opportunities/${opId}`, { stage: "secured", agreedPayoutMinor: 2500, agreedGuaranteedFeeMinor: 0 })).status).toBe(200);
  const cp = await api.post("/campaigns", { opportunityId: opId, sponsorId: "factor" });
  expect(cp.status).toBe(201);
  const cpId = cp.data.id;

  // 23–25. Results imported, forecasts personalised, hitlist refreshed.
  const before = await api.post("/forecasts/estimate", { creatorId, sponsorId: "factor" });
  const obs = await api.post(`/campaigns/${cpId}/observations`, { hits: 54200, outboundClicks: 1420, sales: 81, approvedConversions: 81, maturity: "mature" });
  expect(obs.status, JSON.stringify(obs.data)).toBe(201);
  const view = await api.get(`/campaigns/${cpId}`);
  expect(view.data.metrics.netMinor).toBe(81 * 2500);
  const after = await api.post("/forecasts/estimate", { creatorId, sponsorId: "factor" });
  expect(JSON.stringify(after.data.forecast.stages)).not.toEqual(JSON.stringify(before.data.forecast.stages));
  const hl = await api.get(`/hitlist?creatorId=${creatorId}`);
  const factorItem = [...hl.data.groups.sales, ...hl.data.groups.subscriptions].find((i: { sponsorId: string }) => i.sponsorId === "factor");
  expect(factorItem).toBeTruthy();
  expect(factorItem.forecastId).not.toBe(bySales.data.groups.sales.concat(bySales.data.groups.subscriptions).find((i: { sponsorId: string }) => i.sponsorId === "factor")?.forecastId);
});

test("26. private records are not readable by another account; CSRF is enforced", async ({ page, browser, baseURL }) => {
  const { api, creatorId } = await workspace(page, baseURL!, "owner");
  const op = await api.post("/outreach/opportunities", { creatorId, sponsorId: "factor" });
  const priv = await api.post("/sponsors/submit", { brandName: "Owner Private Brand", website: "https://owner-private.example", productVertical: "supplements" });
  const ctx = await browser.newContext({ baseURL });
  const { api: other } = await signUpApi(ctx.request, baseURL!, "intruder");
  expect((await other.get(`/audience/${creatorId}`)).status).toBe(404);
  expect((await other.get(`/hitlist?creatorId=${creatorId}`)).status).toBe(404);
  expect((await other.get(`/outreach/${op.data.opportunity.id}`)).status).toBe(404);
  expect((await other.get(`/sponsors/${priv.data.sponsorId}`)).status).toBe(404);
  expect((await other.patch(`/creators/${creatorId}`, { medianViews: 1 })).status).toBe(404);
  expect((await other.get("/creators")).data.creators).toEqual([]);
  await ctx.close();
  // CSRF: writes without the session's token, or from another origin, are rejected.
  const noToken = await page.request.post("/api/creators", { headers: { origin: new URL(baseURL!).origin }, data: creatorBody });
  expect(noToken.status()).toBe(403);
  const foreign = await page.request.post("/api/creators", { headers: { origin: "https://evil.example", "x-csrf-token": api.csrf }, data: creatorBody });
  expect(foreign.status()).toBe(403);
});

test("27. demo records never reach real workspaces", async ({ page, baseURL }) => {
  const { api, creatorId } = await workspace(page, baseURL!, "demoiso");
  const list = await api.get(`/sponsors?creatorId=${creatorId}`);
  expect(list.data.sponsors.some((s: { isFictional: boolean }) => s.isFictional)).toBe(false);
  expect((await api.get("/sponsors/demo-everyday-dose")).status).toBe(404);
  // The demo runs in the browser; using it must not write anything to the server.
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/") && r.method() !== "GET") writes.push(`${r.method()} ${r.url()}`);
  });
  await page.goto("/demo");
  await page.waitForURL(/\/app/, { timeout: 30_000 });
  await expect(page.getByText(/fictional/i).first()).toBeVisible();
  expect(writes).toEqual([]);
});

test("28/29. account export and deletion", async ({ page, baseURL }) => {
  const { api, email } = await workspace(page, baseURL!, "gdpr");
  const ex = await api.get("/account/export");
  expect(ex.status).toBe(200);
  expect(ex.data.creators.length).toBe(1);
  expect(JSON.stringify(ex.data)).not.toMatch(/passwordHash|password_hash|csrf/i);
  const authKey = await deriveAuthKey(email, PASSWORD);
  expect((await api.del("/account", { confirm: "nope", authKey })).status).toBe(400);
  expect((await api.del("/account", { confirm: "DELETE" })).status).toBe(400);
  expect((await api.del("/account", { confirm: "DELETE", authKey: await deriveAuthKey(email, `${PASSWORD}-wrong`) })).status).toBe(403);
  expect((await api.get("/creators")).status).toBe(200);
  // The successful delete goes through the Settings dialog, which asks for the password again.
  // (Same user: the suite stays within the 10 sign-ups per hour the auth limiter allows.)
  await page.goto("/app/settings?tab=data");
  await page.getByRole("button", { name: "Delete account" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Delete permanently" });
  await dialog.getByLabel(/to confirm/).fill("DELETE");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Your password").fill(`${PASSWORD}-wrong`);
  await confirm.click();
  await expect(page.getByText("That password is incorrect.")).toBeVisible();
  await dialog.getByLabel("Your password").fill(PASSWORD);
  await confirm.click();
  await page.waitForURL((u) => u.pathname === "/");
  expect((await api.get("/creators")).status).toBe(401);
  const fresh = new Api(page.request, baseURL!);
  expect((await fresh.post("/auth/login", { email, authKey: await deriveAuthKey(email, PASSWORD) })).status).toBe(401);
});
