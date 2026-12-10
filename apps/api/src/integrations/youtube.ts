/**
 * YouTube OAuth (P1). Uses the minimum read-only scopes, PKCE, encrypted token storage and is
 * entirely optional: if YOUTUBE_CLIENT_ID/SECRET are not configured the endpoints report that the
 * integration is unavailable and manual/CSV onboarding continues to work.
 *
 * Policy note: per YouTube API Services Developer Policies, KYN stores only aggregate channel and
 * video statistics needed for the creator's own forecasts, refreshes or deletes them on
 * disconnect, and does not pool them across creators or use them to train shared models.
 */
import { and, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../context";
import { schema, runBatch, type BatchItem } from "../db";
import { ApiError, body } from "../middleware/errors";
import { b64url, decryptSecret, encryptSecret, newId, randomToken } from "../services/crypto";
import { getOwnedCreator } from "../services/workspace";
import { durableRateLimit } from "../middleware/security";
import { channelLookupSchema } from "@kyn/shared";
import { lookupChannel, lookupOwnChannel } from "./youtube-lookup";
import { z } from "zod";

export const SCOPES = ["https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"];

export const youtubeRoutes = new Hono<AppEnv>();

function cfg(c: { var: AppEnv["Variables"] }) {
  const y = c.var.config.youtube;
  if (!y || !c.var.config.tokenEncryptionKey) throw new ApiError(503, "integration_unavailable", "YouTube connection isn't configured on this deployment. Use CSV import or manual entry instead.");
  return { ...y, key: c.var.config.tokenEncryptionKey };
}

youtubeRoutes.get("/integrations/youtube/connect", async (c) => {
  const y = cfg(c);
  const state = randomToken(24);
  const verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  await c.var.db.insert(schema.oauthStates).values({ state, userId: c.var.user!.id, codeVerifier: verifier, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: y.clientId,
    redirect_uri: y.redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return c.json({ url: url.toString() });
});

youtubeRoutes.get("/integrations/youtube/callback", async (c) => {
  const y = cfg(c);
  const state = c.req.query("state") ?? "";
  const code = c.req.query("code");
  const row = await c.var.db.select().from(schema.oauthStates).where(eq(schema.oauthStates.state, state)).get();
  if (!row || row.userId !== c.var.user!.id || row.expiresAt < new Date().toISOString()) throw new ApiError(400, "invalid_state", "The connection request expired. Please try again.");
  await c.var.db.delete(schema.oauthStates).where(eq(schema.oauthStates.state, state));
  // Connecting during onboarding (no profile yet) returns there, so the channel fills in the profile.
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id).catch(() => null);
  const back = creator ? "/app/settings" : "/onboarding";
  if (!code) return c.redirect(`${back}?youtube=denied`);
  const f = c.var.config.fetchImpl ?? fetch;
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: y.clientId, client_secret: y.clientSecret, redirect_uri: y.redirectUri, grant_type: "authorization_code", code_verifier: row.codeVerifier }),
  });
  if (!res.ok) return c.redirect(`${back}?youtube=error`);
  const tok = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope: string };
  await c.var.db.delete(schema.socialConnections).where(and(eq(schema.socialConnections.userId, c.var.user!.id), eq(schema.socialConnections.provider, "youtube")));
  await c.var.db.insert(schema.socialConnections).values({
    id: newId("sc_"),
    userId: c.var.user!.id,
    creatorId: creator?.id ?? null,
    provider: "youtube",
    scopes: tok.scope,
    accessTokenEnc: await encryptSecret(tok.access_token, y.key),
    refreshTokenEnc: tok.refresh_token ? await encryptSecret(tok.refresh_token, y.key) : null,
    tokenExpiresAt: new Date(Date.now() + tok.expires_in * 1000).toISOString(),
    status: "connected",
  });
  return c.redirect(`${back}?youtube=connected`);
});

/**
 * Previews a channel for onboarding: from a pasted link, or (`mine: true`) from the signed-in
 * YouTube connection. Stores nothing; the creator confirms and `POST /creators` saves it.
 */
youtubeRoutes.post("/integrations/youtube/lookup", async (c) => {
  const b = await body(c, channelLookupSchema);
  await durableRateLimit(c, "yt_lookup", 30, 3600);
  const f = c.var.config.fetchImpl ?? fetch;
  if ("url" in b) return c.json({ preview: await lookupChannel(b.url, { fetch: f, apiKey: c.var.config.youtubeApiKey }) });
  const y = cfg(c);
  const conn = await c.var.db.select().from(schema.socialConnections).where(and(eq(schema.socialConnections.userId, c.var.user!.id), eq(schema.socialConnections.provider, "youtube"))).get();
  if (!conn) throw new ApiError(404, "not_connected", "YouTube isn't connected.");
  const token = await accessToken(c, conn, y.key, y);
  return c.json({ preview: await lookupOwnChannel(f, token, c.var.config.now?.() ?? new Date()) });
});

async function accessToken(c: { var: AppEnv["Variables"] }, conn: typeof schema.socialConnections.$inferSelect, key: string, y: { clientId: string; clientSecret: string }) {
  if (conn.tokenExpiresAt && conn.tokenExpiresAt > new Date(Date.now() + 60_000).toISOString() && conn.accessTokenEnc) return decryptSecret(conn.accessTokenEnc, key);
  if (!conn.refreshTokenEnc) throw new ApiError(401, "reconnect", "Please reconnect YouTube.");
  const res = await (c.var.config.fetchImpl ?? fetch)("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: y.clientId, client_secret: y.clientSecret, refresh_token: await decryptSecret(conn.refreshTokenEnc, key), grant_type: "refresh_token" }),
  });
  if (!res.ok) throw new ApiError(401, "reconnect", "YouTube authorization expired. Please reconnect.");
  const tok = (await res.json()) as { access_token: string; expires_in: number };
  await c.var.db.update(schema.socialConnections).set({ accessTokenEnc: await encryptSecret(tok.access_token, key), tokenExpiresAt: new Date(Date.now() + tok.expires_in * 1000).toISOString() }).where(eq(schema.socialConnections.id, conn.id));
  return tok.access_token;
}

/** Sync channel statistics and recent videos (aggregate data only). */
youtubeRoutes.post("/integrations/youtube/sync", async (c) => {
  const y = cfg(c);
  const { creatorId } = await body(c, z.object({ creatorId: z.string() }));
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, creatorId);
  const conn = await c.var.db.select().from(schema.socialConnections).where(and(eq(schema.socialConnections.userId, c.var.user!.id), eq(schema.socialConnections.provider, "youtube"))).get();
  if (!conn) throw new ApiError(404, "not_connected", "YouTube isn't connected.");
  const token = await accessToken(c, conn, y.key, y);
  const f = c.var.config.fetchImpl ?? fetch;
  const get = async (url: string) => {
    const r = await f(url, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw new ApiError(502, "youtube_error", `YouTube returned ${r.status}`);
    return r.json() as Promise<Record<string, unknown>>;
  };
  const ch = (await get("https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true")) as { items?: Array<{ id: string; snippet: { title: string; thumbnails?: { default?: { url: string } } }; statistics: { subscriberCount?: string }; contentDetails: { relatedPlaylists: { uploads: string } } }> };
  const channel = ch.items?.[0];
  if (!channel) throw new ApiError(404, "no_channel", "No YouTube channel found for this account.");
  const pl = (await get(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(channel.contentDetails.relatedPlaylists.uploads)}`)) as { items?: Array<{ contentDetails: { videoId: string } }> };
  const ids = (pl.items ?? []).map((i) => i.contentDetails.videoId).join(",");
  const vids = ids
    ? ((await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${ids}`)) as { items?: Array<{ id: string; snippet: { title: string; description: string; publishedAt: string; thumbnails?: { medium?: { url: string } } }; statistics: { viewCount?: string; likeCount?: string; commentCount?: string } }> })
    : { items: [] };
  await c.var.db.delete(schema.contentRecords).where(and(eq(schema.contentRecords.creatorId, creator.id), eq(schema.contentRecords.source, "youtube")));
  const { classifyChannel } = await import("@kyn/intelligence");
  const items = vids.items ?? [];
  const prof = classifyChannel(items.map((v) => ({ title: v.snippet.title, description: v.snippet.description })));
  const writes: BatchItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const v = items[i]!;
    const cid = newId("ct_");
    writes.push(c.var.db.insert(schema.contentRecords).values({ id: cid, userId: c.var.user!.id, creatorId: creator.id, externalId: v.id, title: v.snippet.title, description: v.snippet.description.slice(0, 5000), views: v.statistics.viewCount ? Number(v.statistics.viewCount) : null, likes: v.statistics.likeCount ? Number(v.statistics.likeCount) : null, comments: v.statistics.commentCount ? Number(v.statistics.commentCount) : null, publishedAt: v.snippet.publishedAt, thumbnailUrl: v.snippet.thumbnails?.medium?.url ?? null, source: "youtube" }));
    const k = prof.items[i]!;
    writes.push(c.var.db.insert(schema.contentClassifications).values({ id: newId("cc_"), contentId: cid, userId: c.var.user!.id, primaryNiche: k.primaryNiche, secondaryNiche: k.secondaryNiche, topic: k.topic, format: k.format, commercialIntent: k.commercialIntent, productVerticals: k.productVerticals.map((p) => ({ label: p.label, score: p.score })), placements: k.placements, offerTypes: k.offerTypes, markets: k.markets, explanation: k.explanation, evidence: { topics: k.topics }, confidenceNote: k.confidenceNote, classifierVersion: "kyn-lexicon-tfidf-1.0" }));
  }
  await runBatch(c.var.db, writes);
  await c.var.db.update(schema.creatorProfiles).set({ subscribers: channel.statistics.subscriberCount ? Number(channel.statistics.subscriberCount) : creator.subscribers, avatarUrl: channel.snippet.thumbnails?.default?.url ?? creator.avatarUrl, version: creator.version + 1, updatedAt: new Date().toISOString() }).where(eq(schema.creatorProfiles.id, creator.id));
  await c.var.db.update(schema.socialConnections).set({ lastSyncedAt: new Date().toISOString(), externalChannelId: channel.id, creatorId: creator.id }).where(eq(schema.socialConnections.id, conn.id));
  return c.json({ videos: items.length, channel: channel.snippet.title });
});

/** Revokes Google access (best effort) and removes YouTube-sourced data. Used on disconnect and account deletion. */
export async function disconnectYouTube(c: Context<AppEnv>, userId: string): Promise<boolean> {
  const conn = await c.var.db.select().from(schema.socialConnections).where(and(eq(schema.socialConnections.userId, userId), eq(schema.socialConnections.provider, "youtube"))).get();
  if (!conn) return false;
  if (conn.accessTokenEnc && c.var.config.tokenEncryptionKey) {
    try {
      const t = await decryptSecret(conn.refreshTokenEnc ?? conn.accessTokenEnc, c.var.config.tokenEncryptionKey);
      await (c.var.config.fetchImpl ?? fetch)(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t)}`, { method: "POST" });
    } catch {
      /* best effort: the connection is removed locally regardless */
    }
  }
  await c.var.db.delete(schema.socialConnections).where(eq(schema.socialConnections.id, conn.id));
  // Remove YouTube-sourced data per API data-retention policy.
  await c.var.db.delete(schema.contentRecords).where(and(eq(schema.contentRecords.userId, userId), eq(schema.contentRecords.source, "youtube")));
  return true;
}

youtubeRoutes.delete("/integrations/youtube", async (c) => {
  const removed = await disconnectYouTube(c, c.var.user!.id);
  return c.json({ ok: true, removed });
});
