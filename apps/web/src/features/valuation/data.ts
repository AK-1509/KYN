import type { CreatorContext, Forecast } from "@kyn/intelligence";
import type { Assumptions } from "@kyn/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import type { SponsorSummary } from "@/lib/types";

export type Overrides = Partial<Assumptions>;

/** Settings that change which evidence applies, so the evidence-based defaults are computed with them. */
export const SETTING_KEYS = ["placement", "windowDays", "currency", "priorStrength", "recurringMonths", "guaranteedFeeMinor", "campaignCostsMinor"] as const;

export function settingsOnly(o: Overrides): Overrides {
  const out: Record<string, unknown> = {};
  for (const k of SETTING_KEYS) if (o[k] !== undefined) out[k] = o[k];
  return out as Overrides;
}

export function useEstimate(creatorId: string | undefined, sponsorId: string | undefined, assumptions: Overrides) {
  const key = useKey("forecast-estimate", creatorId, sponsorId, assumptions);
  return useQuery({
    queryKey: key,
    queryFn: () => api.post<{ forecast: Forecast }>("/forecasts/estimate", { creatorId, sponsorId, assumptions }),
    enabled: !!creatorId && !!sponsorId,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useSponsor(sponsorId: string | undefined) {
  const key = useKey("sponsors", "detail", sponsorId);
  return useQuery({
    queryKey: key,
    queryFn: () => api.get<{ sponsor: SponsorSummary; programs: Array<{ id: string; name: string; compensationModels: string[]; isFictional: boolean }> }>(`/sponsors/${sponsorId}`),
    enabled: !!sponsorId,
    staleTime: 60_000,
  });
}

export interface ForecastContextPayload {
  creator: CreatorContext;
  sponsor: { row: { id: string; brandName: string; productVerticals: string[] } } | null;
}

/** Creator videos for the Monte Carlo hits bootstrap. */
export function useForecastContext(creatorId: string | undefined, sponsorId: string | undefined) {
  const key = useKey("forecast-context", creatorId, sponsorId);
  return useQuery({
    queryKey: key,
    queryFn: () => api.get<ForecastContextPayload>(`/forecasts/context${qs({ creatorId, sponsorId })}`),
    enabled: !!creatorId && !!sponsorId,
    staleTime: 5 * 60_000,
  });
}

export interface SavedForecastRow {
  id: string;
  sponsorId: string;
  label: string | null;
  createdAt: string;
  expectedApproved: number | null;
  netEarningsMinor: number | null;
  currency: string;
  status: Forecast["status"];
  family: Forecast["family"];
}

export function useSavedForecasts(creatorId: string | undefined, sponsorId?: string) {
  const key = useKey("forecasts", "saved", creatorId, sponsorId ?? "all");
  return useQuery({
    queryKey: key,
    queryFn: () => api.get<{ forecasts: SavedForecastRow[] }>(`/forecasts${qs({ creatorId, sponsorId })}`),
    enabled: !!creatorId,
  });
}

export interface SnapshotPayload {
  snapshot: { id: string; sponsorId: string; label: string | null; createdAt: string; assumptions: Record<string, unknown>; result: Forecast; brandName: string | null };
}

export function useSnapshot(id: string | null) {
  const key = useKey("forecasts", "snapshot", id);
  return useQuery({ queryKey: key, queryFn: () => api.get<SnapshotPayload>(`/forecasts/${id}`), enabled: !!id, staleTime: Infinity });
}

/** Keys a restored snapshot may set as explicit overrides. */
const NULLABLE_KEYS = ["expectedHits", "eligibleExposure", "ctr", "cvr", "secondaryCvr", "approvalRate", "averageOrderValueMinor", "commissionPct", "payoutPerConversionMinor", "monthlyRetention"] as const;
const SCHEMA_DEFAULTS: Overrides = { placement: "integration", windowDays: 30, guaranteedFeeMinor: 0, campaignCostsMinor: 0, recurringMonths: 1, currency: "USD", priorStrength: 200 };

/** Turns a saved snapshot's full assumptions back into the explicit overrides it was built from. */
export function overridesFromSnapshot(a: Record<string, unknown>): Overrides {
  const out: Record<string, unknown> = {};
  for (const k of NULLABLE_KEYS) if (a[k] != null) out[k] = a[k];
  for (const k of SETTING_KEYS) if (a[k] != null && a[k] !== SCHEMA_DEFAULTS[k]) out[k] = a[k];
  return out as Overrides;
}
