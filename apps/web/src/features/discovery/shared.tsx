import { useMutation } from "@tanstack/react-query";
import { COMPENSATION_LABELS, CONTACT_TYPE_LABELS, CONTENT_NICHES, INDUSTRY_LABELS, verticalLabel, type CompensationModel, type ContactType, type Industry } from "@kyn/shared";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { Forecast, SponsorSummary } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* API shapes (mirrors apps/api/src/routes/sponsors.ts & forecasts.ts) */
/* ------------------------------------------------------------------ */

export interface ProgramRecord {
  id: string;
  sponsorId: string;
  name: string;
  programType: string;
  status: string;
  network: string | null;
  programUrl: string | null;
  applicationUrl: string | null;
  compensationModels: string[];
  commissionRatePct: number | null;
  commissionRateMaxPct: number | null;
  payoutPerConversionMinor: number | null;
  currency: string | null;
  cookieDays: number | null;
  conversionEvent: string | null;
  termsExcerpt: string | null;
  termsSourceUrl: string | null;
  isFictional: boolean;
  verifiedAt: string | null;
}

export interface ProductRecord {
  id: string;
  sponsorId: string;
  name: string;
  vertical: string;
  priceMinMinor: number | null;
  priceMaxMinor: number | null;
  currency: string | null;
  sourceUrl: string | null;
}

export interface ContactRecord {
  id: string;
  sponsorId: string;
  ownerUserId: string | null;
  type: string;
  value: string;
  sourceUrl: string | null;
  verifiedAt: string | null;
}

export interface SourceRecord {
  id: string;
  sponsorId: string;
  url: string;
  title: string | null;
  kind: string | null;
  accessedAt: string | null;
}

export interface SponsorDetailPayload {
  sponsor: SponsorSummary & { notes: string | null };
  programs: ProgramRecord[];
  products: ProductRecord[];
  contacts: ContactRecord[];
  sources: SourceRecord[];
}

export interface ContactsPayload {
  contacts: ContactRecord[];
  applicationLinks: Array<{ type: string; value: string; sourceUrl: string | null; program: string }>;
  policy: string;
}

export interface ComparePayload {
  results: Array<{ sponsorId: string; brandName: string; forecast: Forecast }>;
  comparableEvents: boolean;
  note: string | null;
}

export interface RecommendPayload {
  sponsors: SponsorSummary[];
  basis: { niches: string[]; verticals: string[] };
  note: string;
}

export interface ExtractedMetadata {
  url: string;
  finalUrl: string;
  title: string | null;
  description: string | null;
  siteName: string | null;
  brandGuess: string | null;
  commissionMentions: string[];
  cookieMentions: string[];
  emails: string[];
  note: string;
}

/* ------------------------------------------------------------------ */
/* Labels                                                             */
/* ------------------------------------------------------------------ */

export const PROGRAM_TYPE_LABELS: Record<string, string> = {
  affiliate: "Affiliate",
  creator_partnership: "Creator partnership",
  sponsorship: "Sponsorship",
  ambassador: "Ambassador",
  referral: "Referral",
};

export const CONVERSION_EVENT_LABELS: Record<string, string> = {
  purchase: "Purchase",
  lead: "Lead",
  trial: "Trial or signup",
  paid_subscription: "Paid subscription",
  install: "App install",
  registration: "Registration",
};

export const VERIFICATION_METHOD_LABELS: Record<string, string> = {
  fetched_official_page: "Checked against the official program page",
  fetched_network_listing: "Checked against the affiliate network listing",
  search_result_only: "Seen in search results only; not confirmed on an official page",
  user_submitted: "Added by you; not verified by KYN",
};

export const MARKET_LABELS: Record<string, string> = {
  US: "United States",
  CA: "Canada",
  GB: "United Kingdom",
  AU: "Australia",
  NZ: "New Zealand",
  IE: "Ireland",
  DE: "Germany",
  FR: "France",
  ES: "Spain",
  IT: "Italy",
};

export const programTypeLabel = (t: string | null | undefined) => (t ? (PROGRAM_TYPE_LABELS[t] ?? humanize(t)) : "—");
export const conversionEventLabel = (e: string | null | undefined) => (e ? (CONVERSION_EVENT_LABELS[e] ?? humanize(e)) : "—");
export const compensationLabel = (m: string) => COMPENSATION_LABELS[m as CompensationModel] ?? humanize(m);
export const contactTypeLabel = (t: string) => CONTACT_TYPE_LABELS[t as ContactType] ?? humanize(t);
export const industryLabel = (i: string | null | undefined) => (i ? (INDUSTRY_LABELS[i as Industry] ?? humanize(i)) : null);
export const nicheLabel = (n: string) => (n in CONTENT_NICHES ? CONTENT_NICHES[n as keyof typeof CONTENT_NICHES].label : humanize(n));
export const verticalsText = (v: string[]) => v.map(verticalLabel).join(", ");

export function humanize(s: string) {
  return s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function hostOf(url: string | null | undefined) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Scenario ranges built without a supported empirical range are labeled hypothetical by the engine. */
export function scenariosAreHypothetical(f: Pick<Forecast, "scenarios">) {
  return f.scenarios.method.some((m) => /hypothetical/i.test(m));
}

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                    */
/* ------------------------------------------------------------------ */

const AVATAR_TONES = ["bg-lavender-soft text-primary", "bg-coral-soft/70 text-coral-ink", "bg-mint-soft text-positive", "bg-sky-soft text-[#2e5a85]"];

/** Monogram tile for a brand. Deterministic tone so a brand keeps its color everywhere. */
export function BrandAvatar({ name, size = "md", className }: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const initials = name
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center font-semibold",
        AVATAR_TONES[h % AVATAR_TONES.length],
        size === "sm" && "size-7 rounded-md text-[11px]",
        size === "md" && "size-8 rounded-input text-micro",
        size === "lg" && "size-12 rounded-[10px] text-lead",
        className,
      )}
    >
      {initials || "?"}
    </span>
  );
}

/** Native checkbox styled to the system: keyboard and screen-reader friendly by default. */
export function SelectBox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => onChange(e.target.checked)}
      onClick={(e) => e.stopPropagation()}
      className="size-4 cursor-pointer rounded border-line accent-primary disabled:cursor-not-allowed disabled:opacity-40"
    />
  );
}

/** Sortable column header button; pair with aria-sort on the <th>. */
export function SortHeader({ active, dir, onClick, children, align = "left" }: { active: boolean; dir: "asc" | "desc"; onClick: () => void; children: ReactNode; align?: "left" | "right" }) {
  const Icon = !active ? ChevronsUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("inline-flex items-center gap-1 rounded-sm font-medium transition-colors hover-fine:hover:text-ink", active ? "text-ink" : "text-ink-2", align === "right" && "flex-row-reverse")}
    >
      {children}
      <Icon className={cn("size-3.5 shrink-0", active ? "text-primary" : "text-ink-3")} aria-hidden />
    </button>
  );
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cn("text-primary underline-offset-4 hover:underline", className)} onClick={(e) => e.stopPropagation()}>
      {children}
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Mutations                                                          */
/* ------------------------------------------------------------------ */

/** Creates (or reopens) an outreach opportunity and navigates to it. */
export function useStartOutreach(creatorId: string | undefined) {
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: { sponsorId: string; programId?: string | null; brandName?: string }) =>
      api.post<{ opportunity: { id: string }; existed?: boolean }>("/outreach/opportunities", { creatorId, sponsorId: v.sponsorId, programId: v.programId ?? null }),
    onSuccess: (r, v) => {
      if (r.existed) toast(`You already have outreach with ${v.brandName ?? "this sponsor"}. Opening it.`);
      invalidate("outreach");
      invalidate("hitlist");
      invalidate("overview");
      navigate(`/app/outreach/${r.opportunity.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}
