import type { Forecast, ScenarioResult } from "@kyn/intelligence";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { EvidenceBadge, ForecastStatusBadge, FunnelBars, StageSourceNote, Term } from "@/components/kyn";
import { Badge, Card, CardHeader, Notice } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { money, num, pct } from "@/lib/format";
import { Tween } from "./shared";

function KpiCell({ label, help, children, sub }: { label: string; help: ReactNode; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-5 py-4">
      <div className="text-small text-ink-2">
        <Term help={help}>{label}</Term>
      </div>
      <div className="mt-1 truncate text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">{children}</div>
      {sub ? <div className="mt-0.5 text-micro text-ink-2">{sub}</div> : null}
    </div>
  );
}

const countFmt = (v: number) => num(v, v < 10 ? 1 : 0);

export function earningsUnavailableReason(f: Forecast): string {
  const m = f.missing.find((x) => /commission|payout/i.test(x)) ?? f.limitations.find((x) => /commission|order value|currenc/i.test(x));
  if (m) return m;
  if (f.expectedApproved == null) return "Conversions can't be estimated yet, so earnings can't either.";
  return "Payout terms aren't published or entered.";
}

export function KpiRow({ forecast: f }: { forecast: Forecast }) {
  const cur = f.currency;
  // Break-even of zero: there are no costs, or the guaranteed fee already covers them.
  const nothingToRecover = f.breakEvenConversions === 0;
  const recoverNote = f.campaignCostsMinor > 0 ? "The fee already covers your costs" : "No costs to recover";
  const m = (v: number) => money(v, cur);
  const mc = (v: number) => money(v, cur, { cents: true });
  const netUnavailable = f.earningsStatus === "unavailable" || f.netEarningsMinor == null;
  return (
    <Card className="grid grid-cols-2 gap-px overflow-hidden bg-line-soft md:grid-cols-3 min-[1760px]:grid-cols-6">
      <KpiCell label="Expected conversions" help={`Expected ${f.payableEventLabel} within ${f.inputs.windowDays} days, after every funnel step.`} sub={f.payableEventLabel}>
        {f.expectedApproved == null ? <span className="text-ink-3">Unavailable</span> : <Tween value={f.expectedApproved} format={countFmt} />}
      </KpiCell>
      <KpiCell
        label="Expected net earnings"
        help="Guaranteed fee plus performance pay, minus your campaign costs."
        sub={netUnavailable ? earningsUnavailableReason(f) : f.earningsStatus === "conditional" ? "Depends on assumptions" : "After campaign costs"}
      >
        {netUnavailable ? <span className="text-ink-3">Unavailable</span> : <Tween key={cur} value={f.netEarningsMinor!} format={m} className={f.netEarningsMinor! < 0 ? "text-negative" : undefined} />}
      </KpiCell>
      <KpiCell label="EPC" help="Net earnings per outbound click." sub="per click">
        {f.epcMinor == null ? <span className="text-ink-3">—</span> : <Tween key={cur} value={f.epcMinor} format={mc} />}
      </KpiCell>
      <KpiCell label="EPM" help="Net earnings per 1,000 content hits." sub="per 1,000 hits">
        {f.epmMinor == null ? <span className="text-ink-3">—</span> : <Tween key={cur} value={f.epmMinor} format={mc} />}
      </KpiCell>
      <KpiCell
        label="Break-even"
        help="Approved conversions needed for performance pay plus the fee to cover your costs."
        sub={f.breakEvenConversions == null ? "Needs a payout per conversion" : nothingToRecover ? recoverNote : f.payableEventLabel}
      >
        {f.breakEvenConversions == null ? <span className="text-ink-3">—</span> : nothingToRecover ? <span className="text-ink-2">Any result</span> : <Tween value={f.breakEvenConversions} format={(v) => num(Math.round(v))} />}
      </KpiCell>
      <KpiCell label="Required rates" help="CTR needed to break even at the current conversion rate, and conversion rate needed at the current CTR." sub={nothingToRecover ? "Add costs to see the rates you need" : "CTR · conversion rate"}>
        {nothingToRecover || (f.requiredCtr == null && f.requiredCvr == null) ? (
          <span className="text-ink-3">—</span>
        ) : (
          <span className="tnum text-[20px]">
            {pct(f.requiredCtr, 2)} <span className="text-ink-3">·</span> {pct(f.requiredCvr, 2)}
          </span>
        )}
      </KpiCell>
    </Card>
  );
}

export function StatusStrip({ forecast: f }: { forecast: Forecast }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-ink-2">
        <span className="inline-flex items-center gap-2">
          Status <ForecastStatusBadge status={f.status} />
        </span>
        <span className="inline-flex items-center gap-2">
          Weakest evidence <EvidenceBadge evidence={f.weakestEvidence} />
        </span>
        <Link to="/methodology" className="text-primary underline-offset-4 hover-fine:hover:underline">
          How forecasts are built
        </Link>
      </div>
      {f.missing.length ? (
        <Notice tone="caution" icon={<AlertTriangle aria-hidden />}>
          <p className="font-medium">Missing to complete this forecast</p>
          <ul className="mt-1 list-disc pl-4">
            {f.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {f.limitations.length ? (
        <div className="rounded-input border border-line-soft bg-sunken/60">
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-small font-medium text-ink">
            Limitations ({f.limitations.length})
            <ChevronDown className={cn("size-4 text-ink-3 transition-transform duration-200 ease-[var(--ease-out)]", open && "rotate-180")} aria-hidden />
          </button>
          {open ? (
            <ul className="list-disc space-y-1 px-3.5 pb-3 pl-8 text-small text-ink-2">
              {f.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function FunnelCard({ forecast: f }: { forecast: Forecast }) {
  return (
    <Card>
      <CardHeader title="Funnel" description={`Hypothetical ${f.inputs.windowDays}-day campaign, step by step. Each rate shows where it came from.`} />
      <div className="px-5 pb-4">
        <FunnelBars forecast={f} />
      </div>
      <ol className="border-t border-line-soft">
        {f.stages.map((s) => (
          <li key={s.key} className="grid grid-cols-1 gap-1 border-b border-line-soft px-5 py-3 last:border-b-0 sm:grid-cols-[150px_1fr] sm:gap-3">
            <div className="text-small font-medium text-ink">
              {s.label}
              <span className="tnum ml-1.5 font-normal text-ink-2">{s.key === "hits" ? num(s.count) : pct(s.rate, 2)}</span>
            </div>
            <div className="min-w-0">
              <StageSourceNote stage={s} />
              {s.range ? (
                <div className="tnum mt-0.5 text-micro text-ink-3">
                  Supported range {s.key === "hits" ? `${num(s.range.low)}–${num(s.range.high)}` : `${pct(s.range.low, 2)}–${pct(s.range.high, 2)}`} · {s.range.basis}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function ScenarioCol({ title, s, f, emphasis }: { title: string; s: ScenarioResult | null; f: Forecast; emphasis?: boolean }) {
  return (
    <div className={cn("rounded-input border px-4 py-3", emphasis ? "border-[#dcd8f6] bg-primary-soft/50" : "border-line-soft bg-surface")}>
      <div className="text-micro font-medium text-ink-2">{title}</div>
      {s ? (
        <>
          <div className="tnum mt-1 text-title font-semibold text-ink">{num(s.approved, s.approved < 10 ? 1 : 0)}</div>
          <div className="text-micro text-ink-2">{f.payableEventLabel}</div>
          <div className="tnum mt-2 text-small font-medium text-ink">{s.netMinor == null ? <span className="text-ink-3">Earnings unavailable</span> : `${money(s.netMinor, f.currency)} net`}</div>
        </>
      ) : (
        <div className="mt-1 text-small text-ink-3">Unavailable</div>
      )}
    </div>
  );
}

export function ScenarioCard({ forecast: f }: { forecast: Forecast }) {
  const { conservative, expected, optimistic, method } = f.scenarios;
  const hypothetical = method.some((m) => /hypothetical/i.test(m));
  const lo = conservative?.approved ?? null;
  const hi = optimistic?.approved ?? null;
  const ex = expected?.approved ?? null;
  const pos = lo != null && hi != null && ex != null && hi > lo ? Math.min(1, Math.max(0, (ex - lo) / (hi - lo))) : null;
  return (
    <Card>
      <CardHeader
        title="Scenario range"
        description="What the same campaign looks like at the low and high end of each input."
        actions={hypothetical ? <Badge tone="caution">Includes hypothetical ranges</Badge> : <Badge tone="sky">Empirical ranges</Badge>}
      />
      <div className="px-5 pb-5">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <ScenarioCol title="Conservative" s={conservative} f={f} />
          <ScenarioCol title="Expected" s={expected} f={f} emphasis />
          <ScenarioCol title="Optimistic" s={optimistic} f={f} />
        </div>
        {pos != null ? (
          <div className="mt-4" aria-hidden>
            <div className="relative h-2 rounded-full bg-lavender-soft">
              <div className={cn("absolute inset-0 rounded-full", hypothetical ? "bg-[repeating-linear-gradient(135deg,#d9d6f6_0_4px,#ebeafb_4px_8px)]" : "bg-lavender")} />
              <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-primary shadow-[0_0_0_1px_rgb(98_84_181/0.3)]" style={{ left: `${pos * 100}%` }} />
            </div>
            <div className="tnum mt-1.5 flex justify-between text-micro text-ink-3">
              <span>{num(lo, lo! < 10 ? 1 : 0)}</span>
              <span>{num(hi, hi! < 10 ? 1 : 0)}</span>
            </div>
          </div>
        ) : null}
        <h4 className="mt-4 text-micro font-semibold text-ink-2">How the range was built</h4>
        <ul className="mt-1 space-y-0.5 text-micro text-ink-2">
          {method.map((m) => (
            <li key={m} className={cn(/hypothetical/i.test(m) && "text-caution")}>
              {m}
            </li>
          ))}
        </ul>
        {hypothetical ? <p className="mt-2 text-micro text-ink-2">Hypothetical ±50% ranges are not calibrated intervals. They only show how sensitive the result is to that input.</p> : null}
      </div>
    </Card>
  );
}
