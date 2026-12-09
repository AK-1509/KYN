import { CONVERSION_FAMILY_LABELS, PIPELINE_STAGE_LABELS } from "@kyn/shared";
import { Calculator, Send, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { EvidenceBadge, ExpectedValue, familyTitle, FictionalBadge, ForecastStatusBadge, FunnelBars, ProgramStatusBadge } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/primitives";
import { dateShort, money } from "@/lib/format";
import type { HitlistItem } from "@/lib/types";
import { MissingAndLimitations, ScenarioTable, StageSources } from "../discovery/ForecastParts";

export function HitlistDetailSheet({
  item,
  onOpenChange,
  onRemove,
  onStartOutreach,
  outreachPending,
  demo,
}: {
  item: HitlistItem | null;
  onOpenChange: (o: boolean) => void;
  onRemove: (i: HitlistItem) => void;
  onStartOutreach: (i: HitlistItem) => void;
  outreachPending: boolean;
  demo: boolean;
}) {
  const f = item?.forecast;
  return (
    <Sheet
      open={!!item}
      onOpenChange={onOpenChange}
      width="max-w-2xl"
      title={item?.brandName ?? ""}
      description={f ? `${familyTitle(f.family)} · pays per ${CONVERSION_FAMILY_LABELS[f.family].singular} · forecast saved ${dateShort(item!.forecastCreatedAt)}` : undefined}
      footer={
        item ? (
          <div className="flex w-full flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              className="text-negative hover-fine:hover:bg-negative-soft hover-fine:hover:text-negative"
              onClick={() => {
                onRemove(item);
                onOpenChange(false);
              }}
            >
              <Trash2 /> Remove
            </Button>
            <div className="ml-auto flex flex-wrap gap-2">
              {item.outreach ? (
                <ButtonLink to={`/app/outreach/${item.outreach.id}`} variant="secondary">
                  <Send /> {PIPELINE_STAGE_LABELS[item.outreach.stage]}
                </ButtonLink>
              ) : (
                <Button variant="secondary" loading={outreachPending} onClick={() => onStartOutreach(item)}>
                  {outreachPending ? null : <Send />} Start outreach
                </Button>
              )}
              <ButtonLink to={`/app/analyze/${item.sponsorId}`}>
                <Calculator /> Analyze
              </ButtonLink>
            </div>
          </div>
        ) : null
      }
    >
      {item && f ? (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap gap-1.5">
            <ProgramStatusBadge status={item.programStatus} />
            <ForecastStatusBadge status={f.status} />
            <EvidenceBadge evidence={f.weakestEvidence} />
            {demo && item.sponsor.isFictional ? <FictionalBadge /> : null}
          </div>

          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-micro text-ink-2">Expected {f.payableEventLabel}</dt>
              <dd className="tnum mt-0.5 text-title font-semibold text-ink">
                <ExpectedValue forecast={f} />
              </dd>
            </div>
            <div>
              <dt className="text-micro text-ink-2">Expected net earnings</dt>
              <dd className="tnum mt-0.5 text-title font-semibold text-ink">
                <ExpectedValue forecast={f} field="earnings" />
              </dd>
            </div>
            <div>
              <dt className="text-micro text-ink-2">Per 1,000 views</dt>
              <dd className="tnum mt-0.5 text-title font-semibold text-ink">{f.epmMinor != null ? money(f.epmMinor, f.currency, { cents: true }) : <span className="text-body font-normal text-ink-3">Unavailable</span>}</dd>
            </div>
          </dl>

          <MissingAndLimitations forecast={f} />

          <section>
            <h3 className="mb-3 text-small font-semibold text-ink">Funnel for one campaign</h3>
            <FunnelBars forecast={f} />
          </section>

          <section>
            <h3 className="mb-3 text-small font-semibold text-ink">Where each number comes from</h3>
            <StageSources forecast={f} />
          </section>

          <section>
            <h3 className="mb-3 text-small font-semibold text-ink">Scenarios</h3>
            <ScenarioTable forecast={f} />
          </section>

          <p className="text-micro text-ink-2">
            This is the forecast stored when you saved the sponsor or last recalculated. It's an estimate for a hypothetical campaign, not a guarantee.{" "}
            <Link to={`/app/discover/${item.sponsorId}`} className="text-primary hover:underline" onClick={() => onOpenChange(false)}>
              Sponsor details
            </Link>
          </p>
        </div>
      ) : null}
    </Sheet>
  );
}
