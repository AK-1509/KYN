/**
 * Visual QA (spec §32): genuine screenshots of the running application at five widths, plus an
 * automatic check for horizontal overflow. Run with `VISUAL=1 pnpm test:e2e e2e/visual.spec.ts`.
 * Screenshots go to visual-qa/ (git-ignored); selected ones are copied to docs/screenshots.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const WIDTHS = [390, 768, 1280, 1440, 1920];
const DEMO_PAGES = [
  ["overview", "/app"],
  ["discover", "/app/discover"],
  ["hitlist", "/app/hitlist"],
  ["audience", "/app/audience"],
  ["analyze", "/app/analyze/demo-everyday-dose"],
  ["outreach", "/app/outreach"],
  ["campaigns", "/app/campaigns"],
  ["settings", "/app/settings"],
] as const;

test.skip(!process.env.VISUAL, "visual QA runs only with VISUAL=1");
test.setTimeout(240_000);

const OUT = "visual-qa";
mkdirSync(OUT, { recursive: true });

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  // Scroll through the page so in-view reveals run, as they would for a reader.
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.6));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(700); // let entrance motion finish
}

async function overflow(page: Page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    if (doc.scrollWidth <= window.innerWidth + 1) return null;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(el).position !== "fixed")
      .filter((el) => !el.closest("[data-allow-overflow], .overflow-x-auto, .overflow-auto, .overflow-x-scroll"))
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)}`);
    return { scrollWidth: doc.scrollWidth, offenders };
  });
}

for (const width of WIDTHS) {
  test(`public pages at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    const problems: string[] = [];
    for (const [name, path] of [["landing", "/"], ["methodology", "/methodology"], ["login", "/login"], ["signup", "/signup"]] as const) {
      await page.goto(path);
      await settle(page);
      await page.screenshot({ path: `${OUT}/${name}-${width}.png`, fullPage: true });
      const o = await overflow(page);
      if (o) problems.push(`${name}: ${JSON.stringify(o)}`);
    }
    expect(problems).toEqual([]);
  });

  test(`demo workspace at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await page.goto("/demo");
    await page.waitForURL(/\/app/, { timeout: 30_000 });
    const problems: string[] = [];
    for (const [name, path] of DEMO_PAGES) {
      await page.evaluate((to) => {
        window.history.pushState({}, "", to);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }, path);
      await expect(page.locator("main h1").first()).toBeVisible({ timeout: 20_000 });
      await settle(page);
      await page.screenshot({ path: `${OUT}/demo-${name}-${width}.png`, fullPage: true });
      const o = await overflow(page);
      if (o) problems.push(`${name}: ${JSON.stringify(o)}`);
    }
    expect(problems).toEqual([]);
  });
}
