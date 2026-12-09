import { CONVERSION_FAMILY_LABELS } from "@kyn/shared";
import type { RankingChange } from "@kyn/intelligence";
import { ArrowDown, ArrowRight, ArrowUp, CheckCircle2 } from "lucide-react";
import { familyTitle } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Badge, Dialog } from "@/components/ui/primitives";
import { num } from "@/lib/format";

export interface RecalcResult {
  changes: RankingChange[];
  updated: number;
  /** How the current hitlist view is sorted, in words (ranks are compared using this order). */
  phrase?: string;
}

function RankMove({ c }: { c: RankingChange }) {
  if (c.previousRank == null && c.newRank == null) return <Badge tone="caution">Still needs more data</Badge>;
  if (c.previousRank == null) return <Badge tone="positive">Now ranked #{c.newRank}</Badge>;
  if (c.newRank == null) return <Badge tone="caution">Moved to Needs more data</Badge>;
  if (c.newRank === c.previousRank) return <Badge tone="neutral">Still #{c.newRank}</Badge>;
  const up = c.newRank < c.previousRank;
  return (
    <Badge tone={up ? "positive" : "caution"} className="tnum">
      {up ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}#{c.previousRank} → #{c.newRank}
      <span className="sr-only">{up ? "moved up" : "moved down"}</span>
    </Badge>
  );
}

const fmt = (v: number | null) => (v == null ? "unavailable" : num(v, v < 10 ? 1 : 0));

/** Explains what changed after POST /hitlist/recalculate (explainRankingChanges in @kyn/intelligence). */
export function RecalculateDialog({ result, onOpenChange }: { result: RecalcResult | null; onOpenChange: (o: boolean) => void }) {
  const changes = result?.changes ?? [];
  return (
    <Dialog
      open={!!result}
      onOpenChange={onOpenChange}
      className="max-w-xl"
      title="Forecasts recalculated"
      description={
        result
          ? `${result.updated} ${result.updated === 1 ? "forecast was" : "forecasts were"} rebuilt from your latest profile, campaign results and catalog terms. Earlier versions are kept.`
          : undefined
      }
      footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}
    >
      {changes.length === 0 ? (
        <div className="flex items-start gap-3 rounded-input bg-sunken px-4 py-3">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden />
          <p className="text-small text-ink-2">No ranks moved and no expected conversion count changed by 10% or more.</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-small text-ink-2">
            {changes.length} {changes.length === 1 ? "sponsor" : "sponsors"} changed. Ranks compare sponsors within the same conversion type, ordered by {result?.phrase ?? "expected conversions"}.
          </p>
          <ul className="flex flex-col divide-y divide-line-soft rounded-input border border-line-soft">
            {changes.map((c) => (
              <li key={c.sponsorId} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-small font-semibold text-ink">{c.brandName}</span>
                    <span className="ml-2 text-micro text-ink-2">{familyTitle(c.family)}</span>
                  </div>
                  <RankMove c={c} />
                </div>
                <p className="tnum mt-1 flex items-center gap-1.5 text-micro text-ink-2">
                  Expected {CONVERSION_FAMILY_LABELS[c.family].plural}: {fmt(c.previousApproved)} <ArrowRight className="size-3" aria-label="to" /> <span className="font-medium text-ink">{fmt(c.newApproved)}</span>
                </p>
                {c.reasons.length ? (
                  <ul className="mt-2 flex list-disc flex-col gap-0.5 pl-4 text-micro text-ink-2">
                    {c.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
