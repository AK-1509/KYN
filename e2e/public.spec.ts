import { expect, test } from "@playwright/test";
import { resetLocalRateLimits } from "./global-setup";
import { creatorBody, PASSWORD, signUpUi, uniqueEmail, watchErrors } from "./helpers";

test.beforeAll(() => resetLocalRateLimits());

test("landing page shows the product promise and both calls to action", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Find sponsors your audience will actually buy from.");
  await expect(page.getByText(/KYN analyzes your content, audience and industry conversion benchmarks/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Discover my sponsors/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Explore the demo/ }).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/TokExchange/i);
  expect(errors).toEqual([]);
});

test("static assets carry the security headers and deep links serve the app", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  const deep = await request.get("/app/hitlist");
  expect(deep.status()).toBe(200);
  expect(await deep.text()).toContain('<div id="root">');
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["cache-control"]).toContain("no-store");
});

test("methodology and unknown routes render", async ({ page }) => {
  await page.goto("/methodology");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/definitely-not-a-page");
  await expect(page.getByText(/not found|doesn.t exist|can.t find/i).first()).toBeVisible();
});

test("signed-out visitors to /app are sent to sign in", async ({ page }) => {
  await page.goto("/app/hitlist");
  await page.waitForURL(/\/login|\/demo/);
});

test("1. a creator signs up and onboards manually without OAuth, then adds a channel from their own files", async ({ page }) => {
  const errors = watchErrors(page);
  test.setTimeout(90_000);
  await signUpUi(page, "onboard");
  await expect(page.getByRole("heading", { name: "Where are you starting from?" })).toBeVisible();
  await page.getByRole("button", { name: /I am new to sponsorship/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Link your channel" })).toBeVisible();
  await page.getByRole("button", { name: /Enter your numbers instead/ }).click();
  const next = () => page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("E2E onboard"); // from the account
  await page.getByLabel("Your name").fill(creatorBody.creatorName);
  await page.getByLabel("Channel name").fill(creatorBody.channelName);
  await page.getByLabel("Subscribers or followers").fill("120000");
  await page.getByLabel("Typical views per video").fill("42000");
  await page.getByLabel("Primary niche").selectOption("fitness");
  await next(); // Audience (geography optional)
  // Every country can be added, not a fixed six.
  const add = page.getByLabel("Add a country");
  await expect(add.locator("option")).toHaveCount(251);
  await add.selectOption({ label: "Japan" });
  await page.getByLabel("Japan", { exact: true }).fill("30");
  await page.getByRole("button", { name: "United States" }).click();
  await page.getByLabel("United States", { exact: true }).fill("50");
  await expect(page.getByText("80% entered")).toBeVisible();
  await next(); // Videos
  await page.getByLabel("Video titles").fill("Full body dumbbell workout at home\nWhat I eat in a day for muscle gain\nBest budget home gym gear");
  await page.getByRole("button", { name: "Create my profile" }).click();
  await page.waitForURL(/\/app(\/|$)/, { timeout: 20_000 });
  // Right after the profile exists, the data-sharing opt-in is asked, with both answers equally easy.
  const consent = page.getByRole("dialog", { name: "Help improve KYN's estimates?" });
  await expect(consent).toBeVisible();
  await expect(consent.getByText("Never shared")).toBeVisible();
  await consent.getByRole("button", { name: "Yes, share my analytics" }).click();
  await expect(consent).toBeHidden();
  expect((await (await page.request.get("/api/me")).json()).dataSharing).toBe(true);
  await expect(page.getByText(creatorBody.channelName).first()).toBeVisible();
  // It can be changed later in Settings.
  await page.goto("/app/settings?tab=data");
  const toggle = page.getByRole("switch", { name: "Share my analytics" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText("Off. Nothing you add is pooled.")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();

  // The same account adds a second channel the other way: from its own files, without a form.
  // (One account for both keeps the suite within the 10-sign-ups-per-hour limit.)
  await page.goto("/onboarding?new=1");
  await page.getByRole("button", { name: /I have an existing account/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Bring your data" })).toBeVisible();
  // Synthetic files: a Studio content export and a deal tracker.
  await page.getByLabel("Choose files to import").setInputFiles([
    { name: "Table data.csv", mimeType: "text/csv", buffer: Buffer.from("Content,Video title,Video publish time,Views\nTotal,,,99999\nv1,Leg day for beginners,\"Mar 1, 2024\",41000\nv2,Push day,\"Apr 1, 2024\",39000\nv3,Pull day,\"May 1, 2024\",30000\n") },
    { name: "Deals.csv", mimeType: "text/csv", buffer: Buffer.from("Brand,Date,Video,Fee,Link clicks,Sales\nNordVPN,2024-03-01,Leg day for beginners,\"$2,500\",410,31\n") },
  ]);
  await page.getByLabel("Or paste anything").fill("Sponsor: Tiny Kettle Co. The April 1, 2024 spot got 39,000 views, 200 link clicks and 12 sales.");
  await expect(page.getByText(/Found:.*3 videos.*2 sponsorships/)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Include NordVPN/ })).toBeChecked();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Check the essentials" })).toBeVisible();
  await expect(page.getByLabel("Typical views per video")).toHaveValue("39000");
  await page.getByLabel("Your name").fill("Existing Creator");
  await page.getByLabel("Channel name").fill("Existing Channel");
  await page.getByRole("button", { name: "Create profile and import 2 sponsorships" }).click();
  await page.waitForURL(/\/app\/campaigns/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Your sponsorship numbers" })).toBeVisible();
  await expect(page.getByRole("link", { name: /NordVPN · Leg day for beginners/ })).toBeVisible();
  expect(errors).toEqual([]);
});

/** What the API returns for a channel link (YouTube itself is never contacted in E2E). */
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const preview = {
  source: "youtube_data_api",
  channel: { id: "UCabcdefghijklmnopqrstuv", title: "Link Fitness Lab", handle: "@linkfitnesslab", url: "https://www.youtube.com/@linkfitnesslab", avatarUrl: null, subscribers: 85000, country: "CA" },
  videos: [
    ["Full body dumbbell workout at home", 41000, 35],
    ["What I eat in a day for muscle gain", 38000, 42],
    ["Best budget home gym gear", 52000, 50],
    ["Protein meal prep for the week", 30000, 63],
    ["Beginner push pull legs split", 45000, 77],
    ["Leg day mistakes to avoid", 36000, 90],
    ["Morning mobility routine", 12000, 5],
  ].map(([title, views, age], i) => ({ externalId: `vid${i}`, title, description: "", views, likes: null, comments: null, publishedAt: daysAgo(age as number), durationSeconds: 600, thumbnailUrl: null })),
  geography: null,
  notes: [],
};

test("1b. a creator coming from the landing page signs up, pastes a channel link and lands in the app", async ({ page }) => {
  const errors = watchErrors(page);
  // Start on the landing page: it caches a signed-out /me, which used to send new accounts back to sign-up.
  await page.goto("/");
  await page.getByRole("link", { name: /Discover my sponsors/ }).first().click();
  await page.waitForURL(/\/signup/);
  await page.getByLabel("Your name").fill("E2E Link");
  await page.getByLabel("Email").fill(uniqueEmail("link"));
  await page.getByLabel("Password").fill(PASSWORD);
  // The Terms must be accepted first; they open from the form.
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Please accept the Terms of Service to create an account.")).toBeVisible();
  await expect(page).toHaveURL(/\/signup/);
  await expect(page.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/terms");
  await page.getByLabel(/I agree to the Terms of Service/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/onboarding/);
  await expect(page.getByRole("heading", { name: "Where are you starting from?" })).toBeVisible();
  // Signed in, sign-up and sign-in skip ahead instead of asking again.
  await page.goto("/signup");
  await page.waitForURL(/\/onboarding/);
  await page.goto("/login");
  await page.waitForURL(/\/onboarding/);
  await page.getByRole("button", { name: /I am new to sponsorship/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByRole("heading", { name: "Link your channel" })).toBeVisible();

  let sent: unknown = null;
  await page.route("**/api/integrations/youtube/lookup", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { preview } });
  });
  const link = page.getByLabel("YouTube channel link");
  await link.fill("example.com/@nope");
  await expect(page.getByText("That doesn't look like a YouTube channel link.")).toBeVisible();
  await link.fill("https://www.youtube.com/@linkfitnesslab");
  await page.getByRole("button", { name: /Find my channel/ }).click();
  await expect(page.getByRole("heading", { name: "Is this your channel?" })).toBeVisible();
  expect(sent).toEqual({ url: "https://www.youtube.com/@linkfitnesslab" });
  await expect(page.getByText("Link Fitness Lab")).toBeVisible();
  await expect(page.getByText("85,000")).toBeVisible();
  // Median of the six videos at least 30 days old; the 5-day-old one is left out.
  await expect(page.getByText("39,500")).toBeVisible();
  await expect(page.getByLabel("Your channel is mostly about")).toHaveValue("fitness");
  await page.getByRole("button", { name: /^Continue/ }).click();
  // The channel's country is offered as a first row, with no share filled in for the creator.
  await expect(page.getByLabel("Canada", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Create my profile" }).click();
  await page.waitForURL(/\/app(\/|$)/, { timeout: 20_000 });
  await page.getByRole("dialog", { name: "Help improve KYN's estimates?" }).getByRole("button", { name: "No, keep it private" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect((await (await page.request.get("/api/me")).json()).dataSharing).toBe(false);
  await expect(page.getByText("Link Fitness Lab").first()).toBeVisible();

  const creators = await (await page.request.get("/api/creators")).json();
  const cr = creators.creators[0];
  expect(cr).toMatchObject({ channelName: "Link Fitness Lab", creatorName: "E2E Link", medianViews: 39500, subscribers: 85000, channelUrl: "https://www.youtube.com/@linkfitnesslab", primaryNiche: "fitness" });
  const content = await (await page.request.get(`/api/content/${cr.id}`)).json();
  expect(JSON.stringify(content)).toContain("youtube_link");
  expect(errors).toEqual([]);
});
