/**
 * The established-creator path in a real browser, on a realistic channel, with quality budgets on
 * every page it visits: no console errors, no serious or critical accessibility violations (axe,
 * WCAG 2.1 AA), a page-load budget and a JavaScript budget for the first app load.
 *
 * Budgets are for the local Worker (`wrangler dev --local`); production adds network time but serves
 * the same bundle. When a budget fails, fix the page rather than raising the number.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { summarizeVideos } from "../packages/shared/src/channel";
import { establishedGeography, establishedVideos } from "../apps/api/tests/fixtures/established-channel";
import { PASSWORD, uniqueEmail, watchErrors } from "./helpers";
import { resetLocalRateLimits } from "./global-setup";

/** Time from navigation start until the page's main heading is in the DOM, measured in the page. */
const PAGE_READY_MS = 600;
/** JavaScript the browser decodes to show the first app page (Discover), across every chunk. */
const FIRST_LOAD_JS_BYTES = 1_200_000;

test.beforeAll(() => resetLocalRateLimits());

async function a11y(page: Page, label: string) {
  // Let entrance motion finish: mid-fade text would be measured against a blend.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 5_000 }).catch(() => undefined);
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`), `${label} accessibility`).toEqual([]);
}

/** Records, from inside the page, when the main heading first enters the DOM. */
function readyProbe() {
  const w = window as unknown as { __kynReady?: number };
  const check = () => {
    if (w.__kynReady == null && document.querySelector("main h1")) w.__kynReady = performance.now();
  };
  new MutationObserver(check).observe(document, { childList: true, subtree: true });
}

/** Visits a page and checks it against every budget. */
async function visit(page: Page, path: string, errors: string[], heading?: string | RegExp) {
  await page.goto(path, { waitUntil: "commit" });
  // Timed inside the page (see readyProbe): polling from the test runner adds its own latency.
  const handle = await page.waitForFunction(() => (window as unknown as { __kynReady?: number }).__kynReady ?? null, null, { timeout: 20_000 });
  const ms = Math.round((await handle.jsonValue()) as number);
  const h1 = heading ? page.getByRole("heading", { level: 1, name: heading }) : page.locator("main h1").first();
  await expect(h1).toBeVisible();
  if (process.env.PRINT_BUDGET) console.log(`budget: ${path} ready in ${ms} ms`);
  expect(ms, `${path} ready in ${ms} ms`).toBeLessThan(PAGE_READY_MS);
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await expect(page.getByText(/something went wrong|unexpected application error/i)).toHaveCount(0);
  await a11y(page, path);
  expect(errors, `${path}: ${errors.join("\n")}`).toEqual([]);
}

const daysAgo = (now: Date, iso: string) => (now.getTime() - new Date(iso).getTime()) / 86_400_000;

test("established creator: link → confirm → consent → discover → hitlist → analyze → outreach → results, within budgets", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(readyProbe);
  const errors = watchErrors(page);
  const now = new Date();
  const videos = establishedVideos(now, 40);
  const expectedMedian = summarizeVideos(videos, now).medianViews!;

  // Sign up, accepting the Terms.
  await visit(page, "/signup", errors, "Create your KYN account");
  await page.getByLabel("Your name").fill("Iron Oats");
  await page.getByLabel("Email").fill(uniqueEmail("established"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel(/I agree to the Terms of Service/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/onboarding/);
  await a11y(page, "/onboarding (start)");
  await page.getByRole("button", { name: /I am new to sponsorship/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await a11y(page, "/onboarding (link)");

  // Paste the channel link (YouTube itself is never contacted in E2E).
  await page.route("**/api/integrations/youtube/lookup", (route) =>
    route.fulfill({
      json: {
        preview: {
          source: "youtube_data_api",
          channel: { id: "UCironandoatsxxxxxxxxxxx", title: "Iron & Oats", handle: "@ironandoats", url: "https://www.youtube.com/@ironandoats", avatarUrl: null, subscribers: 184000, country: "US" },
          videos: videos.map((v) => ({ ...v, thumbnailUrl: null })),
          geography: null,
          notes: [],
        },
      },
    }),
  );
  await page.getByLabel("YouTube channel link").fill("https://www.youtube.com/@ironandoats");
  await page.getByRole("button", { name: /Find my channel/ }).click();
  await expect(page.getByRole("heading", { name: "Is this your channel?" })).toBeVisible();
  // An established channel: its own median, no new-creator suggestion.
  await expect(page.getByText(expectedMedian.toLocaleString("en-US"), { exact: true })).toBeVisible();
  await expect(page.getByText("New channel")).toHaveCount(0);
  await expect(page.getByLabel("Your channel is mostly about")).toHaveValue("fitness");
  await a11y(page, "/onboarding (confirm)");
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByLabel("United States", { exact: true }).fill(String(establishedGeography.US * 100));
  await page.getByRole("button", { name: "United Kingdom" }).click();
  await page.getByLabel("United Kingdom", { exact: true }).fill(String(establishedGeography.GB * 100));
  await a11y(page, "/onboarding (audience)");
  await page.getByRole("button", { name: "Create my profile" }).click();
  await page.waitForURL(/\/app\/discover/, { timeout: 20_000 });

  // The data-sharing question comes right after the profile exists.
  const consent = page.getByRole("dialog", { name: "Help improve KYN's estimates?" });
  await expect(consent).toBeVisible();
  await a11y(page, "consent dialog");
  await consent.getByRole("button", { name: "No, keep it private" }).click();
  await expect(consent).toBeHidden();

  // Discover: first app load within the JavaScript budget, forecasts from the channel's own videos.
  await visit(page, "/app/discover", errors, "Discover sponsors");
  await expect(page.locator('main a[href^="/app/discover/"]').first()).toBeVisible({ timeout: 20_000 });
  const jsBytes = await page.evaluate(() =>
    (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((r) => r.initiatorType === "script" || r.name.endsWith(".js")).reduce((t, r) => t + (r.decodedBodySize || 0), 0),
  );
  if (process.env.PRINT_BUDGET) console.log(`budget: first-load JavaScript ${jsBytes} bytes`);
  expect(jsBytes, `first-load JavaScript ${jsBytes} bytes`).toBeLessThan(FIRST_LOAD_JS_BYTES);
  await expect(page.getByText(/^Beta$/)).toHaveCount(0); // the established path carries no Beta label

  // What the browser shows is what the API computes from the same videos.
  const creators = await (await page.request.get("/api/creators")).json();
  const creator = creators.creators[0];
  expect(creator).toMatchObject({ stage: "established", channelName: "Iron & Oats", medianViews: expectedMedian, subscribers: 184000 });
  const csrf = (await (await page.request.get("/api/me")).json()).csrfToken as string;
  const headers = { origin: new URL(page.url()).origin, "x-csrf-token": csrf };
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post(`/api${path}`, { headers, data });
    expect(r.status(), `${path}: ${await r.text()}`).toBeLessThan(300);
    return r.json();
  };
  const est = (await post("/forecasts/estimate", { creatorId: creator.id, sponsorId: "factor" })).forecast;
  const mature = videos.filter((v) => daysAgo(now, v.publishedAt) >= 30 && daysAgo(now, v.publishedAt) <= 400).length;
  expect(est.stages.find((s: { key: string }) => s.key === "hits")).toMatchObject({ evidence: "creator_observed", source: { label: `Median of ${mature} comparable long-form videos` } });

  // Save a sponsor from its page, then the hitlist and analysis show it.
  await visit(page, "/app/discover/factor", errors);
  await post("/hitlist", { creatorId: creator.id, sponsorId: "factor" });
  await post("/hitlist", { creatorId: creator.id, sponsorId: "hellofresh" });
  await visit(page, "/app/hitlist", errors, "Hitlist");
  await expect(page.getByText("Factor").first()).toBeVisible();
  await visit(page, "/app/analyze/factor", errors);
  await expect(page.getByText(`Median of ${mature} comparable long-form videos`).first()).toBeVisible();

  // Outreach, empty first: a new creator's first visit (the empty pipeline once left the tab
  // pointing at a panel that didn't exist), then a draft built from the channel's own details.
  await visit(page, "/app/outreach", errors);
  await expect(page.getByText("No sponsor conversations yet")).toBeVisible();
  const op =await post("/outreach/opportunities", { creatorId: creator.id, sponsorId: "factor" });
  const opId = op.opportunity.id as string;
  await visit(page, `/app/outreach/${opId}`, errors);
  await visit(page, "/app/outreach", errors);

  // A secured deal with mature results personalises the next forecast.
  await page.request.patch(`/api/outreach/opportunities/${opId}`, { headers, data: { stage: "secured", agreedPayoutMinor: 2500, agreedGuaranteedFeeMinor: 0 } });
  const cp = await post("/campaigns", { opportunityId: opId, sponsorId: "factor" });
  await post(`/campaigns/${cp.id}/observations`, { hits: 46800, outboundClicks: 1310, sales: 74, approvedConversions: 70, maturity: "mature" });
  await visit(page, `/app/campaigns/${cp.id}`, errors);
  await visit(page, "/app/campaigns", errors, "Campaigns");
  const after = (await post("/forecasts/estimate", { creatorId: creator.id, sponsorId: "factor" })).forecast;
  expect(after.stages.find((s: { key: string }) => s.key === "clicks").evidence).toBe("creator_observed");

  // The rest of the app, for the budgets.
  for (const path of ["/app", "/app/audience", "/app/settings?tab=profile", "/app/settings?tab=data", "/terms", "/methodology"]) await visit(page, path, errors);
});

test("new creator (Beta): starts without history, and the Beta label follows the profile", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Day One");
  await page.getByLabel("Email").fill(uniqueEmail("newcreator"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel(/I agree to the Terms of Service/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/onboarding/);
  await page.getByRole("button", { name: /I am new to sponsorship/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();

  await page.getByRole("button", { name: /Just starting out\?/ }).click();
  await expect(page.getByRole("heading", { name: /Your new channel/ })).toBeVisible();
  await expect(page.getByText("Beta").first()).toBeVisible();
  await page.getByLabel("Channel name").fill("Day One Fitness");
  await page.getByLabel("Primary niche").selectOption("fitness");
  const next = page.getByRole("button", { name: /^Continue/ });
  await expect(next).toBeDisabled(); // expected views are required, and must be above zero
  await page.getByLabel("Views you expect per video").fill("0");
  await expect(next).toBeDisabled();
  await page.getByLabel("Views you expect per video").fill("1500");
  await a11y(page, "/onboarding (new channel)");
  await next.click();
  await next.click(); // Audience is optional
  await page.getByRole("button", { name: "Create my profile" }).click();
  await page.waitForURL(/\/app\/discover/, { timeout: 20_000 });
  await page.getByRole("dialog", { name: "Help improve KYN's estimates?" }).getByRole("button", { name: "Yes, share my analytics" }).click();
  await expect(page).toHaveURL(/\/app\/discover$/);

  await expect(page.getByText("New-creator estimates.")).toBeVisible();
  await expect(page.locator("header").getByText("Beta")).toBeVisible();
  await a11y(page, "/app/discover (new channel)");
  const creator = (await (await page.request.get("/api/creators")).json()).creators[0];
  expect(creator).toMatchObject({ stage: "new", medianViews: 1500 });
  expect(errors).toEqual([]);
});

test("a channel link with too little history suggests the new-creator path", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Few Videos");
  await page.getByLabel("Email").fill(uniqueEmail("fewvideos"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel(/I agree to the Terms of Service/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/onboarding/);
  await page.getByRole("button", { name: /I am new to sponsorship/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  const videos = establishedVideos(new Date(), 3);
  await page.route("**/api/integrations/youtube/lookup", (route) =>
    route.fulfill({ json: { preview: { source: "public_feed", channel: { id: "UCfewvideosxxxxxxxxxxxxx", title: "Few Videos", handle: "@fewvideos", url: "https://www.youtube.com/@fewvideos", avatarUrl: null, subscribers: null, country: null }, videos: videos.map((v) => ({ ...v, thumbnailUrl: null })), geography: null, notes: [] } } }),
  );
  await page.getByLabel("YouTube channel link").fill("https://www.youtube.com/@fewvideos");
  await page.getByRole("button", { name: /Find my channel/ }).click();
  await expect(page.getByText("New channel")).toBeVisible();
  await expect(page.getByLabel("Views you expect per video")).toBeVisible();
  // The creator can say otherwise.
  await page.getByRole("button", { name: "Use my existing numbers instead" }).click();
  await expect(page.getByText("New channel")).toHaveCount(0);
});
