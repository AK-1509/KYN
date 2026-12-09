import type { Forecast, RankingChange } from "@kyn/intelligence";
import { useQuery } from "@tanstack/react-query";
import { useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";

export type AttributionMethod = "affiliate_link" | "promo_code" | "link_and_code" | "brand_reported" | "other";
export type Maturity = "in_progress" | "mature";

export const ATTRIBUTION_LABELS: Record<AttributionMethod, string> = {
  affiliate_link: "Affiliate link",
  promo_code: "Promo code",
  link_and_code: "Link and code",
  brand_reported: "Reported by the brand",
  other: "Other",
};
export const SOURCE_LABELS: Record<string, string> = {
  manual: "Entered manually",
  csv_import: "CSV import",
  affiliate_report: "Affiliate report",
  youtube_analytics: "YouTube Analytics",
};

export interface CampaignMetrics {
  hits: number | null;
  clicks: number | null;
  leads: number | null;
  sales: number | null;
  approved: number | null;
  refunds: number | null;
  performanceEarningsMinor: number | null;
  guaranteedMinor: number;
  costsMinor: number;
  grossMinor: number | null;
  netMinor: number | null;
  ctr: number | null;
  cvr: number | null;
  approvalRate: number | null;
  epcMinor: number | null;
  epmMinor: number | null;
  maturity: Maturity;
  observedAt: string;
  currency: string;
}

export interface Campaign {
  id: string;
  creatorId: string;
  opportunityId: string | null;
  sponsorId: string;
  programId: string | null;
  name: string;
  product: string | null;
  funnelType: string;
  placement: string;
  contentUrl: string | null;
  publishedAt: string | null;
  measurementWindowDays: number;
  guaranteedFeeMinor: number;
  commissionPct: number | null;
  payoutPerConversionMinor: number | null;
  campaignCostsMinor: number;
  currency: string;
  originalForecastId: string | null;
  status: "active" | "completed";
  appliedToForecastsAt: string | null;
  createdAt: string;
}

export interface CampaignListItem extends Campaign {
  brandName: string;
  vertical: string | null;
  metrics: CampaignMetrics | null;
}

export interface Observation {
  id: string;
  campaignId: string;
  observedAt: string;
  hits: number | null;
  qualifiedExposures: number | null;
  outboundClicks: number | null;
  leads: number | null;
  sales: number | null;
  approvedConversions: number | null;
  merchantRevenueMinor: number | null;
  commissionsMinor: number | null;
  refunds: number | null;
  guaranteedCompensationMinor: number | null;
  campaignCostsMinor: number | null;
  attributionMethod: AttributionMethod;
  maturity: Maturity;
  dataSource: string;
  notes: string | null;
  createdAt: string;
}

export interface ComparisonRow {
  key: "hits" | "clicks" | "approved" | "net";
  label: string;
  forecast: number | null;
  actual: number | null;
  money?: boolean;
}

export interface CampaignDetail {
  campaign: Campaign;
  sponsor: { id: string; brandName: string; isFictional: boolean; website: string | null } | null;
  observations: Observation[];
  metrics: CampaignMetrics | null;
  originalForecast: { id: string; createdAt: string; modelVersion: string; label: string | null; result: Forecast } | null;
  comparison: ComparisonRow[];
}

export interface Recalibration {
  changes: RankingChange[];
  updated: number;
}
export interface ObservationResponse {
  id: string;
  recalibration: Recalibration | null;
  note: string;
}

export interface CampaignSummary {
  totals: {
    campaigns: number;
    active: number;
    completed: number;
    hits: number;
    clicks: number;
    leads: number;
    sales: number;
    approved: number;
    earningsByCurrency: Array<{ currency: string; amountMinor: number }>;
  };
}

export function useCampaigns(creatorId: string | undefined) {
  const key = useKey("campaigns", "list", creatorId);
  return useQuery({ queryKey: key, queryFn: () => api.get<{ campaigns: CampaignListItem[] }>(`/campaigns${qs({ creatorId })}`), enabled: !!creatorId });
}

export function useCampaign(id: string | undefined) {
  const key = useKey("campaigns", "detail", id);
  return useQuery({ queryKey: key, queryFn: () => api.get<CampaignDetail>(`/campaigns/${id}`), enabled: !!id });
}

/** Relative difference of actual vs forecast, or null when not comparable. */
export function delta(forecast: number | null | undefined, actual: number | null | undefined): number | null {
  if (forecast == null || actual == null || forecast === 0) return null;
  return (actual - forecast) / Math.abs(forecast);
}

export function signedPct(d: number | null): string {
  if (d == null || !Number.isFinite(d)) return "—";
  const v = Math.round(d * 100);
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}%`;
}

/** Converts a YYYY-MM-DD date input to an ISO timestamp at noon UTC (avoids timezone day-shifts). */
export function dateInputToIso(s: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00.000Z` : null;
}
export function isoToDateInput(s: string | null | undefined): string {
  return s ? s.slice(0, 10) : "";
}
