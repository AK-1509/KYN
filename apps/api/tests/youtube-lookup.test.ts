/**
 * Channel lookup from a pasted link (onboarding). YouTube is never contacted: `fetchImpl` answers
 * with recorded-shape fixtures, and every requested URL is checked against the allowed hosts.
 */
import { describe, expect, it } from "vitest";
import { parseChannelInput, summarizeVideos } from "@kyn/shared";
import { eq } from "drizzle-orm";
import { schema } from "../src/db";
import { encryptSecret, newId } from "../src/services/crypto";
import { parseChannelPage, parseFeed, parseIsoDuration } from "../src/integrations/youtube-lookup";
import { Client, makeApp } from "./harness";

const CH = "UCabcdefghijklmnopqrstuv"; // 24 characters, the shape of a real channel ID
const NOW = new Date("2026-12-01T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

type Route = (url: URL, init?: RequestInit) => Response | null;
function fakeFetch(...routes: Route[]) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), headers: (init?.headers as Record<string, string>) ?? {} });
    expect(["www.googleapis.com", "youtubeanalytics.googleapis.com", "www.youtube.com"]).toContain(url.hostname);
    for (const r of routes) {
      const res = r(url, init);
      if (res) return res;
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return { f, calls };
}
const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });

const dataApi: Route = (u) => {
  if (u.pathname === "/youtube/v3/channels" && (u.searchParams.get("forHandle") === "@fitwithsam" || u.searchParams.get("id") === CH || u.searchParams.get("mine") === "true"))
    return json({
      items: [
        {
          id: CH,
          snippet: { title: "Fit with Sam", customUrl: "@fitwithsam", country: "gb", thumbnails: { medium: { url: "https://yt3.ggpht.com/a.jpg" } } },
          statistics: { subscriberCount: "120000", hiddenSubscriberCount: false },
          contentDetails: { relatedPlaylists: { uploads: "UUabc" } },
        },
      ],
    });
  if (u.pathname === "/youtube/v3/channels") return json({ items: [] });
  if (u.pathname === "/youtube/v3/playlistItems") return json({ items: ["v1", "v2", "v3"].map((videoId) => ({ contentDetails: { videoId } })) });
  if (u.pathname === "/youtube/v3/videos" && u.searchParams.get("part") === "snippet") return json({ items: [{ snippet: { channelId: CH } }] });
  if (u.pathname === "/youtube/v3/videos")
    return json({
      items: [
        { id: "v1", snippet: { title: "Full body workout", description: "Dumbbells", publishedAt: daysAgo(40), liveBroadcastContent: "none", thumbnails: { medium: { url: "https://i.ytimg.com/1.jpg" } } }, statistics: { viewCount: "50000", likeCount: "900" }, contentDetails: { duration: "PT12M3S" } },
        { id: "v2", snippet: { title: "Quick tip #shorts", description: "", publishedAt: daysAgo(10), liveBroadcastContent: "none" }, statistics: { viewCount: "9000" }, contentDetails: { duration: "PT45S" } },
        { id: "v3", snippet: { title: "Live Q&A soon", description: "", publishedAt: daysAgo(1), liveBroadcastContent: "upcoming" }, statistics: {}, contentDetails: { duration: "P0D" } },
      ],
    });
  return null;
};

const PAGE = `<html><head><title>Fit with Sam - YouTube</title><meta property="og:title" content="Fit with Sam &amp; Friends"><meta property="og:image" content="https://yt3.ggpht.com/b.jpg"><link rel="canonical" href="https://www.youtube.com/channel/${CH}"></head><body>{"externalId":"${CH}"}</body></html>`;
const FEED = `<?xml version="1.0" encoding="UTF-8"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
<title>Fit with Sam</title><author><name>Fit with Sam</name></author>
<entry><id>yt:video:aaaaaaaaaaa</id><yt:videoId>aaaaaaaaaaa</yt:videoId><title>Meal prep &amp; macros</title><link rel="alternate" href="https://www.youtube.com/watch?v=aaaaaaaaaaa"/><published>${daysAgo(45)}</published><media:group><media:title>Meal prep</media:title><media:thumbnail url="https://i.ytimg.com/vi/a/hqdefault.jpg" width="480" height="360"/><media:description>Protein &#39;n&#39; carbs</media:description><media:community><media:starRating count="321" average="5.00" min="1" max="5"/><media:statistics views="23456"/></media:community></media:group></entry>
<entry><id>yt:video:bbbbbbbbbbb</id><yt:videoId>bbbbbbbbbbb</yt:videoId><title>A short</title><link rel="alternate" href="https://www.youtube.com/shorts/bbbbbbbbbbb"/><published>${daysAgo(3)}</published><media:group><media:community><media:statistics views="999"/></media:community></media:group></entry>
</feed>`;
const publicSite: Route = (u) => {
  if (u.pathname === "/@fitwithsam") return new Response(PAGE);
  if (u.pathname === "/feeds/videos.xml" && u.searchParams.get("channel_id") === CH) return new Response(FEED);
  return null;
};

async function signedIn(config: Parameters<typeof makeApp>[0]) {
  const made = await makeApp({ now: () => NOW, ...config });
  const cl = new Client(made.app);
  expect((await cl.signup(`yt-${Math.random().toString(36).slice(2)}@example.com`, "correct horse battery staple", "Sam")).status).toBe(201);
  return { ...made, cl };
}

describe("parsing what a creator pastes", () => {
  it("accepts channel, handle, legacy and video links, and nothing else", () => {
    expect(parseChannelInput("https://www.youtube.com/@FitWithSam")).toEqual({ kind: "handle", value: "FitWithSam" });
    expect(parseChannelInput("youtube.com/@fit.with-sam/videos")).toEqual({ kind: "handle", value: "fit.with-sam" });
    expect(parseChannelInput("@fitwithsam")).toEqual({ kind: "handle", value: "fitwithsam" });
    expect(parseChannelInput(`https://m.youtube.com/channel/${CH}`)).toEqual({ kind: "id", value: CH });
    expect(parseChannelInput(CH)).toEqual({ kind: "id", value: CH });
    expect(parseChannelInput("https://www.youtube.com/user/samfit")).toEqual({ kind: "username", value: "samfit" });
    expect(parseChannelInput("https://www.youtube.com/c/samfit")).toEqual({ kind: "custom", value: "samfit" });
    expect(parseChannelInput("https://youtu.be/dQw4w9WgXcQ?si=x")).toEqual({ kind: "video", value: "dQw4w9WgXcQ" });
    expect(parseChannelInput("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({ kind: "video", value: "dQw4w9WgXcQ" });
    expect(parseChannelInput("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toEqual({ kind: "video", value: "dQw4w9WgXcQ" });
    for (const bad of ["", "hello", "https://evil.example/@x", "https://youtube.com.evil.example/@x", "https://www.youtube.com/@a/../../x", "https://www.youtube.com/@%2F%2Fevil", "https://www.youtube.com/results?search_query=x", "javascript:alert(1)"])
      expect(parseChannelInput(bad), bad).toBeNull();
  });

  it("reads durations, feeds and channel pages", () => {
    expect(parseIsoDuration("PT1H2M3S")).toBe(3723);
    expect(parseIsoDuration("PT45S")).toBe(45);
    expect(parseIsoDuration("P1DT1S")).toBe(86401);
    expect(parseIsoDuration("nonsense")).toBeNull();
    const feed = parseFeed(FEED);
    expect(feed.title).toBe("Fit with Sam");
    expect(feed.shortsSkipped).toBe(1);
    expect(feed.videos).toEqual([
      { externalId: "aaaaaaaaaaa", title: "Meal prep & macros", description: "Protein 'n' carbs", views: 23456, likes: 321, comments: null, publishedAt: daysAgo(45), durationSeconds: null, thumbnailUrl: "https://i.ytimg.com/vi/a/hqdefault.jpg" },
    ]);
    expect(parseChannelPage(PAGE)).toEqual({ id: CH, title: "Fit with Sam & Friends", avatarUrl: "https://yt3.ggpht.com/b.jpg" });
    // A video page names its channel in the player data, and its og:title is the video's.
    expect(parseChannelPage(`<head><meta property="og:title" content="Some video"></head>{"videoDetails":{"channelId":"${CH}"}}`)).toEqual({ id: CH, title: null, avatarUrl: null });
  });

  it("derives typical views from mature videos, as the forecast does", () => {
    const vids = [10, 40, 50, 60, 70, 80, 500].map((d, i) => ({ views: (i + 1) * 1000, publishedAt: daysAgo(d) }));
    const s = summarizeVideos(vids, NOW);
    // The 10-day-old and 500-day-old videos are left out: median of 2k..6k.
    expect(s).toEqual({ medianViews: 4000, basis: { count: 5, matureOnly: true }, uploadsPerMonth: 2 });
    const few = summarizeVideos([{ views: 100, publishedAt: daysAgo(2) }, { views: 300, publishedAt: daysAgo(5) }], NOW);
    expect(few.medianViews).toBe(200);
    expect(few.basis).toEqual({ count: 2, matureOnly: false });
    expect(summarizeVideos([], NOW)).toEqual({ medianViews: null, basis: { count: 0, matureOnly: false }, uploadsPerMonth: null });
  });
});

describe("POST /integrations/youtube/lookup", () => {
  it("requires sign-in", async () => {
    const { app } = await makeApp();
    expect((await new Client(app).post("/integrations/youtube/lookup", { url: "@fitwithsam" })).status).toBe(401);
  });

  it("uses the Data API when a key is configured", async () => {
    const { f, calls } = fakeFetch(dataApi);
    const { cl } = await signedIn({ fetchImpl: f, youtubeApiKey: "test-key" });
    const r = await cl.post("/integrations/youtube/lookup", { url: "https://www.youtube.com/@fitwithsam" });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    const p = r.data.preview;
    expect(p.source).toBe("youtube_data_api");
    expect(p.channel).toEqual({ id: CH, title: "Fit with Sam", handle: "@fitwithsam", url: "https://www.youtube.com/@fitwithsam", avatarUrl: "https://yt3.ggpht.com/a.jpg", subscribers: 120000, country: "GB" });
    // Upcoming streams are left out; durations come through so Shorts can be told apart.
    expect(p.videos.map((v: { externalId: string; durationSeconds: number }) => [v.externalId, v.durationSeconds])).toEqual([["v2", 45], ["v1", 723]]);
    expect(p.videos[1]).toMatchObject({ title: "Full body workout", views: 50000, likes: 900, comments: null });
    expect(calls).toHaveLength(3);
    expect(calls.every((c) => new URL(c.url).searchParams.get("key") === "test-key")).toBe(true);
  });

  it("finds the channel from a video link", async () => {
    const { f } = fakeFetch(dataApi);
    const { cl } = await signedIn({ fetchImpl: f, youtubeApiKey: "k" });
    const r = await cl.post("/integrations/youtube/lookup", { url: "https://youtu.be/dQw4w9WgXcQ" });
    expect(r.status).toBe(200);
    expect(r.data.preview.channel.id).toBe(CH);
  });

  it("falls back to the public page and feed without a key", async () => {
    const { f, calls } = fakeFetch(publicSite);
    const { cl } = await signedIn({ fetchImpl: f });
    const r = await cl.post("/integrations/youtube/lookup", { url: "youtube.com/@fitwithsam" });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    const p = r.data.preview;
    expect(p.source).toBe("youtube_public_feed");
    expect(p.channel).toMatchObject({ id: CH, title: "Fit with Sam", handle: "@fitwithsam", avatarUrl: "https://yt3.ggpht.com/b.jpg", subscribers: null });
    expect(p.videos).toHaveLength(1);
    expect(p.notes.join(" ")).toMatch(/1 Short was left out/);
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/@fitwithsam", "/feeds/videos.xml"]);
    expect(calls[0]!.headers.cookie).toMatch(/SOCS=/);
  });

  it("rejects links that aren't YouTube without fetching anything, and reports unknown channels", async () => {
    const { f, calls } = fakeFetch(dataApi);
    const { cl } = await signedIn({ fetchImpl: f, youtubeApiKey: "k" });
    const bad = await cl.post("/integrations/youtube/lookup", { url: "https://example.com/@fitwithsam" });
    expect(bad.status).toBe(400);
    expect(bad.data.error.code).toBe("invalid_channel_link");
    expect(calls).toHaveLength(0);
    const missing = await cl.post("/integrations/youtube/lookup", { url: "@nobodyhere" });
    expect(missing.status).toBe(404);
    expect(missing.data.error.code).toBe("channel_not_found");
  });

  it("reads the connected channel and its audience countries, then attaches the connection to the new profile", async () => {
    const analytics: Route = (u) => (u.hostname === "youtubeanalytics.googleapis.com" ? json({ rows: [["US", 600], ["GB", 300], ["IN", 100]] }) : null);
    const { f, calls } = fakeFetch(dataApi, analytics);
    const key = "k".repeat(44);
    const { cl, db } = await signedIn({ fetchImpl: f, tokenEncryptionKey: key, youtube: { clientId: "id", clientSecret: "s", redirectUri: "https://kyn.test/api/integrations/youtube/callback" } });
    const me = await cl.get("/me");
    await db.insert(schema.socialConnections).values({ id: newId("sc_"), userId: me.data.user.id, creatorId: null, provider: "youtube", scopes: "", accessTokenEnc: await encryptSecret("tok", key), refreshTokenEnc: null, tokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(), status: "connected" });
    const r = await cl.post("/integrations/youtube/lookup", { mine: true });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.preview.source).toBe("youtube_oauth");
    expect(r.data.preview.geography).toEqual({ US: 0.6, GB: 0.3, IN: 0.1 });
    expect(calls.every((c) => c.headers.authorization === "Bearer tok")).toBe(true);
    const analyticsCall = new URL(calls.find((c) => c.url.includes("youtubeanalytics"))!.url);
    expect([analyticsCall.searchParams.get("startDate"), analyticsCall.searchParams.get("endDate")]).toEqual(["2026-09-01", "2026-11-30"]);

    const created = await cl.post("/creators", {
      creatorName: "Sam", channelName: "Fit with Sam", platform: "youtube", medianViews: 50000, primaryNiche: "fitness",
      geography: r.data.preview.geography, geographySource: "youtube", videos: r.data.preview.videos, videoSource: "youtube",
    });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const conn = await db.select().from(schema.socialConnections).where(eq(schema.socialConnections.userId, me.data.user.id)).get();
    expect(conn?.creatorId).toBe(created.data.creator.id);
    const content = await cl.get(`/content/${created.data.creator.id}`);
    expect(content.status).toBe(200);
    const audience = await cl.get(`/audience/${created.data.creator.id}`);
    expect(JSON.stringify(audience.data)).toContain('"source":"youtube"');
    // Data from the connection is removed with it.
    await cl.del("/integrations/youtube");
    const after = await db.select().from(schema.contentRecords).where(eq(schema.contentRecords.creatorId, created.data.creator.id)).all();
    expect(after).toHaveLength(0);
  });
});
