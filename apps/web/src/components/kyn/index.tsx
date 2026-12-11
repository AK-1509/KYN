import { CONVERSION_FAMILY_LABELS, EVIDENCE_TEXT, PROGRAM_STATUS_LABELS, type ConversionFamily, type EvidenceLabel, type ProgramStatus } from "@kyn/shared";
import { motion, useReducedMotion } from "motion/react";
import { CircleDashed, FlaskConical, Info, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { money, num, pct } from "@/lib/format";
import type { Forecast, StageResult } from "@/lib/types";
import { Badge, Tooltip, type Tone } from "../ui/primitives";

/* ------------------------------------------------------------------ */
/* Brand                                                              */
/* ------------------------------------------------------------------ */

/** Three ascending rounded bars. */
export function BrandMark({ className, animated = false }: { className?: string; animated?: boolean }) {
  const reduce = useReducedMotion();
  const bars = [
    { x: 4, h: 9, fill: "#F29B9B" },
    { x: 12, h: 15, fill: "#B8B5EF" },
    { x: 20, h: 21, fill: "#6254B5" },
  ];
  return (
    <svg viewBox="0 0 28 28" className={cn("size-7", className)} aria-hidden>
      {bars.map((b, i) => (
        <motion.rect
          key={b.x}
          x={b.x}
          width={5.5}
          rx={2.75}
          fill={b.fill}
          initial={animated && !reduce ? { y: 25, height: 0 } : false}
          animate={{ y: 25 - b.h, height: b.h }}
          transition={{ duration: 0.5, delay: 0.08 * i, ease: [0.23, 1, 0.32, 1] }}
        />
      ))}
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <BrandMark />
      {compact ? null : <span className="text-[19px] font-semibold tracking-[-0.03em] text-ink">KYN</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Evidence & status                                                  */
/* ------------------------------------------------------------------ */

const EVIDENCE_TONE: Record<EvidenceLabel, Tone> = {
  creator_observed: "positive",
  merchant_observed: "mint",
  comparable_benchmark: "sky",
  broad_proxy: "neutral",
  user_assumption: "primary",
  unavailable: "caution",
};

const EVIDENCE_HELP: Record<EvidenceLabel, string> = {
  creator_observed: "Measured from your own attributed campaign results.",
  merchant_observed: "Published by the merchant, such as program terms or listed prices.",
  comparable_benchmark: "From a documented public benchmark for a comparable channel and product.",
  broad_proxy: "From a broader dataset that only loosely matches creator sponsorships. Treat as rough.",
  user_assumption: "An assumption you entered (or fictional demo data). It is not observed evidence.",
  unavailable: "No defensible evidence exists for this step yet.",
};

const EVIDENCE_ICON: Record<EvidenceLabel, ReactNode> = {
  creator_observed: <UserRound aria-hidden />,
  merchant_observed: <ShieldCheck aria-hidden />,
  comparable_benchmark: <Sparkles aria-hidden />,
  broad_proxy: <CircleDashed aria-hidden />,
  user_assumption: <FlaskConical aria-hidden />,
  unavailable: <Info aria-hidden />,
};

export function EvidenceBadge({ evidence, className, short = false }: { evidence: EvidenceLabel; className?: string; short?: boolean }) {
  const text = short && evidence === "comparable_benchmark" ? "Benchmark" : EVIDENCE_TEXT[evidence];
  return (
    <Tooltip content={EVIDENCE_HELP[evidence]}>
      <span tabIndex={0} className="inline-flex rounded-full focus-visible:outline-offset-1">
        <Badge tone={EVIDENCE_TONE[evidence]} className={className}>
          {EVIDENCE_ICON[evidence]}
          {text}
        </Badge>
      </span>
    </Tooltip>
  );
}

export function ForecastStatusBadge({ status }: { status: Forecast["status"] }) {
  if (status === "forecast") return <Badge tone="positive">Forecast</Badge>;
  if (status === "scenario")
    return (
      <Tooltip content="At least one step uses an assumption rather than observed evidence. Treat it as a what-if scenario.">
        <span tabIndex={0} className="inline-flex rounded-full">
          <Badge tone="primary">Scenario</Badge>
        </span>
      </Tooltip>
    );
  return <Badge tone="caution">Needs more data</Badge>;
}

const PROGRAM_TONE: Record<ProgramStatus, Tone> = { verified_open: "positive", historical: "sky", prospective: "neutral", unavailable: "caution" };
export function ProgramStatusBadge({ status }: { status: string }) {
  const s = (status in PROGRAM_STATUS_LABELS ? status : "prospective") as ProgramStatus;
  const short: Record<ProgramStatus, string> = { verified_open: "Verified open", historical: "Historical sponsor", prospective: "Prospective", unavailable: "Unavailable" };
  return (
    <Tooltip content={PROGRAM_STATUS_LABELS[s]}>
      <span tabIndex={0} className="inline-flex rounded-full">
        <Badge tone={PROGRAM_TONE[s]}>{short[s]}</Badge>
      </span>
    </Tooltip>
  );
}

/** Marks the new-creator space (channels without enough history), which is still in Beta. */
export function BetaBadge({ className }: { className?: string }) {
  return (
    <Badge tone="sky" className={cn("uppercase tracking-wide", className)}>
      Beta
    </Badge>
  );
}

export function FictionalBadge({ className }: { className?: string }) {
  return (
    <Tooltip content="Fictional demo data. These terms and statistics are invented for demonstration and do not describe the real company.">
      <span tabIndex={0} className="inline-flex rounded-full">
        <Badge tone="coral" className={className}>
          <FlaskConical aria-hidden />
          Fictional
        </Badge>
      </span>
    </Tooltip>
  );
}

export function familyTitle(f: ConversionFamily) {
  return CONVERSION_FAMILY_LABELS[f].title;
}

/* ------------------------------------------------------------------ */
/* Signature: funnel drawn as stepped rounded bars                    */
/* ------------------------------------------------------------------ */

const STAGE_FILL: Record<string, string> = {
  hits: "#C1DCF5",
  qualified: "#C1DCF5",
  clicks: "#B8B5EF",
  conversions: "#9E98E6",
  secondary: "#8478D4",
  approved: "#6254B5",
};

/**
 * The KYN funnel: each stage is a rounded bar whose length is log-scaled to its count, with the
 * stage's rate and evidence beside it. The brand mark's ascending bars, turned on their side.
 */
export function FunnelBars({ forecast, compact = false }: { forecast: Forecast; compact?: boolean }) {
  const reduce = useReducedMotion();
  // Staggered reveal on first paint only; later forecasts (assumption edits) retarget quickly together.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  const settle = mounted.current ? { duration: 0.2, ease: [0.23, 1, 0.32, 1] as const } : null;
  const stages = forecast.stages.filter((s) => s.count !== null || s.key === "hits");
  const max = Math.max(1, ...stages.map((s) => s.count ?? 0));
  const width = (c: number | null) => (c === null || c <= 0 ? 0 : Math.max(0.04, Math.log10(c + 1) / Math.log10(max + 1)));
  return (
    <ol className={cn("flex flex-col", compact ? "gap-2" : "gap-3")} aria-label="Conversion funnel">
      {stages.map((s, i) => (
        <li key={s.key} className="grid grid-cols-[minmax(110px,150px)_1fr] items-center gap-3 sm:grid-cols-[150px_1fr_auto]">
          <div className="min-w-0">
            <div className="truncate text-small font-medium text-ink">{s.label}</div>
            {s.rate !== null && s.key !== "hits" ? <div className="tnum text-micro text-ink-2">{pct(s.rate, 2)} of previous step</div> : null}
          </div>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-sunken">
              <motion.div
                className="h-full rounded-full"
                style={{ background: STAGE_FILL[s.key] ?? "#B8B5EF", transformOrigin: "left" }}
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: width(s.count) }}
                transition={settle ?? { duration: 0.5, delay: reduce ? 0 : 0.05 * i, ease: [0.23, 1, 0.32, 1] }}
              />
            </div>
            <span className="tnum w-16 shrink-0 text-right text-small font-semibold text-ink">{s.count === null ? "—" : num(s.count, s.count < 10 ? 1 : 0)}</span>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <EvidenceBadge evidence={s.evidence} short />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Compact explanation of where a stage's number came from. */
export function StageSourceNote({ stage }: { stage: StageResult }) {
  const src = stage.source;
  return (
    <div className="text-micro text-ink-2">
      <span>{src.label}</span>
      {src.numerator != null && src.denominator != null ? (
        <span className="tnum">
          {" "}
          ({num(src.numerator)} of {num(src.denominator)})
        </span>
      ) : null}
      {src.url ? (
        <>
          {" · "}
          <a href={src.url} target="_blank" rel="noreferrer noopener" className="text-primary underline">
            Source
          </a>
        </>
      ) : null}
      {stage.bayes ? (
        <div className="tnum mt-0.5">
          Personalised: prior {pct(stage.bayes.p0, 2)} ({stage.bayes.priorLabel}, strength {stage.bayes.m}) updated with {num(stage.bayes.k)} of {num(stage.bayes.n)} from your campaigns → {pct(stage.bayes.posterior, 2)}
        </div>
      ) : null}
    </div>
  );
}

export function ExpectedValue({ forecast, field = "approved" }: { forecast: Pick<Forecast, "expectedApproved" | "netEarningsMinor" | "currency" | "earningsStatus">; field?: "approved" | "earnings" }) {
  if (field === "approved") return <span className="tnum">{forecast.expectedApproved == null ? "—" : num(forecast.expectedApproved, forecast.expectedApproved < 10 ? 1 : 0)}</span>;
  if (forecast.earningsStatus === "unavailable" || forecast.netEarningsMinor == null)
    return (
      <Tooltip content="Payout terms aren't published or entered, so earnings can't be estimated. Add your commission or payout on the Analyze page.">
        <span tabIndex={0} className="text-ink-3">
          Unavailable
        </span>
      </Tooltip>
    );
  return <span className="tnum">{money(forecast.netEarningsMinor, forecast.currency)}</span>;
}

/** Inline definition tooltip for metric labels. */
export function Term({ children, help }: { children: ReactNode; help: ReactNode }) {
  return (
    <Tooltip content={help}>
      <span tabIndex={0} className="cursor-help border-b border-dotted border-ink-3/70">
        {children}
      </span>
    </Tooltip>
  );
}
