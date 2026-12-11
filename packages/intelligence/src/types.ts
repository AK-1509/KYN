import type {
  Assumptions,
  CompensationModel,
  ConversionEvent,
  ConversionFamily,
  ContentFormat,
  EvidenceLabel,
  FunnelType,
  ProgramStatus,
} from "@kyn/shared";
import type { FunnelStage } from "./benchmarks";

export const ENGINE_VERSION = "kyn-funnel-1.0.0";

export interface CreatorVideo {
  id?: string;
  title: string;
  views: number | null;
  publishedAt: string | null;
  format?: ContentFormat | null;
  niche?: string | null;
  topic?: string | null;
  isSponsored?: boolean;
}

export interface CreatorContext {
  id: string;
  platform: string;
  medianViews: number;
  primaryNiche: string;
  videos: CreatorVideo[];
  /** Share of views by ISO country code (0–1). May include "OTHER". */
  geography: Record<string, number>;
  /** Creator-supplied scenario CTR, used only as a labeled user assumption. */
  scenarioCtr?: number | null;
  /** Snapshot version for traceability. */
  profileVersion?: number;
  /**
   * "new" (Beta): a channel just starting out. Its typed-in median views are the creator's own
   * expectation, not an observed median, so they're labelled as an assumption. Defaults to established.
   */
  stage?: "established" | "new";
}

export interface ProgramContext {
  id: string;
  name: string;
  status: ProgramStatus;
  conversionEvent: ConversionEvent | null;
  compensationModels: CompensationModel[];
  commissionPct: number | null;
  payoutPerConversionMinor: number | null;
  currency: string | null;
  cookieDays: number | null;
  termsSourceUrl: string | null;
  isFictional?: boolean;
}

export interface SponsorContext {
  id: string;
  brandName: string;
  industry: string | null;
  vertical: string;
  targetMarkets: string[];
  program: ProgramContext | null;
  priceMinMinor: number | null;
  priceMaxMinor: number | null;
  priceCurrency: string | null;
  priceSourceUrl?: string | null;
  isFictional?: boolean;
  /** Fictional per-sponsor fallback assumptions (demo workspace only). */
  fallbackAssumptions?: Partial<Pick<Assumptions, "ctr" | "cvr" | "approvalRate" | "secondaryCvr">> & { label?: string };
  catalogVersion?: string;
}

/** A mature, attributed campaign result belonging to the same creator. */
export interface CreatorOutcome {
  campaignId: string;
  sponsorId: string;
  vertical: string;
  placement?: string | null;
  family: ConversionFamily;
  hits: number | null;
  clicks: number | null;
  /** First post-click event: purchases, leads, trials or installs. */
  conversions: number | null;
  /** Second-stage event (paid subscriptions / qualified installs) when applicable. */
  secondaryConversions?: number | null;
  approved: number | null;
  mature: boolean;
}

export interface StageSource {
  kind: "benchmark" | "creator_campaigns" | "creator_profile" | "program_terms" | "assumption" | "listed_price" | "none";
  label: string;
  url?: string | null;
  benchmarkId?: string;
  campaignIds?: string[];
  numerator?: number | null;
  denominator?: number | null;
  definition?: string;
  license?: string | null;
}

export interface StageResult {
  key: StageKey;
  label: string;
  /** Rate applied at this transition (null for the hits stage or when unavailable). */
  rate: number | null;
  /** Events reaching this stage. */
  count: number | null;
  evidence: EvidenceLabel;
  source: StageSource;
  /** Bayesian personalisation detail when creator data updated the prior. */
  bayes?: { p0: number; m: number; k: number; n: number; posterior: number; priorEvidence: EvidenceLabel; priorLabel: string } | null;
  /** Supported range for sensitivity (empirical only). */
  range?: { low: number; high: number; basis: string } | null;
  assumptions: string[];
  limitations: string[];
}

export type StageKey =
  | "hits"
  | "qualified"
  | "clicks"
  | "conversions"
  | "secondary"
  | "approved";

export interface ScenarioResult {
  approved: number;
  grossMinor: number | null;
  netMinor: number | null;
}

export interface Forecast {
  engineVersion: string;
  sponsorId: string;
  programId: string | null;
  family: ConversionFamily;
  funnelType: FunnelType;
  conversionEvent: ConversionEvent;
  payableEventLabel: string;
  currency: string;
  stages: StageResult[];
  expectedHits: number;
  qualifiedExposures: number;
  expectedClicks: number | null;
  expectedConversions: number | null;
  expectedApproved: number | null;
  aovMinor: number | null;
  payoutPerConversionMinor: number | null;
  payoutEvidence: EvidenceLabel;
  payoutSource: StageSource;
  guaranteedFeeMinor: number;
  campaignCostsMinor: number;
  grossEarningsMinor: number | null;
  netEarningsMinor: number | null;
  epcMinor: number | null;
  epmMinor: number | null;
  breakEvenConversions: number | null;
  requiredCtr: number | null;
  requiredCvr: number | null;
  scenarios: { conservative: ScenarioResult | null; expected: ScenarioResult | null; optimistic: ScenarioResult | null; method: string[] };
  status: "forecast" | "scenario" | "needs_more_data";
  earningsStatus: "available" | "conditional" | "unavailable";
  missing: string[];
  limitations: string[];
  weakestEvidence: EvidenceLabel;
  assumptions: Assumptions;
  benchmarkIds: string[];
  inputs: { creatorId: string; profileVersion: number | null; catalogVersion: string | null; windowDays: number };
}

export type StageName = FunnelStage;
