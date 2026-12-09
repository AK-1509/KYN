import { CONVERSION_FAMILIES, CONVERSION_FAMILY_LABELS, EVIDENCE_RANK, type ConversionFamily } from "@kyn/shared";
import type { SponsorSummary } from "@/lib/types";

export const SORT_KEYS = ["brand", "status", "conversions", "earnings", "evidence", "forecast"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";

export const SORT_LABELS: Record<SortKey, string> = {
  brand: "Brand name",
  status: "Program status",
  conversions: "Expected conversions",
  earnings: "Expected earnings",
  evidence: "Evidence strength",
  forecast: "Forecast status",
};

/** Direction a column sorts in when first clicked. */
export const DEFAULT_DIR: Record<SortKey, SortDir> = { brand: "asc", status: "asc", conversions: "desc", earnings: "desc", evidence: "asc", forecast: "asc" };

const STATUS_ORDER: Record<string, number> = { verified_open: 0, historical: 1, prospective: 2, unavailable: 3 };
const FORECAST_ORDER: Record<string, number> = { forecast: 0, scenario: 1, needs_more_data: 2 };

export interface ResultGroup {
  key: string;
  family: ConversionFamily | null;
  title: string | null;
  description?: string;
  rows: SponsorSummary[];
  /** Rows in the full group when `rows` is a page of it. */
  total?: number;
}

/** Compare with nulls always last, whatever the direction. */
function byNullable(a: number | null | undefined, b: number | null | undefined, dir: SortDir) {
  const an = a == null || !Number.isFinite(a);
  const bn = b == null || !Number.isFinite(b);
  if (an && bn) return 0;
  if (an) return 1;
  if (bn) return -1;
  return dir === "asc" ? a! - b! : b! - a!;
}

function compare(key: SortKey, dir: SortDir, a: SponsorSummary, b: SponsorSummary): number {
  const flip = dir === "asc" ? 1 : -1;
  let r = 0;
  switch (key) {
    case "brand":
      r = flip * a.brandName.localeCompare(b.brandName);
      break;
    case "status":
      r = flip * ((STATUS_ORDER[a.programStatus] ?? 9) - (STATUS_ORDER[b.programStatus] ?? 9));
      break;
    case "conversions":
      r = byNullable(a.forecast?.expectedApproved, b.forecast?.expectedApproved, dir);
      break;
    case "earnings":
      r = byNullable(a.forecast?.netEarningsMinor, b.forecast?.netEarningsMinor, dir);
      break;
    case "evidence":
      r = byNullable(a.forecast ? EVIDENCE_RANK[a.forecast.weakestEvidence] : null, b.forecast ? EVIDENCE_RANK[b.forecast.weakestEvidence] : null, dir);
      break;
    case "forecast":
      r = byNullable(a.forecast ? FORECAST_ORDER[a.forecast.status] : null, b.forecast ? FORECAST_ORDER[b.forecast.status] : null, dir);
      break;
  }
  return r || a.brandName.localeCompare(b.brandName);
}

const rankable = (s: SponsorSummary) => !!s.forecast && s.forecast.status !== "needs_more_data" && s.forecast.expectedApproved != null;

/**
 * Sort results. Expected conversions are only ranked inside one conversion family (a sale, a
 * subscription, a lead and an install are different events), so that sort returns one group per
 * family plus a group for sponsors without a usable forecast. Other sorts return a single group.
 */
export function sortSponsors(rows: SponsorSummary[], key: SortKey, dir: SortDir): ResultGroup[] {
  if (key !== "conversions") return [{ key: "all", family: null, title: null, rows: [...rows].sort((a, b) => compare(key, dir, a, b)) }];
  const groups: ResultGroup[] = [];
  for (const f of CONVERSION_FAMILIES) {
    const list = rows.filter((s) => rankable(s) && s.forecast!.family === f).sort((a, b) => compare(key, dir, a, b));
    if (list.length) groups.push({ key: f, family: f, title: CONVERSION_FAMILY_LABELS[f].title, description: `Ranked by expected ${CONVERSION_FAMILY_LABELS[f].plural}`, rows: list });
  }
  const rest = rows.filter((s) => !rankable(s)).sort((a, b) => a.brandName.localeCompare(b.brandName));
  if (rest.length) groups.push({ key: "needs", family: null, title: "Needs more data", description: "No defensible conversion estimate yet, so these aren't ranked", rows: rest });
  return groups;
}
