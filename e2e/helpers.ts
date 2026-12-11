import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { deriveAuthKey } from "../packages/shared/src/authKey";

export const PASSWORD = "correct horse battery staple";

export const creatorBody = {
  creatorName: "E2E Creator",
  channelName: "E2E Fitness Lab",
  platform: "youtube",
  subscribers: 120000,
  medianViews: 42000,
  uploadsPerMonth: 4,
  primaryNiche: "fitness",
  secondaryNiches: ["nutrition"],
  geography: { US: 0.6, GB: 0.1, CA: 0.08, OTHER: 0.22 },
};

export function uniqueEmail(tag: string) {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/**
 * A browser-equivalent API client bound to a page's cookie jar. Mutations send the
 * same Origin and X-CSRF-Token headers the SPA sends.
 */
export class Api {
  csrf = "";
  constructor(
    private request: APIRequestContext,
    private baseURL: string,
  ) {}
  private headers(method: string) {
    const h: Record<string, string> = {};
    if (method !== "GET") {
      h.origin = new URL(this.baseURL).origin;
      if (this.csrf) h["x-csrf-token"] = this.csrf;
    }
    return h;
  }
  async call(method: string, path: string, data?: unknown) {
    const res = await this.request.fetch(`/api${path}`, { method, headers: this.headers(method), data });
    const type = res.headers()["content-type"] ?? "";
    const body = type.includes("json") ? await res.json() : await res.text();
    if (body && typeof body === "object" && typeof body.csrfToken === "string") this.csrf = body.csrfToken;
    return { status: res.status(), data: body, headers: res.headers() };
  }
  get(p: string) {
    return this.call("GET", p);
  }
  post(p: string, d: unknown = {}) {
    return this.call("POST", p, d);
  }
  patch(p: string, d: unknown) {
    return this.call("PATCH", p, d);
  }
  del(p: string, d?: unknown) {
    return this.call("DELETE", p, d);
  }
  /** Refresh the CSRF token from /me (as the SPA does after a reload). */
  async sync() {
    const me = await this.get("/me");
    if (me.data?.csrfToken) this.csrf = me.data.csrfToken;
    return me;
  }
}

export async function signUpApi(request: APIRequestContext, baseURL: string, tag: string) {
  const api = new Api(request, baseURL);
  const email = uniqueEmail(tag);
  const r = await api.post("/auth/signup", { email, name: `E2E ${tag}`, authKey: await deriveAuthKey(email, PASSWORD), acceptTerms: true });
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  return { api, email };
}

export async function signUpUi(page: Page, tag: string) {
  const email = uniqueEmail(tag);
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(`E2E ${tag}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel(/I agree to the Terms of Service/).check();
  await page.getByRole("button", { name: /create|sign up|get started/i }).click();
  await page.waitForURL(/\/onboarding/);
  return email;
}

/** Sign up through the API on the page's own cookie jar, then create a creator profile. */
export async function workspace(page: Page, baseURL: string, tag: string, extra: Record<string, unknown> = {}) {
  const { api, email } = await signUpApi(page.request, baseURL, tag);
  const cr = await api.post("/creators", { ...creatorBody, ...extra });
  expect(cr.status, JSON.stringify(cr.data)).toBe(201);
  const creatorId: string = cr.data.creator.id;
  // Answer the data-sharing opt-in up front so its dialog doesn't cover the page under test.
  const consent = await api.call("PUT", "/account/data-sharing", { share: false });
  expect(consent.status, JSON.stringify(consent.data)).toBe(200);
  return { api, email, creatorId };
}

/** Collect uncaught page errors and console errors for a test. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource: the server responded with a status of (401|404)/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return errors;
}
