/**
 * CSV helpers shared by import and export paths.
 * Export cells are neutralised against spreadsheet formula injection (CWE-1236).
 */

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function sanitizeCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = typeof value === "string" ? value : String(value);
  // Numbers like -12.5 are legitimate; only neutralise non-numeric strings.
  if (FORMULA_PREFIX.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return s;
}

export function escapeCsv(value: unknown): string {
  const s = sanitizeCell(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Array<Record<string, unknown>>, columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  const lines = [cols.map(escapeCsv).join(",")];
  for (const r of rows) lines.push(cols.map((c) => escapeCsv(r[c])).join(","));
  return lines.join("\r\n");
}

/** Strips a leading neutralising apostrophe and trims, for values coming *in*. */
export function cleanImportedCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/^'(?=[=+\-@])/, "").trim();
}

/** Parse a number from a CSV cell, tolerating thousands separators, currency symbols and %. */
export function parseNumericCell(value: unknown): number | null {
  const s = cleanImportedCell(value).replace(/[$£€,\s]/g, "");
  if (s === "" || s === "-" || s.toLowerCase() === "n/a") return null;
  const pct = s.endsWith("%");
  const n = Number(pct ? s.slice(0, -1) : s);
  if (!Number.isFinite(n)) return null;
  return pct ? n / 100 : n;
}

/** Normalises a header to snake_case for alias matching. */
export function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[%()]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export function mapHeaders(headers: string[], aliases: Record<string, string[]>): Record<string, string | null> {
  const norm = headers.map((h) => ({ raw: h, n: normalizeHeader(h) }));
  const out: Record<string, string | null> = {};
  for (const [field, alts] of Object.entries(aliases)) {
    const hit = norm.find((h) => alts.includes(h.n) || h.n === field);
    out[field] = hit ? hit.raw : null;
  }
  return out;
}

/** Aliases for YouTube Studio "Content" exports and generic analytics CSVs. */
export const VIDEO_CSV_ALIASES: Record<string, string[]> = {
  title: ["video_title", "title", "content", "name"],
  views: ["views", "view_count", "hits", "plays"],
  publishedAt: ["video_publish_time", "publish_time", "published_at", "published", "date", "upload_date"],
  likes: ["likes", "like_count"],
  comments: ["comments", "comments_added", "comment_count"],
  description: ["description", "video_description"],
  durationSeconds: ["duration", "duration_seconds", "length_seconds"],
  externalId: ["content_id", "video_id", "id"],
  impressions: ["impressions"],
  ctr: ["impressions_click_through_rate", "impressions_ctr"],
};

/** Aliases for campaign / affiliate report CSVs. */
export const CAMPAIGN_CSV_ALIASES: Record<string, string[]> = {
  observedAt: ["date", "observed_at", "day", "period"],
  hits: ["views", "hits", "impressions_views"],
  outboundClicks: ["clicks", "outbound_clicks", "link_clicks"],
  leads: ["leads", "signups", "sign_ups", "trials"],
  sales: ["sales", "orders", "conversions", "transactions"],
  approvedConversions: ["approved", "approved_conversions", "approved_sales", "approved_transactions"],
  merchantRevenueMinor: ["revenue", "sale_amount", "order_value", "merchant_revenue"],
  commissionsMinor: ["commission", "commissions", "earnings", "payout"],
  refunds: ["refunds", "reversed", "declined", "cancellations"],
};

/** Aliases for audience geography / demographics CSVs. */
export const AUDIENCE_CSV_ALIASES: Record<string, string[]> = {
  dimension: ["geography", "country", "age", "age_group", "gender", "viewer_age", "viewer_gender", "dimension"],
  share: ["views_", "views_percent", "share", "percentage", "percent", "views_percentage"],
};
