import type { ConversionFamily, EvidenceLabel, PipelineStage } from "@kyn/shared";
import type { Forecast, StageResult } from "@kyn/intelligence";

export type { Forecast, StageResult, EvidenceLabel, ConversionFamily, PipelineStage };

export interface Me {
  user: { id: string; email: string; name: string; isDemo: boolean } | null;
  csrfToken?: string | null;
  creators?: Array<{ id: string; channelName: string; creatorName: string }>;
  mode: "development" | "staging" | "production" | "demo";
  devAuth?: boolean;
  youtubeEnabled?: boolean;
}

export interface ForecastSummary {
  status: Forecast["status"];
  family: ConversionFamily;
  conversionEvent: string;
  payableEventLabel: string;
  expectedHits: number;
  expectedClicks: number | null;
  expectedApproved: number | null;
  netEarningsMinor: number | null;
  conservativeNetMinor: number | null;
  epmMinor: number | null;
  earningsStatus: Forecast["earningsStatus"];
  weakestEvidence: EvidenceLabel;
  currency: string;
  missing: string[];
}

export interface SponsorProgramSummary {
  id: string;
  name: string;
  programType: string;
  network: string | null;
  compensationModels: string[];
  commissionRatePct: number | null;
  commissionRateMaxPct: number | null;
  payoutPerConversionMinor: number | null;
  currency: string | null;
  cookieDays: number | null;
  conversionEvent: string | null;
  isFictional: boolean;
}

export interface SponsorSummary {
  id: string;
  brandName: string;
  website: string | null;
  description: string | null;
  industry: string | null;
  productVerticals: string[];
  targetMarkets: string[];
  isUserSubmitted: boolean;
  isFictional: boolean;
  verifiedAt: string | null;
  verificationMethod: string | null;
  programStatus: string;
  program: SponsorProgramSummary | null;
  programCount: number;
  contactPathway: { type: string; value: string } | null;
  forecast: ForecastSummary | null;
  saved?: boolean;
  notes?: string | null;
}

export interface HitlistItem {
  hitlistId: string;
  sponsorId: string;
  brandName: string;
  programStatus: string;
  verifiedAt: string | null;
  forecast: Forecast;
  forecastId: string;
  forecastCreatedAt: string;
  sponsor: SponsorSummary;
  outreach: { id: string; stage: PipelineStage } | null;
  savedAt: string;
  rank: number;
  group: string;
}

export interface HitlistPayload {
  sort: string;
  total: number;
  groups: Record<ConversionFamily, HitlistItem[]>;
  needsMoreData: HitlistItem[];
  stats: { saved: number; contacted: number; withForecast: number; scenarioBased: number };
}

export interface Creator {
  id: string;
  userId: string;
  creatorName: string;
  channelName: string;
  platform: string;
  channelUrl: string | null;
  subscribers: number | null;
  medianViews: number;
  uploadsPerMonth: number | null;
  primaryNiche: string;
  secondaryNiches: string[];
  scenarioCtr: number | null;
  avatarUrl: string | null;
  campaignAssumptions?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}
