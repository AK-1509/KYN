import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input, NativeSelect, Notice, Textarea } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { minorToInput, parseMajorToMinor } from "../valuation/shared";
import { ATTRIBUTION_LABELS, dateInputToIso, type AttributionMethod, type Campaign, type Maturity, type Observation, type ObservationResponse } from "./lib";
import { RecalibrationResult } from "./RecalibrationResult";

const COUNTS = [
  ["hits", "Views (hits)"],
  ["qualifiedExposures", "Qualified views"],
  ["outboundClicks", "Outbound clicks"],
  ["leads", "Leads or sign-ups"],
  ["sales", "Sales"],
  ["approvedConversions", "Approved conversions"],
  ["refunds", "Refunds / reversals"],
] as const;
const MONEY = [
  ["commissionsMinor", "Commission earned"],
  ["merchantRevenueMinor", "Revenue you drove"],
  ["guaranteedCompensationMinor", "Guaranteed fee received"],
  ["campaignCostsMinor", "Your costs"],
] as const;
type CountKey = (typeof COUNTS)[number][0];
type MoneyKey = (typeof MONEY)[number][0];

function initial(latest: Observation | undefined, camp: Campaign): Record<CountKey | MoneyKey, string> {
  const o: Record<string, string> = {};
  for (const [k] of COUNTS) o[k] = latest?.[k] != null ? String(latest[k]) : "";
  for (const [k] of MONEY) o[k] = latest?.[k] != null ? minorToInput(latest[k], camp.currency) : "";
  return o as Record<CountKey | MoneyKey, string>;
}

export function RecordResultsDialog({ open, onOpenChange, campaign, latest }: { open: boolean; onOpenChange: (o: boolean) => void; campaign: Campaign; latest: Observation | undefined }) {
  const id = useId();
  const invalidate = useInvalidate();
  const [vals, setVals] = useState(() => initial(latest, campaign));
  const [observed, setObserved] = useState(() => new Date().toISOString().slice(0, 10));
  const [attribution, setAttribution] = useState<AttributionMethod>(latest?.attributionMethod ?? "affiliate_link");
  const [maturity, setMaturity] = useState<Maturity>("in_progress");
  const [source, setSource] = useState("manual");
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<ObservationResponse | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const cur = campaign.currency;
  const parsed: Record<string, number | null | undefined> = {};
  const fieldErr: Record<string, string | null> = {};
  for (const [k] of COUNTS) {
    const s = vals[k].replace(/[,\s]/g, "");
    if (s === "") parsed[k] = null;
    else {
      const n = Number(s);
      parsed[k] = Number.isInteger(n) && n >= 0 ? n : undefined;
    }
    fieldErr[k] = parsed[k] === undefined ? "Enter a whole number." : null;
  }
  for (const [k] of MONEY) {
    const s = vals[k].trim();
    parsed[k] = s === "" ? null : parseMajorToMinor(s, cur) ?? undefined;
    fieldErr[k] = parsed[k] === undefined ? "Enter an amount like 120.50." : null;
  }
  const n = (k: string) => parsed[k] ?? null;
  const cross: string[] = [];
  if (n("outboundClicks") != null && n("hits") != null && n("outboundClicks")! > n("hits")!) cross.push("Outbound clicks can't exceed views.");
  if (n("sales") != null && n("outboundClicks") != null && n("sales")! > n("outboundClicks")! && attribution === "affiliate_link") cross.push("Link-attributed sales can't exceed outbound clicks. If some came through a promo code, change how sales were tracked.");
  if (n("approvedConversions") != null && n("sales") != null && n("approvedConversions")! > n("sales")!) cross.push("Approved conversions can't exceed sales.");
  if (n("refunds") != null && n("sales") != null && n("refunds")! > n("sales")!) cross.push("Refunds can't exceed sales.");
  const anyValue = [...COUNTS, ...MONEY].some(([k]) => parsed[k] != null);
  const valid = Object.values(fieldErr).every((e) => !e) && cross.length === 0 && anyValue;

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { observedAt: dateInputToIso(observed) ?? undefined, attributionMethod: attribution, maturity, dataSource: source, notes: notes.trim() || null };
      for (const [k] of [...COUNTS, ...MONEY]) body[k] = parsed[k] ?? null;
      return api.post<ObservationResponse>(`/campaigns/${campaign.id}/observations`, body);
    },
    onSuccess: (r) => {
      setResult(r);
      invalidate("campaigns");
      if (r.recalibration) {
        invalidate("hitlist");
        invalidate("sponsors");
        invalidate("overview");
      }
      toast.success("Results recorded");
    },
    onError: (e) => setServerError(errorMessage(e)),
  });

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o)
      setTimeout(() => {
        setResult(null);
        setServerError(null);
      }, 200);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={result ? "Results recorded" : "Record results"}
      description={result ? undefined : "Enter cumulative totals to date, not just what's new. The latest entry counts as this campaign's actual results."}
      className="max-w-2xl"
      footer={
        result ? (
          <Button onClick={() => close(false)}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={!valid} loading={save.isPending}>
              Save results
            </Button>
          </>
        )
      }
    >
      {result ? (
        <RecalibrationResult result={result} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="As of" htmlFor={`${id}-date`}>
              <Input id={`${id}-date`} type="date" value={observed} onChange={(e) => setObserved(e.target.value)} />
            </Field>
            <Field label="How sales were tracked" htmlFor={`${id}-attr`}>
              <NativeSelect id={`${id}-attr`} value={attribution} onChange={(e) => setAttribution(e.target.value as AttributionMethod)}>
                {(Object.keys(ATTRIBUTION_LABELS) as AttributionMethod[]).map((a) => (
                  <option key={a} value={a}>
                    {ATTRIBUTION_LABELS[a]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Source" htmlFor={`${id}-src`}>
              <NativeSelect id={`${id}-src`} value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="manual">Entered manually</option>
                <option value="affiliate_report">Affiliate report</option>
                <option value="youtube_analytics">YouTube Analytics</option>
              </NativeSelect>
            </Field>
          </div>

          <fieldset>
            <legend className="text-small font-semibold text-ink">Counts</legend>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {COUNTS.map(([k, label]) => (
                <Field key={k} label={label} htmlFor={`${id}-${k}`} error={fieldErr[k]}>
                  <Input id={`${id}-${k}`} inputMode="numeric" className="tnum text-right" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} aria-invalid={!!fieldErr[k] || undefined} />
                </Field>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-small font-semibold text-ink">Money ({cur})</legend>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {MONEY.map(([k, label]) => (
                <Field key={k} label={label} htmlFor={`${id}-${k}`} error={fieldErr[k]}>
                  <Input id={`${id}-${k}`} inputMode="decimal" className="tnum text-right" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} aria-invalid={!!fieldErr[k] || undefined} />
                </Field>
              ))}
            </div>
            <p className="mt-2 text-micro text-ink-2">Leave the fee and costs blank to use the campaign's terms. Leave commission blank and KYN calculates it from approved conversions and the agreed terms.</p>
          </fieldset>

          <Field label="Are these results final?" htmlFor={`${id}-mat`} hint={maturity === "mature" ? "Final results update your forecasts and recalculate your hitlist." : "Stored and shown here, but forecasts don't change until results are final."}>
            <NativeSelect id={`${id}-mat`} value={maturity} onChange={(e) => setMaturity(e.target.value as Maturity)}>
              <option value="in_progress">Still coming in</option>
              <option value="mature">Final (window closed, returns settled)</option>
            </NativeSelect>
          </Field>
          <Field label="Notes (optional)" htmlFor={`${id}-notes`}>
            <Textarea id={`${id}-notes`} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} className="min-h-16" />
          </Field>
          {cross.length ? (
            <Notice tone="negative">
              <ul className="list-disc pl-4">
                {cross.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </Notice>
          ) : null}
          {serverError ? <Notice tone="negative">{serverError}</Notice> : null}
        </div>
      )}
    </Dialog>
  );
}
