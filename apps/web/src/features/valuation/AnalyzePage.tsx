import type { Forecast } from "@kyn/intelligence";
import { PLACEMENT_LABELS } from "@kyn/shared";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Bookmark, ChevronDown, Columns3, Info, ListPlus, Loader2, Send, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { FictionalBadge, ProgramStatusBadge } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, Dialog, EmptyState, ErrorState, Field, Input, Notice, PageHeader, Skeleton } from "@/components/ui/primitives";
import { errorMessage, useActiveCreator, useAddToHitlist, useHitlist, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateShort } from "@/lib/format";
import { AssumptionsPanel } from "./AssumptionsPanel";
import { CompareSheet } from "./CompareSheet";
import { overridesFromSnapshot, settingsOnly, useEstimate, useForecastContext, useSnapshot, useSponsor, type Overrides } from "./data";
import { MonteCarloCard } from "./MonteCarlo";
import { FunnelCard, KpiRow, ScenarioCard, StatusStrip } from "./Results";
import { CalculatorsCard, SensitivityCard } from "./Sensitivity";
import { SponsorPicker } from "./SponsorPicker";
import { useDebounced } from "./shared";

export default function AnalyzePage() {
  const { id } = useParams();
  const { creator, isLoading, error } = useActiveCreator();
  if (isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  if (error) return <ErrorState error={error} onRetry={() => window.location.reload()} />;
  if (!creator)
    return (
      <EmptyState
        icon={<UserRound />}
        title="Set up your creator profile first"
        description="Forecasts start from your own views and audience. Add your channel to analyze sponsors."
        action={<ButtonLink to="/onboarding">Set up profile</ButtonLink>}
      />
    );
  if (!id) return <SponsorPicker creatorId={creator.id} />;
  return <SponsorWorkspace key={id} creatorId={creator.id} channelName={creator.channelName} sponsorId={id} />;
}

function WorkspaceSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
      <Skeleton className="h-[560px] w-full rounded-card" />
      <div className="space-y-6">
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-72 w-full rounded-card" />
        <Skeleton className="h-60 w-full rounded-card" />
      </div>
    </div>
  );
}

function SponsorWorkspace({ creatorId, channelName, sponsorId }: { creatorId: string; channelName: string; sponsorId: string }) {
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const [params, setParams] = useSearchParams();
  const savedId = params.get("saved");
  // An offer entered on the Analyze page carries its fee and currency as starting assumptions.
  const [overrides, setOverrides] = useState<Overrides>(() => {
    const o: Overrides = {};
    const fee = Number(params.get("fee"));
    if (Number.isInteger(fee) && fee > 0) o.guaranteedFeeMinor = fee;
    const cur = params.get("currency");
    if (cur && /^[A-Z]{3}$/.test(cur)) o.currency = cur;
    return o;
  });
  const debounced = useDebounced(overrides, 150);

  // Restore a saved forecast's assumptions once.
  const snapshot = useSnapshot(savedId);
  const restored = useRef<string | null>(null);
  useEffect(() => {
    const s = snapshot.data?.snapshot;
    if (s && restored.current !== s.id && s.sponsorId === sponsorId) {
      restored.current = s.id;
      setOverrides(overridesFromSnapshot(s.assumptions));
    }
  }, [snapshot.data, sponsorId]);

  const est = useEstimate(creatorId, sponsorId, debounced);
  const base = useEstimate(creatorId, sponsorId, settingsOnly(debounced));
  const sponsorQ = useSponsor(sponsorId);
  const ctx = useForecastContext(creatorId, sponsorId);
  const hitlist = useHitlist(creatorId);
  const addToHitlist = useAddToHitlist(creatorId);

  const forecast: Forecast | null = est.data?.forecast.sponsorId === sponsorId ? est.data.forecast : null;
  const baseline: Forecast | null = base.data?.forecast.sponsorId === sponsorId ? base.data.forecast : null;
  const sponsor = sponsorQ.data?.sponsor ?? null;
  const brandName = sponsor?.brandName ?? "Sponsor";
  const onHitlist = !!hitlist.data && [...Object.values(hitlist.data.groups).flat(), ...hitlist.data.needsMoreData].some((i) => i.sponsorId === sponsorId);

  const [panelOpen, setPanelOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);

  const save = useMutation({
    mutationFn: () => api.post<{ id: string; forecast: Forecast }>("/forecasts/save", { creatorId, sponsorId, assumptions: overrides, label: label.trim() || undefined }),
    onSuccess: (r) => {
      setSaveOpen(false);
      setLabel("");
      invalidate("forecasts");
      toast.success("Forecast saved", {
        description: "Find it under Saved forecasts on the Analyze page.",
        action: { label: "Open", onClick: () => navigate(`/app/analyze/${sponsorId}?saved=${r.id}`) },
      });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const outreach = useMutation({
    mutationFn: () => api.post<{ opportunity: { id: string }; existed?: boolean }>("/outreach/opportunities", { creatorId, sponsorId }),
    onSuccess: (r) => {
      invalidate("outreach");
      toast.success(r.existed ? `You already have an outreach record for ${brandName}` : `Started outreach to ${brandName}`);
      navigate(`/app/outreach/${r.opportunity.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const change = (k: keyof Overrides, v: Overrides[keyof Overrides] | undefined) =>
    setOverrides((o) => {
      const next = { ...o } as Record<string, unknown>;
      if (v === undefined || v === null) delete next[k];
      else next[k] = v;
      return next as Overrides;
    });

  const overrideCount = Object.keys(overrides).length;
  const recalculating = est.isFetching && !!forecast;

  if (sponsorQ.error && !sponsor)
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState error={sponsorQ.error} onRetry={() => sponsorQ.refetch()} />
      </div>
    );

  return (
    <>
      <BackLink />
      <PageHeader
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {sponsorQ.isLoading ? <Skeleton className="h-7 w-40" /> : brandName}
            {sponsor?.isFictional ? <FictionalBadge /> : null}
            {sponsor ? <ProgramStatusBadge status={sponsor.programStatus} /> : null}
          </span>
        }
        description={forecast ? `Hypothetical ${PLACEMENT_LABELS[forecast.assumptions.placement].toLowerCase()} on ${channelName}, measured over ${forecast.inputs.windowDays} days.` : `Hypothetical campaign on ${channelName}.`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setCompareOpen(true)} disabled={!forecast}>
              <Columns3 aria-hidden />
              Compare
            </Button>
            <Button variant="secondary" onClick={() => addToHitlist.mutate({ sponsorId, brandName })} disabled={onHitlist} loading={addToHitlist.isPending}>
              <ListPlus aria-hidden />
              {onHitlist ? "On hitlist" : "Add to hitlist"}
            </Button>
            <Button variant="secondary" onClick={() => outreach.mutate()} loading={outreach.isPending}>
              <Send aria-hidden />
              Start outreach
            </Button>
            <Button onClick={() => setSaveOpen(true)} disabled={!forecast}>
              <Bookmark aria-hidden />
              Save forecast
            </Button>
          </>
        }
      />

      {savedId && snapshot.data ? (
        <Notice tone="primary" className="mb-4" icon={<Bookmark aria-hidden />}>
          Restored the assumptions from {snapshot.data.snapshot.label ? `“${snapshot.data.snapshot.label}”` : "a saved forecast"}, saved {dateShort(snapshot.data.snapshot.createdAt)}. Numbers are recalculated with today's evidence, so they can differ from the saved version.{" "}
          <button
            type="button"
            className="font-medium underline underline-offset-2"
            onClick={() => {
              params.delete("saved");
              setParams(params, { replace: true });
            }}
          >
            Dismiss
          </button>
        </Notice>
      ) : null}

      {!forecast && est.isLoading ? (
        <WorkspaceSkeleton />
      ) : !forecast ? (
        <div className="space-y-3">
          <ErrorState error={est.error ?? new Error("This forecast couldn't be calculated.")} onRetry={() => est.refetch()} />
          {overrideCount ? (
            <div className="text-center">
              <Button variant="ghost" onClick={() => setOverrides({})}>
                Reset assumptions
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <aside aria-label="Assumptions" className="lg:sticky lg:top-4">
            <Card className="overflow-hidden">
              <button type="button" className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left lg:hidden" aria-expanded={panelOpen} onClick={() => setPanelOpen((o) => !o)}>
                <span>
                  <span className="block text-lead font-semibold text-ink">Assumptions</span>
                  <span className="block text-micro text-ink-2">{overrideCount ? `${overrideCount} set by you` : "Evidence-based defaults"}</span>
                </span>
                <ChevronDown className={cn("size-5 text-ink-3 transition-transform duration-200 ease-[var(--ease-out)]", panelOpen && "rotate-180")} aria-hidden />
              </button>
              <div className={cn("lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto", panelOpen ? "block border-t border-line-soft lg:border-t-0" : "hidden")}>
                <AssumptionsPanel forecast={forecast} baseline={baseline} overrides={overrides} sponsor={sponsor} onChange={change} onResetAll={() => setOverrides({})} />
              </div>
            </Card>
          </aside>

          <div className="flex min-w-0 flex-col gap-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-title font-semibold text-ink">Forecast</h2>
              <span className="inline-flex h-5 items-center gap-1.5 text-micro text-ink-2" aria-live="polite">
                {recalculating ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    Recalculating
                  </>
                ) : est.error ? (
                  <span className="text-negative">Couldn't update: {errorMessage(est.error)}</span>
                ) : null}
              </span>
            </div>
            <KpiRow forecast={forecast} />
            <StatusStrip forecast={forecast} />
            <div className="grid gap-6 2xl:grid-cols-2">
              <FunnelCard forecast={forecast} />
              <ScenarioCard forecast={forecast} />
            </div>
            <SensitivityCard forecast={forecast} />
            <CalculatorsCard forecast={forecast} />
            <MonteCarloCard forecast={forecast} context={ctx.data} contextLoading={ctx.isLoading} />
            <Notice icon={<Info aria-hidden />}>
              Forecasts are estimates for a hypothetical campaign, not guarantees. KYN has not validated how accurate they are. Each number shows the evidence behind it, and your own campaign results are the best way to improve them.
            </Notice>
          </div>
        </div>
      )}

      <Dialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        title="Save forecast"
        description="Keeps an immutable snapshot of this forecast with its assumptions and evidence."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaveOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} loading={save.isPending}>
              Save
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Field label="Label (optional)" htmlFor="kyn-save-label" hint={`For example “${brandName}, 2 integrations, 12% commission”.`}>
            <Input id="kyn-save-label" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} autoFocus />
          </Field>
        </form>
      </Dialog>

      {forecast ? <CompareSheet open={compareOpen} onOpenChange={setCompareOpen} creatorId={creatorId} sponsorId={sponsorId} brandName={brandName} overrides={overrides} /> : null}
    </>
  );
}

function BackLink() {
  return (
    <Link to="/app/analyze" className="mb-3 inline-flex items-center gap-1.5 text-small font-medium text-ink-2 hover-fine:hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden />
      All sponsors
    </Link>
  );
}
