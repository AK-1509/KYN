import { useQuery } from "@tanstack/react-query";
import { CONVERSION_FAMILY_LABELS } from "@kyn/shared";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, GitCompareArrows, Info, X } from "lucide-react";
import { Link } from "react-router";
import { EvidenceBadge, ExpectedValue, familyTitle, ForecastStatusBadge, FunnelBars } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { ErrorState, Notice, Sheet, Skeleton } from "@/components/ui/primitives";
import { useKey } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { money } from "@/lib/format";
import { BrandAvatar, scenariosAreHypothetical, type ComparePayload } from "./shared";

export const MAX_COMPARE = 3;

/** Floating tray that appears while sponsors are selected for comparison. */
export function CompareTray({ items, onRemove, onClear, onCompare }: { items: Array<{ id: string; name: string }>; onRemove: (id: string) => void; onClear: () => void; onCompare: () => void }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {items.length ? (
        <motion.div
          role="region"
          aria-label="Comparison selection"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, transition: { duration: 0.14 } }}
          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-card border border-line bg-surface p-2 pl-3 shadow-raised sm:inset-x-6"
        >
          <span className="tnum text-small font-medium text-ink">
            {items.length} of {MAX_COMPARE}
          </span>
          <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
            {items.map((it) => (
              <li key={it.id} className="inline-flex h-7 max-w-44 items-center gap-1 rounded-full border border-line-soft bg-sunken pr-1 pl-2.5 text-micro text-ink">
                <span className="truncate">{it.name}</span>
                <button type="button" onClick={() => onRemove(it.id)} className="grid size-5 place-items-center rounded-full text-ink-3 hover-fine:hover:bg-line-soft hover-fine:hover:text-ink" aria-label={`Remove ${it.name} from comparison`}>
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={onClear}>
              Clear
            </Button>
            <Button size="sm" onClick={onCompare} disabled={items.length < 2} title={items.length < 2 ? "Select at least two sponsors" : undefined}>
              <GitCompareArrows /> Compare
            </Button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function Metric({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-soft py-2 last:border-0">
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className="tnum text-right text-small font-semibold text-ink">
        {children}
        {sub ? <div className="text-micro font-normal text-ink-3">{sub}</div> : null}
      </dd>
    </div>
  );
}

/** Side-by-side forecast comparison for up to three sponsors (POST /forecasts/compare). */
export function CompareSheet({ open, onOpenChange, creatorId, sponsorIds }: { open: boolean; onOpenChange: (o: boolean) => void; creatorId: string | undefined; sponsorIds: string[] }) {
  const key = useKey("forecasts", "compare", creatorId, [...sponsorIds].sort());
  const q = useQuery({
    queryKey: key,
    queryFn: () => api.post<ComparePayload>("/forecasts/compare", { creatorId, sponsorIds }),
    enabled: open && !!creatorId && sponsorIds.length > 0,
  });
  const results = q.data?.results ?? [];
  const n = Math.max(1, sponsorIds.length);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      width="max-w-6xl"
      title="Compare sponsors"
      description="One hypothetical campaign per sponsor, side by side. These are alternatives, not amounts to add together."
    >
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.data?.note ? (
        <Notice tone="caution" icon={<Info />} className="mb-5">
          {q.data.note}
        </Notice>
      ) : null}
      <div className={cn("grid gap-4", n === 2 && "md:grid-cols-2", n === 3 && "md:grid-cols-2 lg:grid-cols-3")}>
        {q.isLoading
          ? sponsorIds.map((id) => (
              <div key={id} className="flex flex-col gap-3 rounded-card border border-line p-4">
                <Skeleton className="h-8 w-40" />
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-32" />
                <Skeleton className="h-40" />
              </div>
            ))
          : results.map(({ sponsorId, brandName, forecast: f }) => (
              <section key={sponsorId} aria-label={brandName} className="flex min-w-0 flex-col rounded-card border border-line bg-surface">
                <header className="flex items-start gap-3 border-b border-line-soft p-4">
                  <BrandAvatar name={brandName} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-lead font-semibold text-ink">{brandName}</h3>
                    <p className="text-micro text-ink-2">
                      {familyTitle(f.family)} · pays per {CONVERSION_FAMILY_LABELS[f.family].singular}
                    </p>
                  </div>
                </header>
                <div className="flex flex-wrap gap-1.5 px-4 pt-3">
                  <ForecastStatusBadge status={f.status} />
                  <EvidenceBadge evidence={f.weakestEvidence} short />
                </div>
                <dl className="px-4 pt-2">
                  <Metric label={`Expected ${f.payableEventLabel}`}>
                    <ExpectedValue forecast={f} />
                  </Metric>
                  <Metric label="Expected net earnings">
                    <ExpectedValue forecast={f} field="earnings" />
                  </Metric>
                  <Metric label="Conservative earnings" sub={f.scenarios.conservative?.netMinor != null && scenariosAreHypothetical(f) ? "Hypothetical range" : undefined}>
                    {f.scenarios.conservative?.netMinor != null ? money(f.scenarios.conservative.netMinor, f.currency) : <span className="font-normal text-ink-3">Unavailable</span>}
                  </Metric>
                  <Metric label="Earnings per 1,000 views">{f.epmMinor != null ? money(f.epmMinor, f.currency, { cents: true }) : <span className="font-normal text-ink-3">Unavailable</span>}</Metric>
                </dl>
                <div className="border-t border-line-soft px-4 py-4">
                  <h4 className="mb-3 text-micro font-medium text-ink-2">Funnel</h4>
                  {/* Narrow-column layout: label + bar only; per-step evidence lives in the sponsor's full forecast. */}
                  <div className="[&_li]:grid-cols-[minmax(0,108px)_minmax(0,1fr)] [&_li>div:nth-child(3)]:hidden">
                    <FunnelBars forecast={f} compact />
                  </div>
                  {f.missing.length ? <p className="mt-3 text-micro text-caution">Missing: {f.missing.join("; ")}</p> : null}
                </div>
                <div className="mt-auto flex flex-wrap gap-2 border-t border-line-soft px-4 py-3">
                  <Link to={`/app/discover/${sponsorId}`} className="text-small font-medium text-primary hover:underline" onClick={() => onOpenChange(false)}>
                    Sponsor details
                  </Link>
                  <span className="text-line" aria-hidden>
                    ·
                  </span>
                  <Link to={`/app/analyze/${sponsorId}`} className="inline-flex items-center gap-1 text-small font-medium text-primary hover:underline" onClick={() => onOpenChange(false)}>
                    Open in Sponsor Valuation <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              </section>
            ))}
      </div>
      {q.data ? <p className="mt-5 text-micro text-ink-2">Forecasts are estimates for a hypothetical campaign, not guarantees. Each one uses your current creator profile and the sponsor's default program.</p> : null}
    </Sheet>
  );
}
