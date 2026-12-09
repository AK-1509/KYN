import { eq, sql } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../context";
import { schema } from "../db";
import { ApiError } from "./errors";

/** Content security policy and hardening headers for API and static responses. */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://i.ytimg.com https://yt3.ggpht.com https://www.google.com",
  "font-src 'self'",
  "connect-src 'self' https://huggingface.co https://cdn-lfs.huggingface.co https://cas-bridge.xethub.hf.co https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "object-src 'none'",
].join("; ");

export function applySecurityHeaders(h: Headers): void {
  h.set("Content-Security-Policy", CSP);
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  h.set("Cross-Origin-Opener-Policy", "same-origin");
}

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  applySecurityHeaders(c.res.headers);
  if (c.req.path.startsWith("/api/")) c.res.headers.set("Cache-Control", "no-store");
};

/* ---------------- Rate limiting ---------------- */

const memory = new Map<string, { start: number; count: number }>();

/** Per-isolate limiter for general API traffic (cheap, best-effort). */
export function memoryRateLimit(limit: number, windowMs: number): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (c.var.config.mode === "demo") return next();
    const key = `${c.var.user?.id ?? c.req.header("cf-connecting-ip") ?? "anon"}`;
    const now = Date.now();
    const cur = memory.get(key);
    if (!cur || now - cur.start > windowMs) memory.set(key, { start: now, count: 1 });
    else if (++cur.count > limit) throw new ApiError(429, "rate_limited", "Too many requests. Please slow down.");
    if (memory.size > 5000) memory.clear();
    return next();
  };
}

/** Durable D1-backed fixed-window limiter for sensitive endpoints (auth, extraction). */
export async function durableRateLimit(c: Parameters<MiddlewareHandler<AppEnv>>[0], bucket: string, limit: number, windowSec: number): Promise<void> {
  if (c.var.config.mode === "demo") return;
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  const key = `${bucket}:${ip}`;
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSec);
  const db = c.var.db;
  await db
    .insert(schema.rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: schema.rateLimits.key,
      set: {
        count: sql`CASE WHEN ${schema.rateLimits.windowStart} = ${windowStart} THEN ${schema.rateLimits.count} + 1 ELSE 1 END`,
        windowStart,
      },
    });
  const row = await db.select().from(schema.rateLimits).where(eq(schema.rateLimits.key, key)).get();
  if (row && row.windowStart === windowStart && row.count > limit) throw new ApiError(429, "rate_limited", "Too many attempts. Please wait a few minutes and try again.");
}
