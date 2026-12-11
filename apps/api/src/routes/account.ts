import { and, asc, eq, gte, lte } from "drizzle-orm";
import { Hono } from "hono";
import { DATA_SHARING_VERSION, acceptTermsSchema, dataSharingSchema, deleteAccountSchema, isoDate } from "@kyn/shared";
import type { Forecast } from "@kyn/intelligence";
import type { AppEnv } from "../context";
import { schema, inIds } from "../db";
import { ApiError, body } from "../middleware/errors";
import { destroySession } from "../middleware/auth";
import { durableRateLimit } from "../middleware/security";
import { verifyAuthKey } from "../services/crypto";
import { disconnectYouTube } from "../integrations/youtube";
import { getOwnedCreator } from "../services/workspace";

export const accountRoutes = new Hono<AppEnv>();

/** Full export of everything the user owns (spec §28). Tokens are never exported. */
accountRoutes.get("/account/export", async (c) => {
  const db = c.var.db;
  const uid = c.var.user!.id;
  const byUser = <T extends { userId: unknown }>(t: T) => eq((t as unknown as { userId: typeof schema.users.id }).userId, uid);
  const [user, creators, audience, content, classifications, hitlist, forecasts, opps, messages, tasks, notes, campaigns, observations, imports, connections, sponsors] = await Promise.all([
    db
      .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name, createdAt: schema.users.createdAt, termsVersion: schema.users.termsVersion, termsAcceptedAt: schema.users.termsAcceptedAt, dataSharing: schema.users.dataSharing, dataSharingVersion: schema.users.dataSharingVersion, dataSharingAt: schema.users.dataSharingAt })
      .from(schema.users)
      .where(eq(schema.users.id, uid))
      .get(),
    db.select().from(schema.creatorProfiles).where(byUser(schema.creatorProfiles)).all(),
    db.select().from(schema.audienceSnapshots).where(byUser(schema.audienceSnapshots)).all(),
    db.select().from(schema.contentRecords).where(byUser(schema.contentRecords)).all(),
    db.select().from(schema.contentClassifications).where(byUser(schema.contentClassifications)).all(),
    db.select().from(schema.creatorHitlists).where(byUser(schema.creatorHitlists)).all(),
    db.select().from(schema.forecastSnapshots).where(byUser(schema.forecastSnapshots)).all(),
    db.select().from(schema.outreachOpportunities).where(byUser(schema.outreachOpportunities)).all(),
    db.select().from(schema.outreachMessages).where(byUser(schema.outreachMessages)).all(),
    db.select().from(schema.outreachTasks).where(byUser(schema.outreachTasks)).all(),
    db.select().from(schema.outreachNotes).where(byUser(schema.outreachNotes)).all(),
    db.select().from(schema.campaigns).where(byUser(schema.campaigns)).all(),
    db.select().from(schema.campaignObservations).where(byUser(schema.campaignObservations)).all(),
    db.select().from(schema.importBatches).where(byUser(schema.importBatches)).all(),
    db.select({ provider: schema.socialConnections.provider, status: schema.socialConnections.status, scopes: schema.socialConnections.scopes, lastSyncedAt: schema.socialConnections.lastSyncedAt }).from(schema.socialConnections).where(eq(schema.socialConnections.userId, uid)).all(),
    db.select().from(schema.sponsors).where(eq(schema.sponsors.ownerUserId, uid)).all(),
  ]);
  const data = { exportedAt: new Date().toISOString(), format: "kyn-export-v1", user, creators, audience, content, classifications, hitlist, forecasts, outreach: { opportunities: opps, messages, tasks, notes }, campaigns, observations, imports, connections, submittedSponsors: sponsors };
  return new Response(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="kyn-export-${isoDate(new Date())}.json"` } });
});

/**
 * The creator's answer to "may KYN pool your data to improve estimates?". Opt-in, recorded with the
 * version of the question and when it was answered, and changeable at any time in Settings.
 */
accountRoutes.put("/account/data-sharing", async (c) => {
  if (c.var.user!.isDemo) throw new ApiError(400, "demo", "Not available in the demo workspace");
  const b = await body(c, dataSharingSchema);
  const at = new Date().toISOString();
  await c.var.db.update(schema.users).set({ dataSharing: b.share, dataSharingVersion: DATA_SHARING_VERSION, dataSharingAt: at }).where(eq(schema.users.id, c.var.user!.id));
  return c.json({ dataSharing: b.share, version: DATA_SHARING_VERSION, at });
});

/** Accept the current Terms (existing accounts, or after a material change). */
accountRoutes.put("/account/terms", async (c) => {
  if (c.var.user!.isDemo) throw new ApiError(400, "demo", "Not available in the demo workspace");
  const b = await body(c, acceptTermsSchema);
  const at = new Date().toISOString();
  await c.var.db.update(schema.users).set({ termsVersion: b.version, termsAcceptedAt: at }).where(eq(schema.users.id, c.var.user!.id));
  return c.json({ accepted: b.version, at });
});

/**
 * Permanent account deletion. All owned rows cascade from users via foreign keys. Re-checks the
 * password (as the derived key), so a stolen session cookie alone can't destroy the account.
 */
accountRoutes.delete("/account", async (c) => {
  if (c.var.config.mode === "demo") throw new ApiError(400, "demo", "Use “Reset demo” to clear the demo workspace.");
  await durableRateLimit(c, "delete-account", 10, 900);
  const b = await body(c, deleteAccountSchema);
  const uid = c.var.user!.id;
  const row = await c.var.db.select({ passwordHash: schema.users.passwordHash, passwordSalt: schema.users.passwordSalt, passwordIterations: schema.users.passwordIterations }).from(schema.users).where(eq(schema.users.id, uid)).get();
  // 403, not 401: the session is still valid, and the client treats 401 as signed out.
  if (!row || !(await verifyAuthKey(b.authKey, row))) throw new ApiError(403, "invalid_credentials", "That password is incorrect.");
  // Revoke Google access before the token rows cascade away.
  await disconnectYouTube(c, uid);
  await destroySession(c);
  await c.var.db.delete(schema.sessions).where(eq(schema.sessions.userId, uid));
  await c.var.db.delete(schema.users).where(eq(schema.users.id, uid));
  return c.json({ ok: true, deleted: true });
});

/** Overview dashboard: actionable items only; hypothetical and secured value kept separate. */
accountRoutes.get("/overview", async (c) => {
  const db = c.var.db;
  const uid = c.var.user!.id;
  const creator = await getOwnedCreator(db, uid, c.req.query("creatorId"));
  const today = isoDate(c.var.config.now?.() ?? new Date());
  const in7 = isoDate(new Date((c.var.config.now?.() ?? new Date()).getTime() + 7 * 86400000));
  const [hl, opps, tasks, camps] = await Promise.all([
    db.select().from(schema.creatorHitlists).where(eq(schema.creatorHitlists.creatorId, creator.id)).all(),
    db.select().from(schema.outreachOpportunities).where(eq(schema.outreachOpportunities.creatorId, creator.id)).all(),
    db
      .select({ t: schema.outreachTasks, s: schema.sponsors.brandName })
      .from(schema.outreachTasks)
      .innerJoin(schema.outreachOpportunities, eq(schema.outreachOpportunities.id, schema.outreachTasks.opportunityId))
      .innerJoin(schema.sponsors, eq(schema.sponsors.id, schema.outreachOpportunities.sponsorId))
      .where(and(eq(schema.outreachTasks.userId, uid), eq(schema.outreachTasks.status, "open"), lte(schema.outreachTasks.dueDate, in7), eq(schema.outreachOpportunities.creatorId, creator.id)))
      .orderBy(asc(schema.outreachTasks.dueDate))
      .all(),
    db.select().from(schema.campaigns).where(eq(schema.campaigns.creatorId, creator.id)).all(),
  ]);
  const snaps = hl.length ? await db.select().from(schema.forecastSnapshots).where(inIds(schema.forecastSnapshots.id, hl.map((h) => h.latestForecastId).filter((x): x is string => !!x))).all() : [];
  const sponsorIds = [...new Set([...hl.map((h) => h.sponsorId), ...opps.map((o) => o.sponsorId), ...camps.map((x) => x.sponsorId)])];
  const sponsors = sponsorIds.length ? await db.select({ id: schema.sponsors.id, brandName: schema.sponsors.brandName, isFictional: schema.sponsors.isFictional }).from(schema.sponsors).where(inIds(schema.sponsors.id, sponsorIds)).all() : [];
  const name = (id: string) => sponsors.find((s) => s.id === id)?.brandName ?? "";
  const fictional = (id: string) => !!sponsors.find((s) => s.id === id)?.isFictional;
  const top = snaps
    .map((s) => ({ sponsorId: s.sponsorId, brandName: name(s.sponsorId), isFictional: fictional(s.sponsorId), forecast: s.result as unknown as Forecast }))
    .filter((x) => x.forecast.status !== "needs_more_data" && x.forecast.family === "sales")
    .sort((a, b) => (b.forecast.expectedApproved ?? 0) - (a.forecast.expectedApproved ?? 0))
    .slice(0, 5);
  const active = opps.filter((o) => ["contacted", "follow_up_due", "in_discussion", "negotiating"].includes(o.stage));
  const secured = opps.filter((o) => ["secured", "campaign_active", "completed"].includes(o.stage));
  const recentObs = camps.length ? await db.select().from(schema.campaignObservations).where(and(inIds(schema.campaignObservations.campaignId, camps.map((x) => x.id)), gte(schema.campaignObservations.observedAt, "2000-01-01"))).all() : [];
  const actions: Array<{ kind: string; label: string; href: string }> = [];
  if (!snaps.length) actions.push({ kind: "discover", label: "Save sponsors from Discover to build your hitlist", href: "/app/discover" });
  if (snaps.some((s) => s.status === "needs_more_data")) actions.push({ kind: "data", label: "Some saved sponsors need more data. Add assumptions or campaign results.", href: "/app/hitlist" });
  if (creator.scenarioCtr == null && !camps.some((x) => x.status === "completed")) actions.push({ kind: "ctr", label: "Set a scenario click-through rate so KYN can rank sponsors", href: "/app/settings" });
  const overdue = tasks.filter((t) => t.t.dueDate < today);
  if (overdue.length) actions.push({ kind: "followup", label: `${overdue.length} follow-up${overdue.length > 1 ? "s are" : " is"} overdue`, href: "/app/outreach" });
  const unrecorded = camps.filter((x) => x.status === "active" && !recentObs.some((o) => o.campaignId === x.id));
  if (unrecorded.length) actions.push({ kind: "results", label: `Record results for ${unrecorded.length} active campaign${unrecorded.length > 1 ? "s" : ""}`, href: "/app/campaigns" });
  const readyToContact = opps.filter((o) => o.stage === "ready_to_contact" || o.stage === "shortlisted");
  if (readyToContact.length) actions.push({ kind: "outreach", label: `${readyToContact.length} shortlisted sponsor${readyToContact.length > 1 ? "s are" : " is"} ready for a first message`, href: "/app/outreach" });
  return c.json({
    creator,
    topSponsors: top,
    hitlist: { saved: hl.length, withForecast: snaps.filter((s) => s.status !== "needs_more_data").length, needsMoreData: snaps.filter((s) => s.status === "needs_more_data").length, scenario: snaps.filter((s) => s.status === "scenario").length },
    activeOutreach: active.map((o) => ({ id: o.id, brandName: name(o.sponsorId), isFictional: fictional(o.sponsorId), stage: o.stage, updatedAt: o.updatedAt })),
    followUps: tasks.map((t) => ({ ...t.t, brandName: t.s, overdue: t.t.dueDate < today })),
    secured: secured.map((o) => ({ id: o.id, brandName: name(o.sponsorId), isFictional: fictional(o.sponsorId), stage: o.stage, agreedGuaranteedFeeMinor: o.agreedGuaranteedFeeMinor })),
    recentCampaigns: camps.filter((x) => x.status !== "active" || recentObs.some((o) => o.campaignId === x.id)).slice(0, 5).map((x) => ({ id: x.id, name: x.name, brandName: name(x.sponsorId), isFictional: fictional(x.sponsorId), status: x.status })),
    nextActions: actions,
    pipelineCount: opps.filter((o) => o.stage !== "declined_closed").length,
    today,
  });
});
