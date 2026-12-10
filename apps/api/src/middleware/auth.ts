import { eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../context";
import { schema } from "../db";
import { randomToken, sha256Hex, timingSafeEqual } from "../services/crypto";
import { ApiError } from "./errors";

export const SESSION_COOKIE = "kyn_session";
const SESSION_DAYS = 30;

/** Resolves the session (or demo user) into c.var.user. Never throws. */
export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { config, db } = c.var;
  if (config.mode === "demo") {
    c.set("user", { id: config.demoUserId ?? "demo-user", email: "demo@kyn.local", name: "Demo", csrfToken: null, isDemo: true });
    c.set("sessionId", null);
    return next();
  }
  c.set("user", null);
  c.set("sessionId", null);
  const token = getCookie(c, SESSION_COOKIE);
  if (token && token.length >= 32 && token.length <= 128) {
    const sid = await sha256Hex(token);
    const row = await db
      .select({ s: schema.sessions, u: schema.users })
      .from(schema.sessions)
      .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
      .where(eq(schema.sessions.id, sid))
      .get();
    if (row && row.s.expiresAt > new Date().toISOString()) {
      c.set("user", { id: row.u.id, email: row.u.email, name: row.u.name, csrfToken: row.s.csrfToken, isDemo: false });
      c.set("sessionId", sid);
    }
  }
  return next();
};

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.var.user) throw new ApiError(401, "unauthenticated", "Please sign in to continue");
  return next();
};

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for cookie-authenticated requests: SameSite=Lax cookie, Origin check, and a
 * per-session synchronizer token sent in the X-CSRF-Token header.
 */
export const csrfMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (SAFE.has(c.req.method) || c.var.config.mode === "demo") return next();
  const origin = c.req.header("origin");
  if (origin) {
    const reqHost = new URL(c.req.url).host;
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      /* invalid */
    }
    if (originHost !== reqHost) throw new ApiError(403, "csrf", "Cross-site request blocked");
  }
  const user = c.var.user;
  if (user && user.csrfToken) {
    const sent = c.req.header("x-csrf-token");
    if (!sent || !timingSafeEqual(sent, user.csrfToken)) throw new ApiError(403, "csrf", "Missing or invalid CSRF token. Refresh the page and try again.");
  }
  return next();
};

export async function createSession(c: Parameters<MiddlewareHandler<AppEnv>>[0], userId: string): Promise<string> {
  const token = randomToken(32);
  const sid = await sha256Hex(token);
  const csrf = randomToken(24);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await c.var.db.insert(schema.sessions).values({ id: sid, userId, csrfToken: csrf, expiresAt: expires });
  const secure = c.var.config.mode !== "development" || new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86400 });
  return csrf;
}

export async function destroySession(c: Parameters<MiddlewareHandler<AppEnv>>[0]): Promise<void> {
  if (c.var.sessionId) await c.var.db.delete(schema.sessions).where(eq(schema.sessions.id, c.var.sessionId));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}
