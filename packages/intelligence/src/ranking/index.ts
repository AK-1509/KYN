/**
 * Sponsor hitlist ranking (spec §14). Opportunities are ranked only against others with the
 * same payable conversion family; forecasts lacking a defensible rate go to "Needs more data".
 */
import { CONVERSION_FAMILIES, EVIDENCE_RANK, type ConversionFamily } from "@kyn/shared";
import type { Forecast } from "../types";

export type HitlistSort = "expected_sales" | "expected_earnings" | "conservative_earnings" | "epm" | "evidence" | "accessibility" | "recently_verified";

export interface RankableItem {
  sponsorId: string;
  brandName: string;
  forecast: Forecast;
  programStatus?: string | null;
  verifiedAt?: string | null;
}

export interface RankedItem<T extends RankableItem = RankableItem> {
  item: T;
  rank: number | null;
  group: ConversionFamily | "needs_more_data";
}

const ACCESS_ORDER: Record<string, number> = { verified_open: 0, prospective: 1, historical: 2, unavailable: 3 };

function cmpNullableDesc(a: number | null | undefined, b: number | null | undefined): number {
  const av = a ?? Number.NEGATIVE_INFINITY;
  const bv = b ?? Number.NEGATIVE_INFINITY;
  return bv - av;
}

export function compareItems(sort: HitlistSort, a: RankableItem, b: RankableItem): number {
  const fa = a.forecast;
  const fb = b.forecast;
  const bySales = cmpNullableDesc(fa.expectedApproved, fb.expectedApproved);
  const byEarn = cmpNullableDesc(fa.netEarningsMinor, fb.netEarningsMinor);
  let primary = 0;
  switch (sort) {
    case "expected_sales":
      primary = bySales || byEarn;
      break;
    case "expected_earnings":
      primary = byEarn || bySales;
      break;
    case "conservative_earnings":
      primary = cmpNullableDesc(fa.scenarios.conservative?.netMinor, fb.scenarios.conservative?.netMinor) || byEarn;
      break;
    case "epm":
      primary = cmpNullableDesc(fa.epmMinor, fb.epmMinor) || byEarn;
      break;
    case "evidence":
      primary = EVIDENCE_RANK[fa.weakestEvidence] - EVIDENCE_RANK[fb.weakestEvidence] || bySales;
      break;
    case "accessibility":
      primary = (ACCESS_ORDER[a.programStatus ?? ""] ?? 9) - (ACCESS_ORDER[b.programStatus ?? ""] ?? 9) || bySales;
      break;
    case "recently_verified":
      primary = (b.verifiedAt ?? "").localeCompare(a.verifiedAt ?? "") || bySales;
      break;
  }
  return primary || a.brandName.localeCompare(b.brandName);
}

export function rankHitlist<T extends RankableItem>(items: T[], sort: HitlistSort = "expected_sales"): {
  groups: Record<ConversionFamily, RankedItem<T>[]>;
  needsMoreData: RankedItem<T>[];
} {
  const groups = Object.fromEntries(CONVERSION_FAMILIES.map((f) => [f, [] as RankedItem<T>[]])) as Record<ConversionFamily, RankedItem<T>[]>;
  const needsMoreData: RankedItem<T>[] = [];
  for (const it of items) {
    if (it.forecast.status === "needs_more_data" || it.forecast.expectedApproved == null) needsMoreData.push({ item: it, rank: null, group: "needs_more_data" });
    else groups[it.forecast.family].push({ item: it, rank: null, group: it.forecast.family });
  }
  for (const f of CONVERSION_FAMILIES) {
    groups[f].sort((x, y) => compareItems(sort, x.item, y.item));
    groups[f].forEach((r, i) => (r.rank = i + 1));
  }
  needsMoreData.sort((x, y) => x.item.brandName.localeCompare(y.item.brandName));
  return { groups, needsMoreData };
}

export interface RankingChange {
  sponsorId: string;
  brandName: string;
  family: ConversionFamily;
  previousRank: number | null;
  newRank: number | null;
  previousApproved: number | null;
  newApproved: number | null;
  reasons: string[];
}

/** Explains material ranking changes between two forecast sets (spec §18 feedback loop). */
export function explainRankingChanges<T extends RankableItem>(before: T[], after: T[], sort: HitlistSort = "expected_sales"): RankingChange[] {
  const rb = rankHitlist(before, sort);
  const ra = rankHitlist(after, sort);
  const rankOf = (r: ReturnType<typeof rankHitlist<T>>, id: string) => {
    for (const f of CONVERSION_FAMILIES) {
      const hit = r.groups[f].find((x) => x.item.sponsorId === id);
      if (hit) return hit;
    }
    return null;
  };
  const changes: RankingChange[] = [];
  for (const a of after) {
    const b = before.find((x) => x.sponsorId === a.sponsorId);
    const pr = rankOf(rb, a.sponsorId);
    const nr = rankOf(ra, a.sponsorId);
    const prevApproved = b?.forecast.expectedApproved ?? null;
    const newApproved = a.forecast.expectedApproved;
    const rel = prevApproved && newApproved != null ? Math.abs(newApproved - prevApproved) / prevApproved : 0;
    if ((pr?.rank ?? null) === (nr?.rank ?? null) && rel < 0.1) continue;
    const reasons: string[] = [];
    if (b) {
      for (const s of a.forecast.stages) {
        const old = b.forecast.stages.find((x) => x.key === s.key);
        if (!old) continue;
        if (old.evidence !== s.evidence || (old.rate != null && s.rate != null && Math.abs(old.rate - s.rate) / Math.max(old.rate, 1e-9) > 0.05)) {
          const fmt = (r: number | null) => (r == null ? "unavailable" : `${(r * 100).toFixed(2)}%`);
          if (s.rate != null || old.rate != null)
            reasons.push(`${s.label}: ${fmt(old.rate)} (${old.source.label}) → ${fmt(s.rate)} (${s.source.label})`);
        }
      }
    }
    if (reasons.length === 0) reasons.push("Relative position changed because other sponsors' forecasts were updated.");
    changes.push({
      sponsorId: a.sponsorId,
      brandName: a.brandName,
      family: a.forecast.family,
      previousRank: pr?.rank ?? null,
      newRank: nr?.rank ?? null,
      previousApproved: prevApproved,
      newApproved,
      reasons,
    });
  }
  return changes;
}
