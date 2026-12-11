/**
 * Audience & content data layer. Shapes mirror apps/api/src/routes/creators.ts and
 * apps/api/src/integrations/youtube.ts.
 */
import { useQuery } from "@tanstack/react-query";
import { CONTENT_NICHES, TOPIC_LABELS, type CommercialIntent, type ContentFormat } from "@kyn/shared";
import { useKey } from "@/hooks/queries";
import { api } from "@/lib/api";
import type { Creator } from "@/lib/types";

export type Distribution = Record<string, number>;

export interface AudienceSnapshot {
  id: string;
  source: "manual" | "csv_import" | "youtube" | "youtube_link" | string;
  geography: Distribution;
  ageDistribution: Distribution;
  genderDistribution: Distribution;
  importBatchId: string | null;
  capturedAt: string;
}

interface EvidenceTerm {
  term: string;
  field: string;
  weight: number;
}

export interface ContentClassification {
  id: string;
  primaryNiche: string | null;
  secondaryNiche: string | null;
  topic: string | null;
  format: ContentFormat | string;
  commercialIntent: CommercialIntent | string;
  productVerticals: Array<{ label: string; score: number }>;
  explanation: string;
  evidence: { topics?: Array<{ label: string; evidence: EvidenceTerm[] }>; format?: EvidenceTerm[]; intent?: EvidenceTerm[] } | null;
  confidenceNote: string | null;
  isCorrected: boolean;
  classifierVersion: string;
}

export interface ContentItem {
  id: string;
  creatorId: string;
  externalId: string | null;
  title: string;
  description: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  publishedAt: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  isSponsored: boolean;
  source: "manual" | "csv_import" | "youtube" | "youtube_link" | string;
  createdAt: string;
  classification: ContentClassification | null;
}

export interface Connection {
  provider: string;
  status: string;
  lastSyncedAt: string | null;
}

export interface AudiencePayload {
  creator: Creator;
  audience: AudienceSnapshot | null;
  audienceHistory: AudienceSnapshot[];
  content: ContentItem[];
  nicheDistribution: Array<{ niche: string; count: number; share: number }>;
  verticalAffinity: Array<{ vertical: string; score: number }>;
  campaignCount: number;
  connections: Connection[];
}

export function useAudience(creatorId: string | undefined) {
  const key = useKey("audience", creatorId);
  return useQuery({ queryKey: key, queryFn: () => api.get<AudiencePayload>(`/audience/${creatorId}`), enabled: !!creatorId });
}

export function useContent(creatorId: string | undefined) {
  const key = useKey("content", creatorId);
  return useQuery({ queryKey: key, queryFn: () => api.get<{ content: ContentItem[] }>(`/content/${creatorId}`), enabled: !!creatorId });
}

/* ------------------------------------------------------------------ */
/* Labels                                                             */
/* ------------------------------------------------------------------ */

export function nicheLabel(n: string | null | undefined) {
  if (!n) return "Unclassified";
  return (CONTENT_NICHES as Record<string, { label: string }>)[n]?.label ?? n.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function topicLabel(t: string | null | undefined) {
  if (!t) return "No topic";
  return TOPIC_LABELS[t] ?? t.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export const FORMAT_LABELS: Record<string, string> = {
  tutorial: "Tutorial",
  review: "Review",
  comparison: "Comparison",
  vlog: "Vlog",
  listicle: "List",
  entertainment: "Entertainment",
  educational: "Educational",
  short: "Short",
  livestream: "Livestream",
};

export const INTENT_SHORT: Record<string, string> = {
  transactional: "Ready to buy",
  commercial_investigation: "Comparing products",
  informational: "Learning",
  entertainment: "Entertainment",
};

export const SOURCE_LABELS: Record<string, string> = {
  manual: "Entered manually",
  csv_import: "CSV import",
  youtube: "YouTube",
  youtube_link: "YouTube channel link",
};

/** The words in the video that led to the classification (no confidence scores). */
export function matchedTerms(k: ContentClassification | null): string[] {
  if (!k?.evidence) return [];
  const terms = [...(k.evidence.topics?.[0]?.evidence ?? []), ...(k.evidence.format ?? []), ...(k.evidence.intent ?? [])].map((e) => e.term.trim()).filter(Boolean);
  return [...new Set(terms)].slice(0, 4);
}

let regionNames: Intl.DisplayNames | null = null;
export function countryName(code: string) {
  if (!/^[A-Za-z]{2}$/.test(code)) return code;
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
