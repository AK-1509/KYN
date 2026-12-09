import { AlertTriangle, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { EvidenceBadge, StageSourceNote } from "@/components/kyn";
import { Badge, Notice } from "@/components/ui/primitives";
import { money, num, pct } from "@/lib/format";
import type { Forecast } from "@/lib/types";
import { scenariosAreHypothetical } from "./shared";

/** Where each funnel number came from, one row per stage. */
export function StageSources({ forecast }: { forecast: Forecast }) {
  return (
    <ol className="flex flex-col divide-y divide-line-soft">
      {forecast.stages.map((s) => (
        <li key={s.key} className="grid gap-1.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-small font-medium text-ink">{s.label}</span>
              <span className="tnum text-micro text-ink-2">
                {s.count == null ? "Unavailable" : num(s.count, s.count < 10 ? 1 : 0)}
                {s.rate != null && s.key !== "hits" ? ` · ${pct(s.rate, 2)} of previous step` : ""}
              </span>
            </div>
            <div className="mt-1">
              <StageSourceNote stage={s} />
            </div>
            {s.assumptions.length || s.limitations.length ? (
              <ul className="mt-1.5 flex flex-col gap-0.5 text-micro text-ink-2">
                {s.assumptions.map((a) => (
                  <li key={`a-${a}`}>Assumption: {a}</li>
                ))}
                {s.limitations.map((l) => (
                  <li key={`l-${l}`} className="text-caution">
                    {l}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="sm:pt-0.5">
            <EvidenceBadge evidence={s.evidence} short />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Conservative / expected / optimistic outcomes with the engine's method text. */
export function ScenarioTable({ forecast: f }: { forecast: Forecast }) {
  const hypothetical = scenariosAreHypothetical(f);
  const rows = [
    { key: "conservative", label: "Conservative", r: f.scenarios.conservative },
    { key: "expected", label: "Expected", r: f.scenarios.expected },
    { key: "optimistic", label: "Optimistic", r: f.scenarios.optimistic },
  ];
  if (rows.every((x) => !x.r)) return <p className="text-small text-ink-2">Scenarios aren't available until the forecast has a conversion estimate.</p>;
  return (
    <div>
      {hypothetical ? (
        <div className="mb-3">
          <Badge tone="primary">Hypothetical range</Badge>
          <span className="ml-2 text-micro text-ink-2">At least one step has no supported range, so it's widened by ±50%. This is not a calibrated interval.</span>
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-input border border-line-soft">
        <table className="w-full min-w-[360px] text-small">
          <thead>
            <tr className="bg-[#fafbfd] text-left text-micro text-ink-2">
              <th scope="col" className="py-2 pl-3 font-medium">
                Scenario
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                {f.payableEventLabel.replace(/^\w/, (c) => c.toUpperCase())}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                Gross
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                Net earnings
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, r }) => (
              <tr key={key} className={key === "expected" ? "bg-primary-soft/30 font-semibold" : undefined}>
                <th scope="row" className="h-10 border-t border-line-soft pl-3 text-left font-medium text-ink">
                  {label}
                </th>
                <td className="tnum border-t border-line-soft pr-3 text-right">{r ? num(r.approved, r.approved < 10 ? 1 : 0) : "—"}</td>
                <td className="tnum border-t border-line-soft pr-3 text-right">{r?.grossMinor != null ? money(r.grossMinor, f.currency) : <span className="font-normal text-ink-3">Unavailable</span>}</td>
                <td className="tnum border-t border-line-soft pr-3 text-right">{r?.netMinor != null ? money(r.netMinor, f.currency) : <span className="font-normal text-ink-3">Unavailable</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {f.scenarios.method.length ? (
        <div className="mt-3">
          <h4 className="text-micro font-medium text-ink-2">How the range was built</h4>
          <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-micro text-ink-2">
            {f.scenarios.method.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function MissingAndLimitations({ forecast: f }: { forecast: Forecast }) {
  if (!f.missing.length && !f.limitations.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {f.missing.length ? (
        <Notice tone="caution" icon={<AlertTriangle />}>
          <p className="font-medium">Missing data</p>
          <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">
            {f.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {f.limitations.length ? (
        <div>
          <h4 className="text-micro font-medium text-ink-2">Limitations</h4>
          <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-micro text-ink-2">
            {f.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Native disclosure styled to the system; keyboard accessible with no JS. */
export function Disclosure({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-input border border-line-soft">
      <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-input px-3 text-small font-medium text-ink select-none hover-fine:hover:bg-sunken [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 text-ink-3 transition-transform duration-150 group-open:rotate-90" aria-hidden />
        {title}
      </summary>
      <div className="border-t border-line-soft px-3 py-3">{children}</div>
    </details>
  );
}
