import { useMutation } from "@tanstack/react-query";
import { CONVERSION_FAMILIES, CONVERSION_FAMILY_LABELS } from "@kyn/shared";
import type { HitlistSort } from "@kyn/intelligence";
import { Compass, Download, Info, ListChecks, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { familyTitle } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, PageHeader, Select, Skeleton } from "@/components/ui/primitives";
import { errorMessage, useActiveCreator, useAddToHitlist, useHitlist, useInvalidate } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { num } from "@/lib/format";
import type { HitlistItem } from "@/lib/types";
import { useSession } from "@/stores/session";
import { CompareSheet, CompareTray, MAX_COMPARE } from "../discovery/CompareSheet";
import { useStartOutreach } from "../discovery/shared";
import { HitlistDetailSheet } from "./HitlistDetailSheet";
import { FamilySection, NeedsDataSection, type RowHandlers } from "./HitlistSections";
import { RecalculateDialog, type RecalcResult } from "./RecalculateDialog";

const SORTS: Array<{ value: HitlistSort; label: string; phrase: string }> = [
  { value: "expected_sales", label: "Expected conversions", phrase: "expected conversions" },
  { value: "expected_earnings", label: "Expected net earnings", phrase: "expected net earnings" },
  { value: "conservative_earnings", label: "Conservative earnings", phrase: "conservative earnings" },
  { value: "epm", label: "Earnings per 1,000 views", phrase: "earnings per 1,000 views" },
  { value: "evidence", label: "Strongest evidence", phrase: "strength of evidence" },
  { value: "accessibility", label: "Easiest to join", phrase: "how easy the program is to join" },
  { value: "recently_verified", label: "Recently verified", phrase: "most recently verified terms" },
];

function StatTile({ label, value, sub }: { label: string; value: number | undefined; sub: string }) {
  return (
    <Card className="px-4 py-3.5">
      <div className="text-small text-ink-2">{label}</div>
      {value == null ? <Skeleton className="mt-1.5 h-8 w-12" /> : <div className="tnum mt-0.5 text-[26px] leading-8 font-semibold text-ink">{num(value)}</div>}
      <div className="mt-0.5 text-micro text-ink-3">{sub}</div>
    </Card>
  );
}

export default function HitlistPage() {
  const { creator } = useActiveCreator();
  const demo = useSession((s) => s.mode) === "demo";
  const [params, setParams] = useSearchParams();
  const sortParam = params.get("sort");
  const sort: HitlistSort = SORTS.some((s) => s.value === sortParam) ? (sortParam as HitlistSort) : "expected_sales";
  const sortInfo = SORTS.find((s) => s.value === sort)!;
  const setSort = (v: string) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        if (v === "expected_sales") n.delete("sort");
        else n.set("sort", v);
        return n;
      },
      { replace: true },
    );

  const q = useHitlist(creator?.id, sort);
  const d = q.data;
  const invalidate = useInvalidate();
  const add = useAddToHitlist(creator?.id);
  const outreach = useStartOutreach(creator?.id);

  /* Optimistically hidden while a removal is in flight or just finished. */
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const visible = (list: HitlistItem[]) => list.filter((i) => !hidden.has(i.hitlistId));

  const remove = useMutation({
    mutationFn: (i: HitlistItem) => api.del<{ ok: true }>(`/hitlist/${i.hitlistId}`),
    onMutate: (i) => setHidden((s) => new Set(s).add(i.hitlistId)),
    onSuccess: (_r, i) => {
      invalidate("hitlist");
      invalidate("sponsors");
      invalidate("overview");
      setSelected((cur) => cur.filter((c) => c.id !== i.sponsorId));
      toast(`Removed ${i.brandName} from your hitlist`, {
        description: "Undo adds it back with a fresh forecast.",
        action: { label: "Undo", onClick: () => add.mutate({ sponsorId: i.sponsorId, programId: i.forecast.programId, brandName: i.brandName }) },
      });
    },
    onError: (e, i) => {
      setHidden((s) => {
        const n = new Set(s);
        n.delete(i.hitlistId);
        return n;
      });
      toast.error(errorMessage(e));
    },
  });

  const [recalc, setRecalc] = useState<RecalcResult | null>(null);
  const recalculate = useMutation({
    mutationFn: () => api.post<RecalcResult>("/hitlist/recalculate", { creatorId: creator?.id, sort }),
    onSuccess: (r) => {
      invalidate("hitlist");
      invalidate("overview");
      setRecalc({ ...r, phrase: SORTS.find((x) => x.value === sort)?.phrase ?? "expected conversions" });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    if (!creator) return;
    setExporting(true);
    try {
      const csv = await api.text(`/hitlist/export${qs({ creatorId: creator.id, sort })}`);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `kyn-hitlist-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  /* Compare + detail */
  const [selected, setSelected] = useState<Array<{ id: string; name: string }>>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const selectedIds = useMemo(() => new Set(selected.map((s) => s.id)), [selected]);
  const [detail, setDetail] = useState<HitlistItem | null>(null);

  const handlers: RowHandlers = {
    onOpen: setDetail,
    onRemove: (i) => remove.mutate(i),
    onStartOutreach: (i) => outreach.mutate({ sponsorId: i.sponsorId, programId: i.forecast.programId, brandName: i.brandName }),
    selected: selectedIds,
    onToggle: (i, on) =>
      setSelected((cur) => (on ? (cur.length >= MAX_COMPARE || cur.some((c) => c.id === i.sponsorId) ? cur : [...cur, { id: i.sponsorId, name: i.brandName }]) : cur.filter((c) => c.id !== i.sponsorId))),
    canSelectMore: selected.length < MAX_COMPARE,
    demo,
  };

  const families = d ? CONVERSION_FAMILIES.map((f) => ({ f, items: visible(d.groups[f]) })).filter((g) => g.items.length) : [];
  const needs = d ? visible(d.needsMoreData) : [];
  const isEmpty = !!d && families.length === 0 && needs.length === 0;

  return (
    <div className={cn(selected.length && "pb-24")}>
      <PageHeader
        title="Sponsor hitlist"
        description="Sponsors you've saved, each with a stored forecast for one hypothetical campaign. Sales, subscriptions, leads and installs are ranked separately because they aren't the same kind of result."
        actions={
          d && d.total > 0 ? (
            <>
              <Button variant="secondary" onClick={exportCsv} loading={exporting}>
                {exporting ? null : <Download />} Export CSV
              </Button>
              <Button variant="secondary" onClick={() => recalculate.mutate()} loading={recalculate.isPending}>
                {recalculate.isPending ? null : <RefreshCw />} Recalculate
              </Button>
            </>
          ) : null
        }
      />

      {q.error && !d ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : isEmpty ? (
        <Card>
          <EmptyState
            icon={<ListChecks />}
            title="Your hitlist is empty"
            description="Save sponsors from Discover to keep their forecasts here, ranked against others that pay for the same kind of conversion."
            action={
              <ButtonLink to="/app/discover">
                <Compass /> Discover sponsors
              </ButtonLink>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Saved" value={d?.stats.saved} sub="Sponsors on this hitlist" />
            <StatTile label="Contacted" value={d?.stats.contacted} sub="Outreach sent or further along" />
            <StatTile label="With a forecast" value={d?.stats.withForecast} sub="Enough data to estimate conversions" />
            <StatTile label="Scenario-based" value={d?.stats.scenarioBased} sub="Rely on at least one assumption" />
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2">
              <span className="text-small text-ink-2" id="hitlist-sort-label">
                Rank by
              </span>
              <Select value={sort} onValueChange={setSort} options={SORTS.map((s) => ({ value: s.value, label: s.label }))} ariaLabel="Rank by" className="w-[230px]" />
            </div>
            <p className="flex items-center gap-1.5 text-micro text-ink-2">
              <Info className="size-3.5 shrink-0" aria-hidden /> Each conversion type is ranked on its own. Select up to three sponsors to compare.
            </p>
          </div>

          {!d ? (
            <div className="flex flex-col gap-5" aria-busy aria-label="Loading hitlist">
              {[0, 1].map((k) => (
                <Card key={k} className="p-5">
                  <Skeleton className="mb-4 h-5 w-48" />
                  {Array.from({ length: 4 }, (_, i) => (
                    <Skeleton key={i} className="mb-2 h-12" />
                  ))}
                </Card>
              ))}
            </div>
          ) : (
            <div className={cn("flex flex-col gap-5 transition-opacity duration-150", q.isPlaceholderData && "opacity-70")}>
              {families.map(({ f, items }) => (
                <FamilySection
                  key={f}
                  title={familyTitle(f)}
                  description={
                    <>
                      Ranked by {sortInfo.phrase} · payable event: {CONVERSION_FAMILY_LABELS[f].plural}
                    </>
                  }
                  items={items}
                  h={handlers}
                />
              ))}
              {needs.length ? <NeedsDataSection items={needs} h={handlers} /> : null}
              <p className="text-micro text-ink-2">
                Each forecast is for one hypothetical campaign with that sponsor. They're alternatives, so don't add them together. Secured deals and actual results are tracked in Outreach and Campaigns.
              </p>
            </div>
          )}
        </>
      )}

      <CompareTray items={selected} onRemove={(id) => setSelected((c) => c.filter((x) => x.id !== id))} onClear={() => setSelected([])} onCompare={() => setCompareOpen(true)} />
      <CompareSheet open={compareOpen} onOpenChange={setCompareOpen} creatorId={creator?.id} sponsorIds={selected.map((s) => s.id)} />
      <HitlistDetailSheet item={detail} onOpenChange={(o) => !o && setDetail(null)} onRemove={(i) => remove.mutate(i)} onStartOutreach={handlers.onStartOutreach} outreachPending={outreach.isPending} demo={demo} />
      <RecalculateDialog result={recalc} onOpenChange={(o) => !o && setRecalc(null)} />
    </div>
  );
}
