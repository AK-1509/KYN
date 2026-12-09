import { familyTitle } from "@/components/kyn";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/primitives";
import { CheckCircle2, ListChecks } from "lucide-react";
import { num } from "@/lib/format";
import type { ObservationResponse } from "./lib";

const rankText = (r: number | null) => (r == null ? "unranked" : `#${r}`);

/** Explains what the feedback loop did after results were stored. */
export function RecalibrationResult({ result, extra }: { result: ObservationResponse; extra?: string }) {
  const r = result.recalibration;
  return (
    <div className="flex flex-col gap-4">
      <Notice tone="positive" icon={<CheckCircle2 aria-hidden />}>
        <p className="font-medium">Results saved.</p>
        <p className="mt-0.5">
          {result.note}
          {extra ? ` ${extra}` : ""}
        </p>
      </Notice>
      {r ? (
        <section>
          <h3 className="text-lead font-semibold text-ink">Your hitlist was updated</h3>
          <p className="mt-0.5 text-small text-ink-2">
            {r.updated === 0
              ? "Your hitlist is empty, so no forecasts needed updating."
              : `${num(r.updated)} ${r.updated === 1 ? "forecast was" : "forecasts were"} recalculated. Earlier versions are kept.`}
          </p>
          {r.updated > 0 && r.changes.length === 0 ? <p className="mt-2 text-small text-ink-2">No sponsor moved rank or changed by 10% or more.</p> : null}
          {r.changes.length ? (
            <ul className="mt-3 divide-y divide-line-soft rounded-input border border-line-soft">
              {r.changes.map((c) => (
                <li key={c.sponsorId} className="px-3.5 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-small font-medium text-ink">{c.brandName}</span>
                    <span className="tnum text-micro text-ink-2">
                      {familyTitle(c.family)}: {rankText(c.previousRank)} → {rankText(c.newRank)}
                      {c.previousApproved != null || c.newApproved != null ? ` · ${num(c.previousApproved, 1)} → ${num(c.newApproved, 1)} expected` : ""}
                    </span>
                  </div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-micro text-ink-2">
                    {c.reasons.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : null}
          <ButtonLink to="/app/hitlist" variant="secondary" size="sm" className="mt-3">
            <ListChecks aria-hidden />
            Open hitlist
          </ButtonLink>
        </section>
      ) : null}
    </div>
  );
}
