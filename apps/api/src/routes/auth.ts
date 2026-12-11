import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { DATA_SHARING_VERSION, loginSchema, signupSchema, TERMS_VERSION } from "@kyn/shared";
import type { AppEnv } from "../context";
import { schema } from "../db";
import { createSession, destroySession } from "../middleware/auth";
import { ApiError, body } from "../middleware/errors";
import { durableRateLimit } from "../middleware/security";
import { hashAuthKey, newId, randomToken, verifyAuthKey } from "../services/crypto";

export const authRoutes = new Hono<AppEnv>();

authRoutes.get("/me", async (c) => {
  const u = c.var.user;
  if (!u) return c.json({ user: null, mode: c.var.config.mode, devAuth: !!c.var.config.devAuth && c.var.config.mode === "development" });
  const creators = await c.var.db
    .select({ id: schema.creatorProfiles.id, channelName: schema.creatorProfiles.channelName, creatorName: schema.creatorProfiles.creatorName })
    .from(schema.creatorProfiles)
    .where(eq(schema.creatorProfiles.userId, u.id))
    .all();
  const consent = u.isDemo ? null : await c.var.db.select({ termsVersion: schema.users.termsVersion, dataSharing: schema.users.dataSharing, dataSharingVersion: schema.users.dataSharingVersion }).from(schema.users).where(eq(schema.users.id, u.id)).get();
  return c.json({
    user: { id: u.id, email: u.email, name: u.name, isDemo: u.isDemo },
    csrfToken: u.csrfToken,
    creators,
    mode: c.var.config.mode,
    youtubeEnabled: !!c.var.config.youtube,
    terms: { accepted: consent?.termsVersion ?? null, current: TERMS_VERSION },
    // null until the creator answers the current version of the question.
    dataSharing: consent && consent.dataSharingVersion === DATA_SHARING_VERSION ? (consent.dataSharing ?? null) : null,
  });
});

authRoutes.post("/auth/signup", async (c) => {
  if (c.var.config.mode === "demo") throw new ApiError(400, "demo", "Sign-up is not available in the demo workspace");
  await durableRateLimit(c, "signup", 10, 3600);
  const b = await body(c, signupSchema);
  const email = b.email.trim().toLowerCase();
  const exists = await c.var.db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).get();
  if (exists) throw new ApiError(409, "email_taken", "An account with this email already exists. Try signing in.");
  const pw = await hashAuthKey(b.authKey);
  const id = newId("u_");
  await c.var.db.insert(schema.users).values({ id, email, name: b.name.trim(), passwordHash: pw.hash, passwordSalt: pw.salt, passwordIterations: pw.iterations, termsVersion: TERMS_VERSION, termsAcceptedAt: new Date().toISOString() });
  const csrfToken = await createSession(c, id);
  return c.json({ user: { id, email, name: b.name.trim() }, csrfToken }, 201);
});

authRoutes.post("/auth/login", async (c) => {
  if (c.var.config.mode === "demo") throw new ApiError(400, "demo", "Sign-in is not available in the demo workspace");
  await durableRateLimit(c, "login", 10, 900);
  const b = await body(c, loginSchema);
  const u = await c.var.db.select().from(schema.users).where(eq(schema.users.email, b.email.trim().toLowerCase())).get();
  // Always run a hash to keep timing similar whether or not the account exists.
  const ok = u ? await verifyAuthKey(b.authKey, u) : (await hashAuthKey(b.authKey), false);
  if (!u || !ok) throw new ApiError(401, "invalid_credentials", "Email or password is incorrect");
  const csrfToken = await createSession(c, u.id);
  return c.json({ user: { id: u.id, email: u.email, name: u.name }, csrfToken });
});

authRoutes.post("/auth/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

/** Development-only sign-in. Never registered unless mode === "development" and devAuth is set. */
export function registerDevAuth(app: Hono<AppEnv>) {
  app.post("/auth/dev-login", async (c) => {
    if (c.var.config.mode !== "development" || !c.var.config.devAuth) throw new ApiError(404, "not_found", "Not found");
    const email = "dev@kyn.local";
    let u = await c.var.db.select().from(schema.users).where(eq(schema.users.email, email)).get();
    if (!u) {
      const pw = await hashAuthKey(randomToken(32)); // random key: this account cannot sign in with a password
      const id = newId("u_");
      await c.var.db.insert(schema.users).values({ id, email, name: "Local developer", passwordHash: pw.hash, passwordSalt: pw.salt, passwordIterations: pw.iterations });
      u = (await c.var.db.select().from(schema.users).where(eq(schema.users.id, id)).get())!;
    }
    const csrfToken = await createSession(c, u.id);
    return c.json({ user: { id: u.id, email: u.email, name: u.name }, csrfToken });
  });
}
