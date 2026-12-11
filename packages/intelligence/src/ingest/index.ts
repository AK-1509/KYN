/**
 * Import interpreter: turns whatever a creator already has (Studio exports, deal spreadsheets,
 * affiliate reports, recap emails, notes) into the records KYN stores, so nobody re-types numbers
 * into a form.
 *
 * Pure and deterministic. It never invents a value: every number in the output was read from a
 * file, or computed from read values by a rule recorded in the deal's notes (clicks = CTR × views).
 * Values that contradict each other are dropped, not repaired, and the reason is noted.
 */
import { classifyChannel } from "../classification";
import { analyzeSponsorships } from "../sponsorship/signals";
import { brandSlug, buildBrandIndex, matchBrand, type SponsorBrand } from "../sponsorship/detect";
import { dealRows, demographicRows, emptyMetrics, eventRows, geographyRows, mapColumns, tableKind, videoRows, type DealRecord, type Metrics, type RawTable, type ResultEvent, type Role, type TableKind, type VideoRecord } from "./tables";
import { dealsFromText, type RawText } from "./text";

export * from "./values";
export * from "./tables";
export * from "./text";

export type ImportFamily = "sales" | "subscriptions" | "leads" | "installs";
export type ImportAttribution = "affiliate_link" | "promo_code" | "link_and_code" | "brand_reported" | "other";

export interface ImportedDeal extends Metrics {
  /** Stable within one import: brand slug, date and video. */
  key: string;
  brand: string;
  /** Catalog brand this name matched, if any. */
  catalogBrandId: string | null;
  vertical: string | null;
  date: string | null;
  videoTitle: string | null;
  videoUrl: string | null;
  placement: string | null;
  feeMinor: number | null;
  currency: string | null;
  currencyGuessed: boolean;
  commissionPct: number | null;
  family: ImportFamily;
  attribution: ImportAttribution;
  maturity: "mature" | "in_progress";
  /** Has at least one result beyond views (clicks, conversions, code uses or money). */
  hasResults: boolean;
  origin: "table" | "text" | "description";
  needsReview: boolean;
  sources: string[];
  notes: string[];
}

export interface DatasetSummary {
  source: string;
  kind: TableKind | "text";
  rows: number;
  used: number;
  skipped: number;
  columns: Role[];
}

export interface InterpretInput {
  tables: RawTable[];
  texts: RawText[];
  brands: SponsorBrand[];
  asOf: string;
  defaultCurrency?: string | null;
  /** Days after publishing before a deal's results count as final. Default 30. */
  matureAfterDays?: number;
  /** Days after a deal within which a dated result row is attributed to it. Default 90. */
  attachWindowDays?: number;
}

export interface SuggestedProfile {
  videosWithViews: number;
  medianViews: number | null;
  uploadsPerMonth: number | null;
  primaryNiche: string | null;
  nicheShare: number | null;
}

export interface InterpretResult {
  videos: VideoRecord[];
  geography: Record<string, number> | null;
  age: Record<string, number> | null;
  gender: Record<string, number> | null;
  deals: ImportedDeal[];
  profile: SuggestedProfile;
  datasets: DatasetSummary[];
  warnings: string[];
}

const DAY = 86_400_000;
const dayDiff = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
};
const normTitle = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const videoIdOf = (url: string | null) => url?.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{6,})/)?.[1] ?? null;

const COUNT_FIELDS = ["views", "clicks", "sales", "leads", "trials", "installs", "approved", "refunds", "pending", "codeUses", "revenueMinor", "commissionsMinor"] as const;

interface Working extends DealRecord {
  origin: ImportedDeal["origin"];
  sources: string[];
  notes: string[];
  fromReport: boolean;
}

function fillNulls(target: Metrics, from: Metrics) {
  for (const f of COUNT_FIELDS) if (target[f] == null && from[f] != null) target[f] = from[f];
}

function sumMetrics(list: Metrics[]): Metrics {
  const out = emptyMetrics();
  for (const f of COUNT_FIELDS) {
    const vals = list.map((m) => m[f]).filter((v): v is number => v != null);
    out[f] = vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  }
  return out;
}

export function interpretData(input: InterpretInput): InterpretResult {
  const currency = input.defaultCurrency ?? null;
  const matureDays = input.matureAfterDays ?? 30;
  const attachDays = input.attachWindowDays ?? 90;
  const index = buildBrandIndex(input.brands);
  const datasets: DatasetSummary[] = [];
  const warnings: string[] = [];

  let videos: VideoRecord[] = [];
  let geography: Record<string, number> | null = null;
  let age: Record<string, number> | null = null;
  let gender: Record<string, number> | null = null;
  const deals: Working[] = [];
  const events: Array<ResultEvent & { fromReport: boolean }> = [];

  for (const t of input.tables) {
    const cols = mapColumns(t.headers);
    const kind = tableKind(cols);
    const summary: DatasetSummary = { source: t.source, kind, rows: t.rows.length, used: 0, skipped: 0, columns: Object.keys(cols) as Role[] };
    datasets.push(summary);
    if (kind === "videos") {
      const r = videoRows(t, cols);
      videos.push(...r.videos);
      summary.used = r.videos.length;
      summary.skipped = r.skipped;
    } else if (kind === "geography") {
      const r = geographyRows(t, cols);
      if (geography && r.dist) warnings.push(`${t.source}: a second geography table was ignored; the first one is used.`);
      else geography = r.dist;
      summary.used = r.dist ? Object.keys(r.dist).length : 0;
      summary.skipped = r.skipped;
    } else if (kind === "demographics") {
      const r = demographicRows(t, cols);
      age ??= r.age;
      gender ??= r.gender;
      summary.used = Object.keys(r.age ?? {}).length + Object.keys(r.gender ?? {}).length;
      summary.skipped = r.skipped;
    } else if (kind === "deals") {
      const r = dealRows(t, cols, currency);
      for (const d of r.deals) deals.push({ ...d, origin: "table", sources: [t.source], notes: [...d.derived], fromReport: false });
      summary.used = r.deals.length;
      summary.skipped = r.skipped;
    } else if (kind === "performance" || kind === "transactions") {
      const r = eventRows(t, cols, kind, currency);
      for (const e of r.events) events.push({ ...e, fromReport: true });
      summary.used = r.events.length;
      summary.skipped = r.skipped;
    } else {
      warnings.push(`${t.source}: no recognisable columns (${t.headers.slice(0, 6).join(", ") || "no header row"}). Name a column such as Brand, Fee, Views, Clicks, Sales, Video title or Country.`);
    }
  }

  // Videos: one per id, url or title (Studio exports overlap when several date ranges are added).
  const seen = new Set<string>();
  videos = videos.filter((v) => {
    const k = v.externalId ?? videoIdOf(v.url) ?? normTitle(v.title);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const slugOf = (name: string) => matchBrand(name, index)?.id ?? brandSlug(name);

  // Free text: merge into a table deal for the same brand and date, else add.
  for (const tx of input.texts) {
    const found = dealsFromText(tx, index, currency);
    datasets.push({ source: tx.source, kind: "text", rows: 1, used: found.length, skipped: 0, columns: [] });
    if (!found.length) warnings.push(`${tx.source}: no sponsor with a number next to it was found in the text.`);
    for (const d of found) {
      const slug = slugOf(d.brand);
      const same = deals.filter((x) => slugOf(x.brand) === slug);
      const match = same.find((x) => x.date && d.date && Math.abs(dayDiff(x.date, d.date)) <= 10) ?? (same.length === 1 && (!d.date || !same[0]!.date) ? same[0] : undefined);
      if (match) {
        fillNulls(match, d);
        match.feeMinor ??= d.feeMinor;
        match.commissionPct ??= d.commissionPct;
        match.date ??= d.date;
        match.videoUrl ??= d.videoUrl;
        match.placement ??= d.placement;
        match.sources.push(tx.source);
        match.notes.push(...d.derived);
      } else deals.push({ ...d, origin: "text", sources: [tx.source], notes: [...d.derived], fromReport: false });
    }
  }

  // Dated results: attach each to the latest deal for the same brand that began on or before it,
  // within the window. Deal-sheet values win; reports only fill what the sheet left empty.
  const attached = new Map<Working, Metrics[]>();
  const loose = new Map<string, Array<ResultEvent & { fromReport: boolean }>>();
  for (const e of events) {
    const slug = slugOf(e.brand);
    const same = deals.filter((d) => slugOf(d.brand) === slug);
    let target: Working | undefined;
    if (e.date) target = same.filter((d) => d.date && d.date <= e.date! && dayDiff(d.date, e.date!) <= attachDays).sort((a, b) => b.date!.localeCompare(a.date!))[0];
    else if (same.length === 1) target = same[0];
    if (target) {
      const list = attached.get(target) ?? [];
      list.push(e);
      attached.set(target, list);
      if (!target.sources.includes(e.source)) target.sources.push(e.source);
      target.fromReport = true;
    } else {
      const list = loose.get(slug) ?? [];
      list.push(e);
      loose.set(slug, list);
    }
  }
  for (const [d, list] of attached) {
    fillNulls(d, sumMetrics(list));
    d.notes.push(`${list.length} result row${list.length === 1 ? "" : "s"} from ${[...new Set((list as ResultEvent[]).map((e) => e.source))].join(", ")} added`);
  }
  // Unattached results: one record per brand and run of activity (a gap of more than
  // half the attach window starts a new run), so a brand booked twice stays two records.
  for (const list of loose.values()) {
    const sorted = [...list].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
    const runs: Array<typeof list> = [];
    for (const e of sorted) {
      const run = runs[runs.length - 1];
      const prev = run?.[run.length - 1];
      if (run && (!e.date || !prev?.date || dayDiff(prev.date, e.date) <= attachDays / 2)) run.push(e);
      else runs.push([e]);
    }
    for (const run of runs) deals.push(looseDeal(run, currency));
  }

  // Sponsors disclosed in imported video descriptions (repeated link blocks excluded).
  const withText = videos.filter((v) => v.description);
  if (withText.length) {
    const report = analyzeSponsorships(
      [{ id: "self", niche: null, videos: withText.map((v, i) => ({ id: String(i), title: v.title, description: v.description, publishedAt: v.publishedAt, views: v.views })) }],
      input.brands,
      { asOf: input.asOf },
    );
    const names = new Map(report.channels[0]?.brands.map((b) => [b.brandId, b.brandName]) ?? []);
    for (const p of report.placements) {
      const v = withText[Number(p.videoId)]!;
      const name = names.get(p.brandId) ?? p.brandId;
      const slug = slugOf(name);
      const match = deals.find((d) => slugOf(d.brand) === slug && ((d.videoTitle && normTitle(d.videoTitle) === normTitle(v.title)) || (d.videoUrl && videoIdOf(d.videoUrl) && videoIdOf(d.videoUrl) === videoIdOf(v.url)) || (d.date && Math.abs(dayDiff(d.date, p.publishedAt)) <= 10)));
      if (match) {
        match.videoTitle ??= v.title;
        match.date ??= p.publishedAt;
        continue;
      }
      deals.push({
        ...emptyMetrics(),
        brand: name,
        date: p.publishedAt,
        videoTitle: v.title,
        videoUrl: v.url,
        placement: "integration",
        feeMinor: null,
        currency,
        currencyGuessed: false,
        commissionPct: null,
        derived: [],
        source: "video descriptions",
        origin: "description",
        sources: ["video descriptions"],
        notes: [`disclosed in the description: "${p.evidence[0]?.line ?? ""}"`],
        fromReport: false,
      });
    }
  }

  // Views from the imported videos when the deal names its video.
  const byTitle = new Map(videos.map((v) => [normTitle(v.title), v]));
  const byId = new Map(videos.flatMap((v) => [v.externalId, videoIdOf(v.url)].filter(Boolean).map((k) => [k!, v] as const)));
  for (const d of deals) {
    const v = (d.videoUrl && byId.get(videoIdOf(d.videoUrl) ?? "")) || (d.videoTitle && byTitle.get(normTitle(d.videoTitle))) || null;
    if (!v) continue;
    d.date ??= v.publishedAt;
    d.videoTitle ??= v.title;
    if (d.views == null && v.views != null) {
      d.views = v.views;
      d.notes.push("views taken from the matching video in your channel export");
    }
  }

  const asOfMs = Date.parse(input.asOf);
  const out: ImportedDeal[] = [];
  const keys = new Set<string>();
  for (const d of deals) {
    const notes = [...d.notes];
    // Contradictions: drop the value that cannot be right rather than guess a repair.
    if (d.views != null && d.clicks != null && d.clicks > d.views) {
      notes.push(`views (${d.views}) are below clicks (${d.clicks}), so views were dropped`);
      d.views = null;
    }
    if (d.sales == null && d.codeUses != null) {
      d.sales = d.codeUses;
      notes.push("sales = promo code uses");
    }
    if (d.approved != null && d.sales != null && d.approved > d.sales) {
      notes.push("approved conversions exceed sales, so they were dropped");
      d.approved = null;
    }
    if (d.refunds != null && d.sales != null && d.refunds > d.sales) {
      notes.push("refunds exceed sales, so they were dropped");
      d.refunds = null;
    }
    if (d.approved == null && d.refunds != null && d.sales != null && !d.pending) d.approved = d.sales - d.refunds;
    const family: ImportFamily = d.installs != null ? "installs" : d.trials != null ? "subscriptions" : d.leads != null && d.sales == null ? "leads" : "sales";
    const clicksOver = d.clicks != null && ((family === "sales" && d.sales != null && d.sales > d.clicks) || (family === "leads" && d.leads != null && d.leads > d.clicks));
    const attribution: ImportAttribution = clicksOver
      ? "other"
      : d.codeUses != null && d.clicks != null
        ? "link_and_code"
        : d.codeUses != null
          ? "promo_code"
          : d.origin === "text"
            ? "brand_reported"
            : d.fromReport || d.clicks != null
              ? "affiliate_link"
              : "other";
    if (clicksOver) notes.push("more conversions than clicks: some came from outside the link (codes, search), so attribution is 'other'");
    let maturity: ImportedDeal["maturity"] = "mature";
    if (d.pending) {
      maturity = "in_progress";
      d.approved = null;
      notes.push(`${d.pending} conversion${d.pending === 1 ? " is" : "s are"} still pending`);
    } else if (d.date && (asOfMs - Date.parse(d.date)) / DAY < matureDays) {
      maturity = "in_progress";
      notes.push(`published under ${matureDays} days ago, so results may still change`);
    }
    if (d.currencyGuessed) notes.push(`"$" read as ${d.currency}; change it if that is wrong`);
    const cat = matchBrand(d.brand, index);
    const key = `${slugOf(d.brand)}|${d.date ?? ""}|${normTitle(d.videoTitle).slice(0, 60)}`;
    if (keys.has(key)) {
      warnings.push(`${d.brand}${d.date ? ` on ${d.date}` : ""} appears twice; the first row was kept.`);
      continue;
    }
    keys.add(key);
    const hasResults = [d.clicks, d.sales, d.leads, d.trials, d.installs, d.approved, d.codeUses, d.revenueMinor, d.commissionsMinor].some((v) => v != null);
    out.push({
      key,
      brand: cat?.name ?? d.brand,
      catalogBrandId: cat?.id ?? null,
      vertical: cat?.vertical ?? null,
      date: d.date,
      videoTitle: d.videoTitle,
      videoUrl: d.videoUrl,
      placement: d.placement,
      feeMinor: d.feeMinor,
      currency: d.currency,
      currencyGuessed: d.currencyGuessed,
      commissionPct: d.commissionPct,
      views: d.views,
      clicks: d.clicks,
      sales: d.sales,
      leads: d.leads,
      trials: d.trials,
      installs: d.installs,
      approved: d.approved,
      refunds: d.refunds,
      pending: d.pending,
      codeUses: d.codeUses,
      revenueMinor: d.revenueMinor,
      commissionsMinor: d.commissionsMinor,
      family,
      attribution,
      maturity,
      hasResults,
      origin: d.origin,
      needsReview: d.origin !== "table",
      sources: d.sources,
      notes,
    });
  }
  out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.brand.localeCompare(b.brand));

  return { videos, geography, age, gender, deals: out, profile: suggestProfile(videos, input.asOf), datasets, warnings };
}

function looseDeal(list: Array<ResultEvent & { fromReport: boolean }>, currency: string | null): Working {
  const dates = list.map((e) => e.date).filter((x): x is string => !!x).sort();
  const first = list[0]!;
  return {
    ...sumMetrics(list),
    brand: first.brand,
    date: dates[0] ?? null,
    videoTitle: null,
    videoUrl: null,
    placement: null,
    feeMinor: null,
    currency: list.find((e) => e.currency)?.currency ?? currency,
    currencyGuessed: false,
    commissionPct: null,
    derived: [],
    source: first.source,
    origin: "table",
    sources: [...new Set(list.map((e) => e.source))],
    notes: [
      list.length === 1 ? "from one result row with no matching deal row" : `built from ${list.length} result rows${dates.length ? ` dated ${dates[0]!.slice(0, 10)} to ${dates[dates.length - 1]!.slice(0, 10)}` : ""}; no matching deal row`,
      ...new Set(list.flatMap((e) => e.derived)),
    ],
    fromReport: true,
  };
}

export function suggestProfile(videos: VideoRecord[], asOf: string): SuggestedProfile {
  const views = videos.map((v) => v.views).filter((v): v is number => v != null);
  const asOfMs = Date.parse(asOf);
  const lastYear = videos.filter((v) => v.publishedAt && asOfMs - Date.parse(v.publishedAt) <= 365 * DAY && Date.parse(v.publishedAt) <= asOfMs);
  const dated = lastYear.map((v) => v.publishedAt!).sort();
  let uploadsPerMonth: number | null = null;
  if (dated.length >= 2) {
    const months = Math.max(1, dayDiff(dated[0]!, asOf) / 30.44);
    uploadsPerMonth = Math.round((dated.length / months) * 10) / 10;
  }
  const profile = videos.length ? classifyChannel(videos.slice(0, 200).map((v) => ({ title: v.title, description: v.description ?? undefined, durationSeconds: v.durationSeconds }))) : null;
  const top = profile?.nicheDistribution[0];
  return { videosWithViews: views.length, medianViews: median(views), uploadsPerMonth, primaryNiche: top?.niche ?? null, nicheShare: top ? Math.round(top.share * 100) / 100 : null };
}
