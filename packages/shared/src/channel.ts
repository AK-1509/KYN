/**
 * Channel links: parsing what a creator pastes, the preview the API returns for it, and the
 * profile numbers KYN derives from the channel's own videos (never invented).
 */
import { z } from "zod";
import type { VideoInput } from "./domain";

export type ChannelRef =
  | { kind: "id"; value: string }
  | { kind: "handle"; value: string }
  | { kind: "username"; value: string }
  | { kind: "custom"; value: string }
  | { kind: "video"; value: string };

const CHANNEL_ID = /^UC[\w-]{22}$/;
const HANDLE = /^[\w.-]{3,30}$/;
const VIDEO_ID = /^[\w-]{11}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

/**
 * Accepts a channel URL (`/@handle`, `/channel/UC…`, `/c/name`, `/user/name`), a video or Shorts
 * URL, a bare `@handle` or a bare channel ID. Returns null for anything else, including other
 * sites, so the API only ever requests fixed YouTube endpoints.
 */
export function parseChannelInput(input: string): ChannelRef | null {
  const raw = input.trim();
  if (!raw || raw.length > 300) return null;
  if (CHANNEL_ID.test(raw)) return { kind: "id", value: raw };
  if (raw.startsWith("@")) return HANDLE.test(raw.slice(1)) ? { kind: "handle", value: raw.slice(1) } : null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!YT_HOSTS.has(host)) return null;
  const parts = url.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  if (host === "youtu.be") return parts[0] && VIDEO_ID.test(parts[0]) ? { kind: "video", value: parts[0] } : null;
  const [first, second] = parts;
  if (!first) return null;
  if (first.startsWith("@")) return HANDLE.test(first.slice(1)) ? { kind: "handle", value: first.slice(1) } : null;
  if (first === "channel") return second && CHANNEL_ID.test(second) ? { kind: "id", value: second } : null;
  if (first === "user") return second && HANDLE.test(second) ? { kind: "username", value: second } : null;
  if (first === "c") return second && HANDLE.test(second) ? { kind: "custom", value: second } : null;
  if (first === "watch") {
    const v = url.searchParams.get("v");
    return v && VIDEO_ID.test(v) ? { kind: "video", value: v } : null;
  }
  if (first === "shorts" || first === "live" || first === "embed") return second && VIDEO_ID.test(second) ? { kind: "video", value: second } : null;
  return null;
}

export const channelLookupSchema = z.union([z.object({ url: z.string().min(1).max(300) }), z.object({ mine: z.literal(true) })]);

export type ChannelSource = "youtube_data_api" | "youtube_public_feed" | "youtube_oauth";

export interface ChannelPreview {
  source: ChannelSource;
  channel: {
    id: string;
    title: string;
    handle: string | null;
    url: string;
    avatarUrl: string | null;
    /** Null when YouTube hides the count or the source does not report it. */
    subscribers: number | null;
    /** The country the channel lists in its settings, if any. Not an audience share. */
    country: string | null;
  };
  /** Most recent uploads first, as reported by YouTube. */
  videos: VideoInput[];
  /** Share of views by country. Only the signed-in YouTube Analytics source can report it. */
  geography: Record<string, number> | null;
  /** Plain-language notes on what the source could not provide. */
  notes: string[];
}

export interface VideoSummary {
  /** Median views, or null when no video reports views. */
  medianViews: number | null;
  /** How many videos the median uses, and whether they are all at least `windowDays` old. */
  basis: { count: number; matureOnly: boolean };
  uploadsPerMonth: number | null;
}

function median(xs: number[]): number | null {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
}

/**
 * Typical views and upload cadence from the channel's own videos. Mirrors the forecast engine's
 * comparable-video rule: prefer videos at least `windowDays` and at most 400 days old, and fall
 * back to every video with views when fewer than five are that mature.
 */
export function summarizeVideos(videos: Pick<VideoInput, "views" | "publishedAt">[], now: Date, windowDays = 30): VideoSummary {
  const age = (v: Pick<VideoInput, "publishedAt">) => {
    const t = v.publishedAt ? new Date(v.publishedAt).getTime() : NaN;
    return Number.isFinite(t) ? (now.getTime() - t) / 86_400_000 : null;
  };
  const withViews = videos.filter((v) => v.views != null);
  const mature = withViews.filter((v) => {
    const a = age(v);
    return a != null && a >= windowDays && a <= 400;
  });
  const pool = mature.length >= 5 ? mature : withViews;
  const dated = videos.map(age).filter((a): a is number => a != null && a >= 0);
  let uploadsPerMonth: number | null = null;
  if (dated.length >= 2) {
    // Count uploads in the last 90 days when the list reaches back that far; otherwise use the span it covers.
    const oldest = Math.max(...dated);
    const span = oldest >= 90 ? 90 : Math.max(oldest, 1);
    const n = dated.filter((a) => a <= span).length;
    uploadsPerMonth = Math.round((n / span) * 30 * 10) / 10;
  }
  return { medianViews: median(pool.map((v) => v.views as number)), basis: { count: pool.length, matureOnly: pool === mature }, uploadsPerMonth };
}
