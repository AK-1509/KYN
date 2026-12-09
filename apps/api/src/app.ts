import { Hono } from "hono";
import type { AppConfig, AppEnv } from "./context";
import type { DB } from "./db";
import { csrfMiddleware, requireUser, sessionMiddleware } from "./middleware/auth";
import { errorHandler } from "./middleware/errors";
import { memoryRateLimit, securityHeaders } from "./middleware/security";
import { accountRoutes } from "./routes/account";
import { authRoutes, registerDevAuth } from "./routes/auth";
import { campaignRoutes } from "./routes/campaigns";
import { creatorRoutes } from "./routes/creators";
import { forecastRoutes } from "./routes/forecasts";
import { outreachRoutes } from "./routes/outreach";
import { sponsorRoutes } from "./routes/sponsors";
import { youtubeRoutes } from "./integrations/youtube";

/**
 * Builds the KYN API. The same app runs in the Cloudflare Worker (D1) and, for the isolated demo
 * workspace and tests, in the browser/Node against sql.js.
 */
export function createApp(getDb: (c: unknown) => DB, config: AppConfig) {
  if ((config.mode === "production" || config.mode === "staging") && config.devAuth) {
    throw new Error("Refusing to start: development authentication must never be enabled in production or staging.");
  }
  const api = new Hono<AppEnv>();
  api.use("*", async (c, next) => {
    c.set("db", getDb(c));
    c.set("config", config);
    await next();
  });
  api.use("*", securityHeaders);
  api.use("*", sessionMiddleware);
  api.use("*", csrfMiddleware);
  api.onError(errorHandler);
  api.notFound((c) => c.json({ error: { code: "not_found", message: "Unknown API route" } }, 404));

  api.get("/health", (c) => c.json({ ok: true, mode: config.mode }));
  api.route("/", authRoutes);
  if (config.mode === "development" && config.devAuth) registerDevAuth(api);

  // Everything below requires a signed-in user (or the demo user).
  const protectedApi = new Hono<AppEnv>();
  protectedApi.use("*", requireUser);
  protectedApi.use("*", memoryRateLimit(600, 60_000));
  protectedApi.route("/", creatorRoutes);
  protectedApi.route("/", sponsorRoutes);
  protectedApi.route("/", forecastRoutes);
  protectedApi.route("/", outreachRoutes);
  protectedApi.route("/", campaignRoutes);
  protectedApi.route("/", accountRoutes);
  protectedApi.route("/", youtubeRoutes);
  api.route("/", protectedApi);

  const app = new Hono<AppEnv>();
  app.route("/api", api);
  return app;
}
