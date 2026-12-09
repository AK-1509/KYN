/**
 * Outreach data layer: response shapes from apps/api/src/routes/outreach.ts and the query /
 * mutation hooks the outreach pages share.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CONTACT_TYPE_LABELS, PIPELINE_STAGE_LABELS, type ContactType, type ConversionFamily, type PipelineStage, type TemplateKind } from "@kyn/shared";
import { useMemo } from "react";
import { toast } from "sonner";
import { errorMessage, useInvalidate, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import type { Forecast } from "@/lib/types";
import { useSession } from "@/stores/session";

export type TaskStatus = "open" | "done" | "skipped";

export interface OutreachTask {
  id: string;
  opportunityId: string;
  userId: string;
  kind: "follow_up_1" | "follow_up_2" | "custom" | string;
  dueDate: string;
  status: TaskStatus;
  note: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface TaskWithContext extends OutreachTask {
  brandName: string;
  stage: PipelineStage;
  bucket: "overdue" | "today" | "upcoming";
}

export interface OpportunityRow {
  id: string;
  userId: string;
  creatorId: string;
  sponsorId: string;
  programId: string | null;
  stage: PipelineStage;
  forecastId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactUrl: string | null;
  contactProvenance: string | null;
  contactVerifiedAt: string | null;
  proposedTerms: string | null;
  agreedTerms: string | null;
  agreedGuaranteedFeeMinor: number | null;
  agreedCommissionPct: number | null;
  agreedPayoutMinor: number | null;
  agreedCurrency: string | null;
  optedOut: boolean;
  followUpsSent: number;
  lastContactedAt: string | null;
  closedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OpportunityListItem extends OpportunityRow {
  brandName: string;
  industry: string | null;
  productVerticals: string[];
  nextTask: OutreachTask | null;
  forecast: { id: string; expectedApproved: number | null; netEarningsMinor: number | null; currency: string; family: ConversionFamily; status: Forecast["status"] } | null;
}

export interface OutreachMessage {
  id: string;
  opportunityId: string;
  direction: "outbound" | "inbound";
  kind: TemplateKind | null;
  subject: string;
  body: string;
  status: "draft" | "sent" | "received";
  channel: string;
  sentAt: string | null;
  createdAt: string;
}

export interface OutreachNote {
  id: string;
  body: string;
  createdAt: string;
}

export interface SponsorContact {
  id: string;
  sponsorId: string;
  type: string;
  value: string;
  sourceUrl: string | null;
  verifiedAt: string | null;
}

export interface SponsorRow {
  id: string;
  brandName: string;
  website: string | null;
  description: string | null;
  industry: string | null;
  productVerticals: string[];
  isFictional: boolean;
  verifiedAt: string | null;
}

export interface ProgramRow {
  id: string;
  name: string;
  applicationUrl: string | null;
  isFictional: boolean;
}

export interface ForecastSnapshot {
  id: string;
  sponsorId: string;
  family: ConversionFamily;
  status: Forecast["status"];
  expectedApproved: number | null;
  netEarningsMinor: number | null;
  currency: string;
  label: string | null;
  createdAt: string;
  result: Forecast;
}

export interface OpportunityDetail {
  opportunity: OpportunityRow;
  sponsor: SponsorRow | null;
  messages: OutreachMessage[];
  tasks: OutreachTask[];
  notes: OutreachNote[];
  contacts: SponsorContact[];
  programs: ProgramRow[];
  forecast: ForecastSnapshot | null;
  campaignId: string | null;
  complianceGuidance: string[];
}

export interface DraftResponse {
  draft: { subject: string; body: string; warnings: string[] };
  issues: Array<{ level: "error" | "warning"; message: string }>;
  mailto: string;
  gmail: string;
}

/* ------------------------------------------------------------------ */
/* Labels                                                             */
/* ------------------------------------------------------------------ */

export const ACTIVE_STAGES: PipelineStage[] = ["contacted", "follow_up_due", "in_discussion", "negotiating"];
export const SECURED_STAGES: PipelineStage[] = ["secured", "campaign_active", "completed"];

export function stageLabel(s: string) {
  return PIPELINE_STAGE_LABELS[s as PipelineStage] ?? s;
}

export const CLOSE_REASONS = [
  { value: "declined", label: "They declined" },
  { value: "no_response", label: "No response" },
  { value: "opted_out", label: "They asked not to be contacted" },
  { value: "not_a_fit", label: "Not a fit for my channel" },
  { value: "other", label: "Other" },
] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number]["value"];

export function closeReasonLabel(r: string | null) {
  return CLOSE_REASONS.find((x) => x.value === r)?.label ?? (r ? r.replace(/_/g, " ") : "");
}

export function taskKindLabel(kind: string) {
  if (kind === "follow_up_1") return "First follow-up";
  if (kind === "follow_up_2") return "Second follow-up";
  return "Follow-up";
}

/**
 * Contact provenance is stored as "<contact type>" or "<contact type> — <source url>", or a plain
 * phrase such as "official application page". Split it into a readable label and an optional link.
 */
export function parseProvenance(p: string | null): { label: string; url: string | null } | null {
  if (!p) return null;
  const [head, url] = p.split(" — ");
  const type = (head ?? "").trim();
  const label = CONTACT_TYPE_LABELS[type as ContactType] ?? type.charAt(0).toUpperCase() + type.slice(1);
  return { label, url: url?.trim() || null };
}

export function contactTypeLabel(t: string) {
  return CONTACT_TYPE_LABELS[t as ContactType] ?? t.replace(/_/g, " ");
}

/* ------------------------------------------------------------------ */
/* Queries                                                            */
/* ------------------------------------------------------------------ */

export function useOpportunities(creatorId: string | undefined) {
  const key = useKey("outreach", "opportunities", creatorId);
  return useQuery({
    queryKey: key,
    queryFn: () => api.get<{ opportunities: OpportunityListItem[] }>(`/outreach/opportunities${qs({ creatorId })}`),
    enabled: !!creatorId,
  });
}

export function useOutreachTasks() {
  const key = useKey("outreach", "tasks");
  return useQuery({ queryKey: key, queryFn: () => api.get<{ today: string; tasks: TaskWithContext[] }>("/outreach/tasks") });
}

export function useOpportunity(id: string | undefined) {
  const key = useKey("outreach", "detail", id);
  return useQuery({ queryKey: key, queryFn: () => api.get<OpportunityDetail>(`/outreach/${id}`), enabled: !!id });
}

/**
 * The opportunities list doesn't carry the sponsor's isFictional flag, so in the demo workspace we
 * read it from the (in-browser) sponsor list. Live catalog sponsors are never fictional.
 */
export function useFictionalSponsorIds() {
  const mode = useSession((s) => s.mode);
  const key = useKey("sponsors", "fictional-ids");
  const q = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ sponsors: Array<{ id: string; isFictional: boolean }> }>(`/sponsors${qs({ limit: 300 })}`),
    enabled: mode === "demo",
    staleTime: 5 * 60_000,
  });
  const data = q.data;
  return useMemo(() => new Set((data?.sponsors ?? []).filter((s) => s.isFictional).map((s) => s.id)), [data]);
}

/** Invalidates every outreach view plus the overview counters. */
export function useInvalidateOutreach() {
  const invalidate = useInvalidate();
  return () => {
    void invalidate("outreach");
    void invalidate("overview");
    void invalidate("hitlist");
  };
}

/** PATCH an opportunity, optimistically updating the board and rolling back on failure. */
export function useMoveStage(creatorId: string | undefined) {
  const qc = useQueryClient();
  const listKey = useKey("outreach", "opportunities", creatorId);
  const refresh = useInvalidateOutreach();
  return useMutation({
    mutationFn: (v: { id: string; stage: PipelineStage; brandName?: string }) => api.patch<{ opportunity: OpportunityRow }>(`/outreach/opportunities/${v.id}`, { stage: v.stage }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: listKey });
      const prev = qc.getQueryData<{ opportunities: OpportunityListItem[] }>(listKey);
      if (prev) qc.setQueryData(listKey, { opportunities: prev.opportunities.map((o) => (o.id === v.id ? { ...o, stage: v.stage } : o)) });
      return { prev };
    },
    onError: (e, v, ctx) => {
      if (ctx?.prev) qc.setQueryData(listKey, ctx.prev);
      toast.error(`Couldn't move ${v.brandName ?? "this opportunity"}: ${errorMessage(e)}`);
    },
    onSuccess: (_r, v) => {
      if (["in_discussion", "negotiating", "secured", "campaign_active", "completed", "declined_closed"].includes(v.stage)) {
        toast.success(`${v.brandName ?? "Opportunity"} moved to ${stageLabel(v.stage)}`, { description: "Open follow-ups for it were closed." });
      }
    },
    onSettled: () => refresh(),
  });
}

export function usePatchTask() {
  const qc = useQueryClient();
  const tasksKey = useKey("outreach", "tasks");
  const refresh = useInvalidateOutreach();
  return useMutation({
    mutationFn: (v: { id: string; status?: TaskStatus; dueDate?: string }) => api.patch<{ ok: true }>(`/outreach/tasks/${v.id}`, { status: v.status, dueDate: v.dueDate }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: tasksKey });
      const prev = qc.getQueryData<{ today: string; tasks: TaskWithContext[] }>(tasksKey);
      if (prev && v.status && v.status !== "open") qc.setQueryData(tasksKey, { ...prev, tasks: prev.tasks.filter((t) => t.id !== v.id) });
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(tasksKey, ctx.prev);
      toast.error(errorMessage(e));
    },
    onSettled: () => refresh(),
  });
}

/** Mutation scoped to one opportunity: toasts, then refreshes the detail view and the pipeline. */
export function useOppMutation<V, R>(fn: (v: V) => Promise<R>, opts: { success?: string | ((r: R, v: V) => string | null); description?: string; onSuccess?: (r: R, v: V) => void } = {}) {
  const refresh = useInvalidateOutreach();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      const msg = typeof opts.success === "function" ? opts.success(r, v) : opts.success;
      if (msg) toast.success(msg, opts.description ? { description: opts.description } : undefined);
      opts.onSuccess?.(r, v);
    },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => refresh(),
  });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric", hour: "numeric", minute: "2-digit" });
}

/** Local calendar date (YYYY-MM-DD) for date inputs. */
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
