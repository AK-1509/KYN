/**
 * Recognises what an imported table is and normalises its rows. A table's kind comes from its
 * column headers only (never from guessed values):
 *
 *   videos        a title column plus views or a publish date (YouTube Studio "Content" exports)
 *   geography     a country column (Studio "Geography" exports)
 *   demographics  an age or gender column
 *   deals         a brand column plus a fee, a video, a placement, or no date: one row per deal
 *   performance   a brand column plus dated counts, no views and nothing deal-like: one row per period
 *   transactions  a brand column plus an order id or a status column: one row per conversion
 */
import { normalizeHeader } from "@kyn/shared";
import { cellText, parseCount, parseDate, parseDuration, parseMoney, parsePercent, countryCode, type Cell } from "./values";

export interface RawTable {
  /** File name, plus the sheet name for workbooks. */
  source: string;
  headers: string[];
  rows: Cell[][];
}

export type TableKind = "videos" | "geography" | "demographics" | "deals" | "performance" | "transactions" | "unknown";

export type Role =
  | "orderId" | "status" | "country" | "age" | "gender" | "brand" | "campaign" | "ctr" | "cvr" | "commissionPct" | "fee" | "revenue" | "commission" | "amount"
  | "currency" | "title" | "url" | "date" | "views" | "clicks" | "sales" | "leads" | "trials" | "installs" | "approved" | "refunds" | "codeUses" | "placement"
  | "likes" | "comments" | "description" | "duration" | "externalId" | "share" | "pending";

/** Header aliases after normalizeHeader(). Earlier roles claim a header first. */
const ROLES: Array<[Role, string[]]> = [
  ["orderId", ["order_id", "transaction_id", "action_id", "order_number", "conversion_id", "sale_id", "order"]],
  ["status", ["status", "transaction_status", "action_status", "commission_status", "conversion_status", "state"]],
  ["country", ["geography", "country", "country_name", "viewer_country", "location"]],
  ["age", ["viewer_age", "age", "age_group", "age_range"]],
  ["gender", ["viewer_gender", "gender"]],
  ["brand", ["brand", "brand_name", "sponsor", "sponsor_name", "advertiser", "advertiser_name", "company", "company_name", "partner", "partner_name", "client", "client_name", "merchant", "merchant_name", "program", "program_name"]],
  ["campaign", ["campaign", "campaign_name", "deal", "deal_name"]],
  ["ctr", ["ctr", "click_through_rate", "clickthrough_rate", "link_ctr"]],
  ["cvr", ["cvr", "conversion_rate", "conv_rate"]],
  ["commissionPct", ["commission_rate", "commission_pct", "commission_percent", "rev_share", "revenue_share"]],
  ["fee", ["fee", "flat_fee", "sponsorship_fee", "guaranteed_fee", "rate", "flat_rate", "price", "amount_paid", "paid", "payment", "deal_value", "contract_value", "budget", "compensation", "total_paid"]],
  ["revenue", ["revenue", "sale_amount", "sales_amount", "order_value", "order_amount", "order_total", "gmv", "total_sales", "merchant_revenue", "sales_value"]],
  ["commission", ["commission", "commissions", "earnings", "payout", "affiliate_earnings", "publisher_commission", "commission_amount", "total_commission"]],
  ["amount", ["amount", "value", "total"]],
  ["currency", ["currency", "currency_code"]],
  ["title", ["video_title", "title", "video", "video_name", "episode", "episode_title", "content", "post", "name"]],
  ["url", ["video_url", "url", "link", "video_link", "content_url", "youtube_link", "youtube_url", "post_url"]],
  ["date", ["date", "publish_date", "published", "published_at", "publish_time", "video_publish_time", "air_date", "live_date", "go_live", "go_live_date", "posted", "post_date", "upload_date", "release_date", "transaction_date", "order_date", "event_date", "click_date", "day", "period", "month"]],
  ["views", ["views", "video_views", "total_views", "view_count", "hits", "plays", "downloads", "reach"]],
  ["clicks", ["clicks", "link_clicks", "outbound_clicks", "unique_clicks", "total_clicks", "click_count"]],
  ["sales", ["sales", "purchases", "orders", "conversions", "transactions", "acquisitions", "new_customers", "customers", "sales_count", "order_count", "actions"]],
  ["leads", ["leads", "signups", "sign_ups", "registrations", "sign_up"]],
  ["trials", ["trials", "free_trials", "trial_starts", "trial_signups"]],
  ["installs", ["installs", "app_installs", "app_downloads"]],
  ["pending", ["pending", "pending_sales", "pending_conversions", "pending_orders", "pending_transactions"]],
  ["approved", ["approved", "approved_sales", "approved_conversions", "approved_transactions", "approved_orders", "confirmed", "validated", "net_sales", "net_conversions"]],
  ["refunds", ["refunds", "reversed", "reversals", "declined", "cancelled", "canceled", "returns", "chargebacks", "rejected"]],
  ["codeUses", ["code_uses", "redemptions", "code_redemptions", "promo_uses", "promo_code_uses", "coupon_uses", "uses", "times_used", "usage_count", "discount_uses"]],
  ["placement", ["placement", "format", "integration_type", "deliverable", "deliverables", "ad_type", "read_type", "type"]],
  ["likes", ["likes", "like_count"]],
  ["comments", ["comments", "comments_added", "comment_count"]],
  ["description", ["description", "video_description"]],
  ["duration", ["duration", "duration_seconds", "length", "length_seconds"]],
  ["externalId", ["content_id", "video_id", "id"]],
  ["share", ["views_percent", "views_percentage", "share", "percentage", "percent", "share_of_views", "views_share"]],
];

export type ColumnMap = Partial<Record<Role, number>>;

export function mapColumns(headers: string[]): ColumnMap {
  const norm = headers.map((h) => normalizeHeader(h));
  const taken = new Set<number>();
  const out: ColumnMap = {};
  // Exact names first, then names with a unit suffix ("fee_usd", "views_30_days"), so that
  // "link_clicks" is clicks and not a "link" column.
  for (const exact of [true, false])
    for (const [role, aliases] of ROLES) {
      if (out[role] !== undefined) continue;
      for (const a of aliases) {
        const i = norm.findIndex((n, j) => !taken.has(j) && (exact ? n === a : n.startsWith(`${a}_`)));
        if (i >= 0) {
          out[role] = i;
          taken.add(i);
          break;
        }
      }
    }
  return out;
}

export function tableKind(cols: ColumnMap): TableKind {
  const has = (r: Role) => cols[r] !== undefined;
  if (has("country")) return "geography";
  if (has("age") || has("gender")) return "demographics";
  if (has("brand") || (has("campaign") && !has("title"))) {
    if (has("orderId") || has("status")) return "transactions";
    // Network reports have no views; a creator's own tracker (one row per deal) usually does.
    const dealLike = has("fee") || has("title") || has("url") || has("placement") || has("commissionPct") || has("views");
    const counts = (["views", "clicks", "sales", "leads", "trials", "installs", "approved", "codeUses", "revenue", "commission"] as Role[]).some(has);
    return !dealLike && has("date") && counts ? "performance" : "deals";
  }
  if (has("title") && (has("views") || has("date"))) return "videos";
  return "unknown";
}

/* ------------------------------ row records ------------------------------ */

export interface VideoRecord {
  title: string;
  views: number | null;
  publishedAt: string | null;
  likes: number | null;
  comments: number | null;
  description: string | null;
  durationSeconds: number | null;
  externalId: string | null;
  url: string | null;
}

/** Metrics a deal, a performance row or a transaction can carry. */
export interface Metrics {
  views: number | null;
  clicks: number | null;
  sales: number | null;
  leads: number | null;
  trials: number | null;
  installs: number | null;
  approved: number | null;
  refunds: number | null;
  pending: number | null;
  codeUses: number | null;
  revenueMinor: number | null;
  commissionsMinor: number | null;
}

export interface DealRecord extends Metrics {
  brand: string;
  date: string | null;
  videoTitle: string | null;
  videoUrl: string | null;
  placement: string | null;
  feeMinor: number | null;
  currency: string | null;
  currencyGuessed: boolean;
  commissionPct: number | null;
  /** Fields computed from a rate column, e.g. clicks = CTR × views. */
  derived: string[];
  source: string;
}

export const emptyMetrics = (): Metrics => ({ views: null, clicks: null, sales: null, leads: null, trials: null, installs: null, approved: null, refunds: null, pending: null, codeUses: null, revenueMinor: null, commissionsMinor: null });

const PLACEMENTS: Array<[RegExp, string]> = [
  [/dedicated|full video|whole video/i, "dedicated"],
  [/short|reel|tiktok/i, "short"],
  [/pinned/i, "pinned_comment"],
  [/description|link only/i, "description_link"],
  [/mention|shout/i, "mention"],
  [/integrat|mid-?roll|pre-?roll|read|segment|ad spot/i, "integration"],
];
export const placementOf = (s: string | null) => (s ? (PLACEMENTS.find(([re]) => re.test(s))?.[1] ?? null) : null);

const isSummaryRow = (s: string) => /^(total|totals|grand total|sum|all)$/i.test(s.trim());
const DATE_HEADER = /date|time|published|posted|day|month|period/i;

function cellOf(row: Cell[], cols: ColumnMap, role: Role): Cell {
  const i = cols[role];
  return i === undefined ? null : row[i];
}

export function videoRows(t: RawTable, cols: ColumnMap): { videos: VideoRecord[]; skipped: number } {
  const videos: VideoRecord[] = [];
  let skipped = 0;
  for (const row of t.rows) {
    const title = cellText(cellOf(row, cols, "title"));
    if (!title || isSummaryRow(title)) {
      skipped++;
      continue;
    }
    videos.push({
      title: title.slice(0, 300),
      views: parseCount(cellOf(row, cols, "views")),
      publishedAt: parseDate(cellOf(row, cols, "date"), true),
      likes: parseCount(cellOf(row, cols, "likes")),
      comments: parseCount(cellOf(row, cols, "comments")),
      description: cellText(cellOf(row, cols, "description")).slice(0, 5000) || null,
      durationSeconds: parseDuration(cellOf(row, cols, "duration")),
      externalId: cellText(cellOf(row, cols, "externalId")).slice(0, 64) || null,
      url: cellText(cellOf(row, cols, "url")) || null,
    });
  }
  return { videos, skipped };
}

/** Shares by key, from a share column or, failing that, from absolute views. */
function distribution(t: RawTable, cols: ColumnMap, keyRole: Role, keyOf: (c: Cell) => string | null): { dist: Record<string, number> | null; skipped: number } {
  // Studio labels its share column "Views (%)", which normalises to "views"; the raw header tells them apart.
  const viewsIsShare = cols.views !== undefined && /%|percent/i.test(t.headers[cols.views] ?? "");
  const shareCol = cols.share ?? (viewsIsShare ? cols.views : undefined);
  const raw = new Map<string, number>();
  let skipped = 0;
  for (const row of t.rows) {
    const key = keyOf(row[cols[keyRole]!]);
    const v = shareCol !== undefined ? parsePercent(row[shareCol]) : parseCount(cellOf(row, cols, "views"));
    if (!key || v == null) {
      skipped++;
      continue;
    }
    raw.set(key, (raw.get(key) ?? 0) + v);
  }
  const total = [...raw.values()].reduce((a, b) => a + b, 0);
  if (!total) return { dist: null, skipped };
  // Shares that already sum to about 1 are kept as given; views are normalised.
  const scale = shareCol !== undefined && total <= 1.02 ? 1 : total;
  const dist: Record<string, number> = {};
  for (const [k, v] of raw) dist[k] = Math.round((v / scale) * 10000) / 10000;
  return { dist, skipped };
}

export function geographyRows(t: RawTable, cols: ColumnMap) {
  return distribution(t, cols, "country", (c) => countryCode(c) ?? (cellText(c) && !isSummaryRow(cellText(c)) ? "OTHER" : null));
}

export function demographicRows(t: RawTable, cols: ColumnMap): { age: Record<string, number> | null; gender: Record<string, number> | null; skipped: number } {
  const age = cols.age !== undefined ? distribution(t, cols, "age", (c) => { const s = cellText(c).replace(/^age\s*/i, ""); return s && !isSummaryRow(s) ? s.slice(0, 40) : null; }) : null;
  const gender = cols.gender !== undefined ? distribution(t, cols, "gender", (c) => { const s = cellText(c).toLowerCase(); return s && !isSummaryRow(s) ? s.replace(/^user[- ]specified$/, "other").slice(0, 40) : null; }) : null;
  return { age: age?.dist ?? null, gender: gender?.dist ?? null, skipped: (age?.skipped ?? 0) + (gender?.skipped ?? 0) };
}

function metricsOf(row: Cell[], cols: ColumnMap, currency: string | null): Metrics & { derived: string[] } {
  const m: Metrics & { derived: string[] } = { ...emptyMetrics(), derived: [] };
  for (const r of ["views", "clicks", "sales", "leads", "trials", "installs", "approved", "refunds", "pending", "codeUses"] as const) m[r] = parseCount(cellOf(row, cols, r));
  m.revenueMinor = parseMoney(cellOf(row, cols, "revenue"), currency)?.minor ?? null;
  m.commissionsMinor = parseMoney(cellOf(row, cols, "commission"), currency)?.minor ?? null;
  const ctr = parsePercent(cellOf(row, cols, "ctr"));
  if (m.clicks == null && ctr != null && m.views != null) {
    m.clicks = Math.round(ctr * m.views);
    m.derived.push("clicks = CTR × views");
  }
  const cvr = parsePercent(cellOf(row, cols, "cvr"));
  if (m.sales == null && m.leads == null && cvr != null && m.clicks != null) {
    m.sales = Math.round(cvr * m.clicks);
    m.derived.push("conversions = conversion rate × clicks");
  }
  return m;
}

function brandOf(row: Cell[], cols: ColumnMap): string {
  return cellText(cellOf(row, cols, "brand")) || cellText(cellOf(row, cols, "campaign"));
}

export function dealRows(t: RawTable, cols: ColumnMap, defaultCurrency: string | null): { deals: DealRecord[]; skipped: number } {
  const deals: DealRecord[] = [];
  let skipped = 0;
  for (const row of t.rows) {
    const brand = brandOf(row, cols);
    if (!brand || isSummaryRow(brand)) {
      skipped++;
      continue;
    }
    const curCell = cellText(cellOf(row, cols, "currency")).toUpperCase();
    const rowCurrency = /^[A-Z]{3}$/.test(curCell) ? curCell : defaultCurrency;
    const fee = parseMoney(cellOf(row, cols, "fee") ?? cellOf(row, cols, "amount"), rowCurrency);
    const { derived, ...metrics } = metricsOf(row, cols, fee?.currency ?? rowCurrency);
    const title = cellText(cellOf(row, cols, "title"));
    const url = cellText(cellOf(row, cols, "url"));
    const pct = parsePercent(cellOf(row, cols, "commissionPct"));
    deals.push({
      ...metrics,
      brand: brand.slice(0, 120),
      date: parseDate(cellOf(row, cols, "date"), cols.date !== undefined && DATE_HEADER.test(t.headers[cols.date] ?? "")),
      videoTitle: title && !/^https?:/i.test(title) ? title.slice(0, 300) : null,
      videoUrl: (/^https?:/i.test(url) ? url : /^https?:/i.test(title) ? title : null)?.slice(0, 500) ?? null,
      placement: placementOf(cellText(cellOf(row, cols, "placement"))),
      feeMinor: fee?.minor ?? null,
      currency: fee?.currency ?? rowCurrency,
      currencyGuessed: fee?.currencyGuessed ?? false,
      commissionPct: pct != null ? Math.round(pct * 10000) / 100 : null,
      derived,
      source: t.source,
    });
  }
  return { deals, skipped };
}

/** A dated result for a brand, from a performance row or a single transaction. */
export interface ResultEvent extends Metrics {
  brand: string;
  derived: string[];
  date: string | null;
  currency: string | null;
  source: string;
}

const APPROVED = /^(approved|paid|confirmed|locked|validated|closed|accepted|complete|completed|cleared)$/i;
const REVERSED = /^(declined|reversed|rejected|cancell?ed|refunded|void|voided|returned|invalid|chargeback)$/i;

export function eventRows(t: RawTable, cols: ColumnMap, kind: "performance" | "transactions", defaultCurrency: string | null): { events: ResultEvent[]; skipped: number } {
  const events: ResultEvent[] = [];
  let skipped = 0;
  for (const row of t.rows) {
    const brand = brandOf(row, cols);
    if (!brand || isSummaryRow(brand)) {
      skipped++;
      continue;
    }
    const curCell = cellText(cellOf(row, cols, "currency")).toUpperCase();
    const currency = /^[A-Z]{3}$/.test(curCell) ? curCell : defaultCurrency;
    const date = parseDate(cellOf(row, cols, "date"), true);
    if (kind === "performance") {
      events.push({ ...metricsOf(row, cols, currency), brand: brand.slice(0, 120), date, currency, source: t.source });
      continue;
    }
    const status = cellText(cellOf(row, cols, "status"));
    const approved = cols.status === undefined ? null : APPROVED.test(status) ? 1 : 0;
    const reversed = REVERSED.test(status) ? 1 : 0;
    const pending = cols.status !== undefined && !approved && !reversed ? 1 : 0;
    const revenue = parseMoney(cellOf(row, cols, "revenue") ?? cellOf(row, cols, "amount"), currency);
    events.push({
      ...emptyMetrics(),
      derived: [],
      sales: 1,
      approved,
      refunds: reversed,
      pending,
      revenueMinor: revenue?.minor ?? null,
      commissionsMinor: parseMoney(cellOf(row, cols, "commission"), revenue?.currency ?? currency)?.minor ?? null,
      brand: brand.slice(0, 120),
      date,
      currency: revenue?.currency ?? currency,
      source: t.source,
    });
  }
  return { events, skipped };
}
