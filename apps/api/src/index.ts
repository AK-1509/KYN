/// <reference types="@cloudflare/workers-types" />
import { drizzle } from "drizzle-orm/d1";
import { createApp } from "./app";
import type { AppMode } from "./context";
import { schema } from "./db";
import { applySecurityHeaders } from "./middleware/security";
import { purgeExpired } from "./services/maintenance";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  KYN_ENV?: string;
  DEV_AUTH?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  YOUTUBE_CLIENT_ID?: string;
  YOUTUBE_CLIENT_SECRET?: string;
  YOUTUBE_REDIRECT_URI?: string;
  YOUTUBE_API_KEY?: string;
}

let cached: { key: string; app: ReturnType<typeof createApp> } | null = null;

function appFor(env: Env) {
  const mode = (env.KYN_ENV ?? "production") as AppMode;
  const key = `${mode}|${env.DEV_AUTH ?? ""}|${env.YOUTUBE_CLIENT_ID ?? ""}|${env.YOUTUBE_API_KEY ?? ""}`;
  if (cached?.key === key) return cached.app;
  const youtube =
    env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET && env.YOUTUBE_REDIRECT_URI
      ? { clientId: env.YOUTUBE_CLIENT_ID, clientSecret: env.YOUTUBE_CLIENT_SECRET, redirectUri: env.YOUTUBE_REDIRECT_URI }
      : null;
  const app = createApp((c) => drizzle((c as { env: Env }).env.DB, { schema }), {
    mode: mode === "demo" ? "production" : mode,
    devAuth: env.DEV_AUTH === "1" && mode === "development",
    tokenEncryptionKey: env.TOKEN_ENCRYPTION_KEY,
    youtube,
    youtubeApiKey: env.YOUTUBE_API_KEY || null,
  });
  cached = { key, app };
  return app;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await appFor(env).fetch(request, env, ctx);
      } catch (e) {
        // Fail gracefully (e.g. D1 free-tier quota exhausted) instead of enabling billable services.
        console.error(e);
        return Response.json({ error: { code: "unavailable", message: "KYN is temporarily unavailable. The demo workspace still works offline." } }, { status: 503 });
      }
    }
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    applySecurityHeaders(out.headers);
    if (/\/assets\//.test(url.pathname)) out.headers.set("Cache-Control", "public, max-age=31536000, immutable");
    return out;
  },
  /** Daily Cron Trigger (wrangler.jsonc `triggers.crons`): purge expired sessions, OAuth states and rate-limit rows. */
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    await purgeExpired(drizzle(env.DB, { schema }));
  },
} satisfies ExportedHandler<Env>;
