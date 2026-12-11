/**
 * Channel lookup from a pasted link, so onboarding needs no forms.
 *
 * Three sources, in order of preference:
 * 1. YouTube Data API v3 with a free API key (`YOUTUBE_API_KEY`): about 3 quota units per lookup
 *    out of the free 10,000 a day. Reports subscribers, durations (to tell Shorts apart) and the
 *    50 most recent uploads.
 * 2. Without a key, YouTube's public channel page (only to turn a handle into a channel ID) and the
 *    channel's public RSS feed: the 15 most recent uploads with their view counts, no subscribers.
 * 3. A signed-in YouTube connection (OAuth), which can also report audience geography from
 *    YouTube Analytics.
 *
 * Only fixed YouTube hosts are requested: `parseChannelInput` rejects anything else, and every
 * value placed in a URL is either validated against a strict pattern or URL-encoded.
 */
import { parseChannelInput, type ChannelPreview, type ChannelRef, type VideoInput } from "@kyn/shared";
import { ApiError } from "../middleware/errors";

type Fetch = typeof fetch;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const API = "https://www.googleapis.com/youtube/v3";
const MAX_VIDEOS = 50;
const TIMEOUT_MS = 8000;

export function notFound(): ApiError {
  return new ApiError(404, "channel_not_found", "We couldn't find a YouTube channel at that link. Check it and try again, or paste your channel's home page link.");
}
function unavailable(): ApiError {
  return new ApiError(502, "youtube_unavailable", "YouTube didn't respond. Try again in a minute, or enter your numbers instead.");
}

export function parseIsoDuration(d: string | undefined): number | null {
  const m = d ? /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d) : null;
  if (!m) return null;
  return (Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
}

const int = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v))));

/* ----------------------------- Data API ----------------------------- */

/** `get` adds the credential (API key or OAuth bearer) and throws on HTTP errors. */
export async function fromDataApi(get: (url: string) => Promise<Json>, selector: string, source: ChannelPreview["source"]): Promise<ChannelPreview> {
  const ch = await get(`${API}/channels?part=snippet,statistics,contentDetails&${selector}`);
  const channel = (ch.items as Json[] | undefined)?.[0];
  if (!channel) throw notFound();
  const uploads: string | undefined = channel.contentDetails?.relatedPlaylists?.uploads;
  let items: Json[] = [];
  if (uploads) {
    const pl = await get(`${API}/playlistItems?part=contentDetails&maxResults=${MAX_VIDEOS}&playlistId=${encodeURIComponent(uploads)}`).catch((e) => {
      // A channel with no uploads has no uploads playlist yet.
      if (e instanceof ApiError && e.status === 404) return { items: [] };
      throw e;
    });
    const ids = ((pl.items as Json[] | undefined) ?? []).map((i) => i.contentDetails?.videoId).filter((v): v is string => typeof v === "string");
    if (ids.length) items = ((await get(`${API}/videos?part=snippet,statistics,contentDetails&id=${ids.map(encodeURIComponent).join(",")}`)).items as Json[] | undefined) ?? [];
  }
  const videos: VideoInput[] = items
    .filter((v) => (v.snippet?.liveBroadcastContent ?? "none") === "none")
    .map((v) => ({
      externalId: String(v.id).slice(0, 64),
      title: String(v.snippet?.title ?? "").slice(0, 300) || "Untitled",
      description: String(v.snippet?.description ?? "").slice(0, 5000),
      views: int(v.statistics?.viewCount),
      likes: int(v.statistics?.likeCount),
      comments: int(v.statistics?.commentCount),
      publishedAt: v.snippet?.publishedAt ?? null,
      durationSeconds: parseIsoDuration(v.contentDetails?.duration),
      thumbnailUrl: v.snippet?.thumbnails?.medium?.url ?? null,
    }))
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const handle: string | null = channel.snippet?.customUrl ?? null;
  const notes: string[] = [];
  const hidden = !!channel.statistics?.hiddenSubscriberCount;
  if (hidden) notes.push("This channel hides its subscriber count.");
  return {
    source,
    channel: {
      id: channel.id,
      title: String(channel.snippet?.title ?? "").slice(0, 120) || "Untitled channel",
      handle,
      url: handle ? `https://www.youtube.com/${handle.startsWith("@") ? handle : `@${handle}`}` : `https://www.youtube.com/channel/${channel.id}`,
      avatarUrl: channel.snippet?.thumbnails?.medium?.url ?? channel.snippet?.thumbnails?.default?.url ?? null,
      subscribers: hidden ? null : int(channel.statistics?.subscriberCount),
      country: typeof channel.snippet?.country === "string" ? channel.snippet.country.toUpperCase() : null,
    },
    videos,
    geography: null,
    notes,
  };
}

function dataApiGetter(f: Fetch, auth: { key: string } | { bearer: string }) {
  return async (url: string): Promise<Json> => {
    const u = "key" in auth ? `${url}&key=${encodeURIComponent(auth.key)}` : url;
    let r: Response;
    try {
      r = await f(u, { headers: "bearer" in auth ? { authorization: `Bearer ${auth.bearer}` } : {}, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw unavailable();
    }
    if (r.status === 404) throw new ApiError(404, "not_found", "Not found");
    if (r.status === 403) throw new ApiError(503, "youtube_quota", "YouTube lookups are over today's limit. Try again tomorrow, or enter your numbers instead.");
    if (!r.ok) throw unavailable();
    return (await r.json()) as Json;
  };
}

async function selectorFor(ref: ChannelRef, get: (url: string) => Promise<Json>): Promise<string> {
  switch (ref.kind) {
    case "id":
      return `id=${ref.value}`;
    case "handle":
    case "custom": // Most /c/ names are also the channel's handle.
      return `forHandle=${encodeURIComponent(`@${ref.value}`)}`;
    case "username":
      return `forUsername=${encodeURIComponent(ref.value)}`;
    case "video": {
      const v = await get(`${API}/videos?part=snippet&id=${ref.value}`);
      const id = (v.items as Json[] | undefined)?.[0]?.snippet?.channelId;
      if (typeof id !== "string") throw notFound();
      return `id=${encodeURIComponent(id)}`;
    }
  }
}

/* --------------------------- Public feed ---------------------------- */

const PAGE_HEADERS = {
  "accept-language": "en-US,en;q=0.9",
  // Accept YouTube's cookie notice up front, so the page itself is returned rather than a consent wall.
  cookie: "SOCS=CAI; CONSENT=YES+cb",
  "user-agent": "Mozilla/5.0 (compatible; KYN/1.0)",
};

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? decodeXml(m[1]!.trim()) : null;
};
const attr = (xml: string, name: string, a: string) => {
  const m = new RegExp(`<${name}\\s[^>]*?${a}="([^"]*)"`).exec(xml);
  return m ? decodeXml(m[1]!) : null;
};

/** Parses a channel's public RSS feed (`/feeds/videos.xml?channel_id=`). */
export function parseFeed(xml: string): { title: string | null; videos: VideoInput[]; shortsSkipped: number } {
  const [head = "", ...entries] = xml.split("<entry>");
  // The feed has no durations, so a Short would be counted as a long video. It does link Shorts
  // to /shorts/, so leave those out rather than guess their length.
  const long = entries.filter((e) => !(attr(e, "link", "href") ?? "").includes("/shorts/"));
  const videos = long.map((e): VideoInput => {
    const id = tag(e, "yt:videoId") ?? "";
    return {
      externalId: id.slice(0, 64) || undefined,
      title: (tag(e, "title") ?? "").slice(0, 300) || "Untitled",
      description: (tag(e, "media:description") ?? "").slice(0, 5000),
      views: int(attr(e, "media:statistics", "views")),
      likes: int(attr(e, "media:starRating", "count")),
      comments: null,
      publishedAt: tag(e, "published"),
      durationSeconds: null,
      thumbnailUrl: attr(e, "media:thumbnail", "url"),
    };
  });
  return { title: tag(head, "title"), videos, shortsSkipped: entries.length - long.length };
}

/** Finds the channel ID, name and avatar in a channel or video page, reading as little of it as possible. */
export function parseChannelPage(html: string): { id: string | null; title: string | null; avatarUrl: string | null } {
  const headEnd = html.indexOf("</head>");
  const head = headEnd > 0 ? html.slice(0, headEnd) : html.slice(0, 300_000);
  const canonical = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(head)?.[1] ?? null;
  const id = canonical ?? /"(?:channelId|externalId)":"(UC[\w-]{22})"/.exec(html)?.[1] ?? null;
  const meta = (p: string) => {
    const m = new RegExp(`<meta property="${p}" content="([^"]*)"`).exec(head);
    return m ? decodeXml(m[1]!) : null;
  };
  // On a video page og:title is the video, so only trust the page's name and image for channel pages.
  const image = canonical ? meta("og:image") : null;
  const avatarUrl = image && /^https:\/\/(yt3\.ggpht\.com|yt3\.googleusercontent\.com|i\.ytimg\.com)\//.test(image) ? image : null;
  return { id, title: canonical ? meta("og:title") : null, avatarUrl };
}

export async function fromPublicFeed(f: Fetch, ref: ChannelRef): Promise<ChannelPreview> {
  const get = async (url: string) => {
    let r: Response;
    try {
      r = await f(url, { headers: PAGE_HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw unavailable();
    }
    if (r.status === 404) throw notFound();
    if (!r.ok) throw unavailable();
    return r.text();
  };
  let id: string | null = ref.kind === "id" ? ref.value : null;
  let page: ReturnType<typeof parseChannelPage> = { id: null, title: null, avatarUrl: null };
  if (ref.kind !== "id") {
    const v = encodeURIComponent(ref.value);
    const path = ref.kind === "handle" ? `/@${v}` : ref.kind === "username" ? `/user/${v}` : ref.kind === "custom" ? `/c/${v}` : `/watch?v=${v}`;
    page = parseChannelPage(await get(`https://www.youtube.com${path}`));
    id = page.id;
  }
  if (!id) throw notFound();
  const feed = parseFeed(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`));
  const handle = ref.kind === "handle" ? `@${ref.value}` : null;
  return {
    source: "youtube_public_feed",
    channel: {
      id,
      title: (feed.title ?? page.title ?? "").slice(0, 120) || "Untitled channel",
      handle,
      url: handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${id}`,
      avatarUrl: page.avatarUrl,
      subscribers: null,
      country: null,
    },
    videos: feed.videos,
    geography: null,
    notes: [
      "Without a YouTube connection KYN can read only your 15 most recent uploads, and not your subscriber count.",
      ...(feed.shortsSkipped ? [`${feed.shortsSkipped} Short${feed.shortsSkipped === 1 ? " was" : "s were"} left out because the public feed doesn't say how long videos are.`] : []),
    ],
  };
}

/* ------------------------------ Entry ------------------------------- */

export async function lookupChannel(input: string, opts: { fetch: Fetch; apiKey?: string | null }): Promise<ChannelPreview> {
  const ref = parseChannelInput(input);
  if (!ref) throw new ApiError(400, "invalid_channel_link", "Paste a YouTube channel link, like youtube.com/@yourchannel.");
  if (opts.apiKey) {
    const get = dataApiGetter(opts.fetch, { key: opts.apiKey });
    try {
      return await fromDataApi(get, await selectorFor(ref, get), "youtube_data_api");
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) throw notFound();
      throw e;
    }
  }
  return fromPublicFeed(opts.fetch, ref);
}

/** The signed-in creator's own channel, plus audience geography for the last 90 days when YouTube Analytics allows it. */
export async function lookupOwnChannel(f: Fetch, bearer: string, now: Date): Promise<ChannelPreview> {
  const get = dataApiGetter(f, { bearer });
  const preview = await fromDataApi(get, "mine=true", "youtube_oauth");
  try {
    const day = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString().slice(0, 10);
    const q = new URLSearchParams({ ids: "channel==MINE", startDate: day(91), endDate: day(1), metrics: "views", dimensions: "country", sort: "-views", maxResults: "50" });
    const report = await get(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`);
    const rows = ((report.rows as unknown[][] | undefined) ?? []).filter((r): r is [string, number] => typeof r[0] === "string" && typeof r[1] === "number" && r[1] > 0);
    const total = rows.reduce((s, [, v]) => s + v, 0);
    if (total > 0) {
      const geography: Record<string, number> = {};
      let kept = 0;
      for (const [code, v] of rows.slice(0, 25)) {
        const share = Math.round((v / total) * 10_000) / 10_000;
        geography[code.toUpperCase()] = share;
        kept += share;
      }
      if (kept < 0.9999) geography.OTHER = Math.round((1 - kept) * 10_000) / 10_000;
      preview.geography = geography;
    }
  } catch {
    preview.notes.push("YouTube Analytics didn't return audience countries, so add them yourself if you know them.");
  }
  return preview;
}
