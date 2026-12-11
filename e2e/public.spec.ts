import { expect, test } from "@playwright/test";
import { creatorBody, signUpUi, watchErrors } from "./helpers";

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
  const next = () => page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /I am new to sponsorship/ }).click();
  await next();
  await expect(page.getByRole("heading", { name: "How would you like to start?" })).toBeVisible();
  await page.getByRole("button", { name: /Enter my numbers/ }).click();
  await next();
  await page.getByLabel("Your name").fill(creatorBody.creatorName);
  await page.getByLabel("Channel name").fill(creatorBody.channelName);
  await page.getByLabel("Subscribers or followers").fill("120000");
  await page.getByLabel("Typical views per video").fill("42000");
  await page.getByLabel("Primary niche").selectOption("fitness");
  await next(); // Audience (geography optional)
  await next(); // Content
  await page.getByLabel("Video titles").fill("Full body dumbbell workout at home\nWhat I eat in a day for muscle gain\nBest budget home gym gear");
  await next(); // Review
  await page.getByRole("button", { name: "Create profile and find sponsors" }).click();
  await page.waitForURL(/\/app(\/|$)/, { timeout: 20_000 });
  await expect(page.getByText(creatorBody.channelName).first()).toBeVisible();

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
