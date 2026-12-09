import { useMutation, useQuery } from "@tanstack/react-query";
import { PIPELINE_STAGE_LABELS, type PipelineStage } from "@kyn/shared";
import { Check, Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { FictionalBadge } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog, ErrorState, Field, Input, NativeSelect, Skeleton } from "@/components/ui/primitives";
import { errorMessage, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { SponsorSummary } from "@/lib/types";
import { useInvalidateOutreach, type OpportunityRow } from "./data";

const PROGRAM_SHORT: Record<string, string> = { verified_open: "Verified open program", historical: "Historical sponsor", prospective: "Prospective sponsor", unavailable: "Program unavailable" };
const START_STAGES: PipelineStage[] = ["shortlisted", "ready_to_contact", "contacted", "in_discussion"];

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function NewOpportunityDialog({ open, onOpenChange, creatorId, existingSponsorIds }: { open: boolean; onOpenChange: (o: boolean) => void; creatorId: string; existingSponsorIds: Set<string> }) {
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<SponsorSummary | null>(null);
  const [stage, setStage] = useState<PipelineStage>("shortlisted");
  const term = useDebounced(q.trim(), 250);
  const navigate = useNavigate();
  const refresh = useInvalidateOutreach();
  const listId = useId();
  const key = useKey("sponsors", "search", term);
  const results = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ sponsors: SponsorSummary[] }>(`/sponsors${qs({ q: term, limit: 25 })}`),
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!open) {
      setQ("");
      setSelected(null);
      setStage("shortlisted");
    }
  }, [open]);

  const create = useMutation({
    mutationFn: () => api.post<{ opportunity: OpportunityRow; existed?: boolean }>("/outreach/opportunities", { creatorId, sponsorId: selected!.id, stage }),
    onSuccess: (r) => {
      refresh();
      onOpenChange(false);
      if (r.existed) toast.info(`${selected?.brandName ?? "This sponsor"} is already in your pipeline`);
      else toast.success(`Added ${selected?.brandName ?? "sponsor"} to your pipeline`);
      navigate(`/app/outreach/${r.opportunity.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const sponsors = results.data?.sponsors ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New opportunity"
      description="Pick a sponsor to track. KYN fills in the best published contact pathway and links your latest forecast for it, if you have one."
      className="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => create.mutate()} disabled={!selected} loading={create.isPending}>
            Add to pipeline
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search sponsors by brand, product or category"
            aria-label="Search sponsors"
            aria-controls={listId}
            className="pl-9"
          />
        </div>
        <div id={listId} className="-mx-1 max-h-72 overflow-y-auto px-1">
          {results.error ? (
            <ErrorState error={results.error} onRetry={() => results.refetch()} />
          ) : results.isLoading ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : sponsors.length === 0 ? (
            <div className="rounded-input border border-dashed border-line px-4 py-6 text-center">
              <p className="text-small text-ink">No sponsors match “{term}”.</p>
              <p className="mt-1 text-micro text-ink-2">You can add a brand that isn't in the catalog from Discover.</p>
              <ButtonLink to="/app/discover" variant="link" size="sm" className="mt-2">
                Go to Discover
              </ButtonLink>
            </div>
          ) : (
            <div role="radiogroup" aria-label="Sponsors" className="flex flex-col gap-1">
              {sponsors.map((s) => {
                const isSel = selected?.id === s.id;
                const inPipeline = existingSponsorIds.has(s.id);
                return (
                  <label
                    key={s.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-input border px-3 py-2.5 transition-colors has-[:focus-visible]:shadow-[var(--shadow-focus)]",
                      isSel ? "border-primary bg-primary-soft" : "border-transparent hover-fine:hover:bg-sunken",
                    )}
                  >
                    <input type="radio" name={listId} value={s.id} checked={isSel} onChange={() => setSelected(s)} className="sr-only" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-body font-medium text-ink">{s.brandName}</span>
                        {s.isFictional ? <FictionalBadge /> : null}
                      </span>
                      <span className="mt-0.5 block truncate text-micro text-ink-2">
                        {[PROGRAM_SHORT[s.programStatus] ?? "Prospective sponsor", inPipeline ? "Already in your pipeline" : null, s.description].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <Check className={cn("size-4 shrink-0 text-primary transition-opacity", isSel ? "opacity-100" : "opacity-0")} aria-hidden />
                  </label>
                );
              })}
            </div>
          )}
        </div>
        <Field label="Starting stage" htmlFor="new-opp-stage" hint="Move it along the pipeline as the conversation progresses.">
          <NativeSelect id="new-opp-stage" value={stage} onChange={(e) => setStage(e.target.value as PipelineStage)}>
            {START_STAGES.map((s) => (
              <option key={s} value={s}>
                {PIPELINE_STAGE_LABELS[s]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
    </Dialog>
  );
}
