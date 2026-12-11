/**
 * Every app page renders without uncaught errors, in a real workspace and in the demo.
 * Also exercises the main interactive controls named in spec §32 (7, 11, 12, 13, 17, 18, 19, 21).
 */
import { expect, test, type Page } from "@playwright/test";
import { workspace, watchErrors } from "./helpers";
import { resetLocalRateLimits } from "./global-setup";

// Each file signs up several accounts; the local sign-up limit is 10 an hour per address.
test.beforeAll(() => resetLocalRateLimits());

const ROUTES = ["/app", "/app/discover", "/app/hitlist", "/app/audience", "/app/analyze", "/app/outreach", "/app/campaigns", "/app/settings"];

async function expectPage(page: Page, path: string, errors: string[]) {
  await page.goto(path);
  await expect(page.locator("main h1").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/something went wrong|unexpected application error/i)).toHaveCount(0);
  expect(errors, `${path}: ${errors.join("\n")}`).toEqual([]);
}

test("live workspace: every page renders", async ({ page, baseURL }) => {
  const { api, creatorId } = await workspace(page, baseURL!, "pages", { scenarioCtr: 0.02 });
  await api.post("/hitlist", { creatorId, sponsorId: "factor" });
  await api.post("/hitlist", { creatorId, sponsorId: "hellofresh" });
  const op = await api.post("/outreach/opportunities", { creatorId, sponsorId: "factor" });
  const errors = watchErrors(page);
  for (const r of ROUTES) await expectPage(page, r, errors);
  await expectPage(page, "/app/discover/factor", errors);
  await expectPage(page, "/app/analyze/factor", errors);
  await expectPage(page, `/app/outreach/${op.data.opportunity.id}`, errors);
});

test("demo workspace: every page renders with fictional labels", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/demo");
  await page.waitForURL(/\/app/, { timeout: 30_000 });
  for (const r of ROUTES) {
    // Client-side navigation keeps the in-browser demo database.
    await page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, r);
    await expect(page.locator("main h1").first()).toBeVisible({ timeout: 20_000 });
    expect(errors, `${r}: ${errors.join("\n")}`).toEqual([]);
  }
  await expect(page.getByText(/demo/i).first()).toBeVisible();
});

test("7/12. hitlist ranking switches to earnings and analysis updates when an assumption changes", async ({ page, baseURL }) => {
  const { api, creatorId } = await workspace(page, baseURL!, "rank", { scenarioCtr: 0.02 });
  for (const id of ["factor", "hellofresh", "ag1"]) await api.post("/hitlist", { creatorId, sponsorId: id });
  await page.goto("/app/hitlist");
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.goto("/app/hitlist?sort=expected_earnings");
  await expect(page.getByText(/expected net earnings/i).first()).toBeVisible();

  await page.goto("/app/analyze/factor");
  await expect(page.locator("main h1").first()).toBeVisible();
  const ctr = page.getByLabel("Click-through rate in percent");
  await expect(ctr).toBeVisible({ timeout: 20_000 });
  const est = page.waitForResponse((r) => r.url().includes("/api/forecasts/estimate") && r.request().method() === "POST" && Math.abs((r.request().postDataJSON()?.assumptions?.ctr ?? 0) - 0.04) < 1e-9);
  await ctr.fill("4");
  expect((await est).status()).toBe(200);
  await expect(page.getByText(/user assumption/i).first()).toBeVisible();
});

test("17/18/19. drafts can be edited and copied, compose links work, sending needs confirmation", async ({ page, baseURL, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { api, creatorId } = await workspace(page, baseURL!, "draft");
  const op = await api.post("/outreach/opportunities", { creatorId, sponsorId: "factor" });
  const id = op.data.opportunity.id;
  await page.goto(`/app/outreach/${id}`);
  await page.getByRole("button", { name: /generate/i }).first().click();
  const body = page.getByLabel("Message", { exact: true });
  await expect(body).not.toHaveValue("", { timeout: 10_000 });
  await body.fill(`${await body.inputValue()}\n\nP.S. Edited in the browser.`);
  await page.getByRole("button", { name: /copy message/i }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Edited in the browser.");
  await page.getByRole("button", { name: /save draft/i }).first().click();
  const mailto = page.getByRole("link", { name: /open in email app/i }).first();
  await expect(mailto).toHaveAttribute("href", /^mailto:/);
  const gmail = page.getByRole("link", { name: /gmail/i }).first();
  await expect(gmail).toHaveAttribute("href", /^https:\/\/mail\.google\.com\//);
  // Still a draft until the creator confirms.
  let detail = await api.get(`/outreach/${id}`);
  expect(detail.data.messages.every((m: { status: string }) => m.status === "draft")).toBe(true);
  await page.getByRole("button", { name: /I sent this/i }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm sent" }).click();
  await expect.poll(async () => (await api.get(`/outreach/${id}`)).data.messages.some((m: { status: string }) => m.status === "sent")).toBe(true);
  detail = await api.get(`/outreach/${id}`);
  expect(detail.data.opportunity.stage).toBe("contacted");
});

test("live discovery is computed in the browser: the Worker only serves /discovery/context", async ({ page, baseURL }) => {
  await workspace(page, baseURL!, "local-discovery", { scenarioCtr: 0.02 });
  const apiCalls: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/")) apiCalls.push(`${r.method()} ${u.pathname}`);
  });
  const errors = watchErrors(page);
  await expectPage(page, "/app/discover", errors);
  await expect(page.getByRole("heading", { name: "Recommended for your audience" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('main a[href^="/app/discover/"]').first()).toBeVisible();
  expect(apiCalls).toContain("GET /api/discovery/context");
  expect(apiCalls.filter((c) => /^GET \/api\/sponsors$|^POST \/api\/discovery\/(search|recommend)$/.test(c)), apiCalls.join("\n")).toEqual([]);
});
