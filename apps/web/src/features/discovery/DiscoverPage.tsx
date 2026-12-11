import { useQuery } from "@tanstack/react-query";
import { COMPENSATION_MODELS, CONVERSION_FAMILIES, CONVERSION_FAMILY_LABELS, INDUSTRIES, INDUSTRY_LABELS, PROGRAM_STATUS_LABELS, VERTICALS, verticalLabel, type ConversionFamily, type Industry } from "@kyn/shared";
import { Check, Compass, Info, Loader2, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, NativeSelect, Notice, PageHeader } from "@/components/ui/primitives";
import { NewChannelNotice } from "@/features/audience/NewChannelNotice";
import { keepPreviousData, useActiveCreator, useAddToHitlist, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { SponsorSummary } from "@/lib/types";
import { useSession } from "@/stores/session";
import { AddSponsorDialog } from "./AddSponsorDialog";
import { CompareSheet, CompareTray, MAX_COMPARE } from "./CompareSheet";
import { RecommendedStrip } from "./RecommendedStrip";
import { compensationLabel, MARKET_LABELS, PROGRAM_TYPE_LABELS } from "./shared";
import { DEFAULT_DIR, SORT_KEYS, SORT_LABELS, sortSponsors, type SortDir, type SortKey } from "./sorting";
import { ResultsSkeleton, SponsorCards, SponsorTable } from "./SponsorResults";

const FILTER_KEYS = ["q", "industry", "vertical", "status", "type", "comp", "market", "family", "contact", "forecast"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

const STATUS_OPTIONS = (["verified_open", "historical", "prospective"] as const).map((s) => ({ value: s, label: PROGRAM_STATUS_LABELS[s] }));

function FilterSelect({ label, value, onChange, children, className }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode; className?: string }) {
  return (
    <NativeSelect
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn("h-9 w-full text-small md:w-auto md:max-w-[220px]", value ? "border-[#cfc9f3] bg-primary-soft/40 font-medium text-ink" : "text-ink-2", className)}
    >
      {children}
    </NativeSelect>
  );
}

function ToggleChip({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={cn(
        "press inline-flex min-h-9 w-full items-center gap-1.5 rounded-input border px-3 py-1.5 text-left text-small transition-colors duration-150 md:w-auto md:whitespace-nowrap",
        on ? "border-[#cfc9f3] bg-primary-soft/40 font-medium text-ink" : "border-line bg-surface text-ink-2 hover-fine:hover:border-[#c9cfdc] hover-fine:hover:text-ink",
      )}
    >
      <span className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors", on ? "border-primary bg-primary text-white" : "border-[#c9cfdc] bg-surface")} aria-hidden>
        {on ? <Check className="size-3" strokeWidth={3} /> : null}
      </span>
      {children}
    </button>
  );
}

export default function DiscoverPage() {
  const { creator } = useActiveCreator();
  const mode = useSession((s) => s.mode);
  const demo = mode === "demo";
  const [params, setParams] = useSearchParams();
  const get = (k: FilterKey | "sort" | "dir") => params.get(k) ?? "";

  const setMany = (entries: Partial<Record<FilterKey | "sort" | "dir", string>>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(entries)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );

  /* Search: local input, debounced into the URL. */
  const urlQ = get("q");
  const [qInput, setQInput] = useState(urlQ);
  const lastPushed = useRef(urlQ);
  useEffect(() => {
    if (urlQ !== lastPushed.current) {
      lastPushed.current = urlQ;
      setQInput(urlQ);
    }
  }, [urlQ]);
  useEffect(() => {
    const t = setTimeout(() => {
      const v = qInput.trim();
      if (v !== lastPushed.current) {
        lastPushed.current = v;
        setMany({ q: v });
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qInput]);

  const industry = get("industry");
  const vertical = get("vertical");
  const family = get("family") as ConversionFamily | "";
  const sort: SortKey = (SORT_KEYS as readonly string[]).includes(get("sort")) ? (get("sort") as SortKey) : "brand";
  const dir: SortDir = get("dir") === "asc" || get("dir") === "desc" ? (get("dir") as SortDir) : DEFAULT_DIR[sort];

  const apiParams = {
    creatorId: creator?.id,
    q: urlQ || undefined,
    industry: industry || undefined,
    vertical: vertical || undefined,
    status: get("status") || undefined,
    programType: get("type") || undefined,
    compensation: get("comp") || undefined,
    market: get("market") || undefined,
    hasContact: get("contact") === "1" ? true : undefined,
    hasForecast: get("forecast") === "1" ? true : undefined,
  };
  const key = useKey("sponsors", "list", apiParams);
  const q = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ sponsors: SponsorSummary[]; total: number }>(`/sponsors${qs(apiParams)}`),
    enabled: !!creator,
    placeholderData: keepPreviousData,
  });

  const rows = useMemo(() => {
    const all = q.data?.sponsors ?? [];
    return family ? all.filter((s) => s.forecast?.family === family) : all;
  }, [q.data, family]);
  const allGroups = useMemo(() => sortSponsors(rows, sort, dir), [rows, sort, dir]);
  // Show results a page at a time (the full catalog is long on a phone); a new query starts over.
  const PAGE = 40;
  const [limit, setLimit] = useState(PAGE);
  const resetKey = `${qs(apiParams)}|${family}|${sort}|${dir}`;
  const [seenKey, setSeenKey] = useState(resetKey);
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setLimit(PAGE);
  }
  const groups = useMemo(() => {
    let left = limit;
    return allGroups
      .map((g) => {
        const rowsShown = g.rows.slice(0, Math.max(0, left));
        left -= rowsShown.length;
        return { ...g, rows: rowsShown, total: g.rows.length };
      })
      .filter((g) => g.rows.length > 0);
  }, [allGroups, limit]);
  const hiddenCount = Math.max(0, rows.length - limit);

  const activeCount = FILTER_KEYS.filter((k) => !!get(k)).length;
  const clearAll = () => {
    lastPushed.current = "";
    setQInput("");
    setMany(Object.fromEntries(FILTER_KEYS.map((k) => [k, ""])));
  };
  const onSort = (k: SortKey) => {
    const nextDir = sort === k ? (dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[k];
    setMany({ sort: k === "brand" && nextDir === "asc" ? "" : k, dir: nextDir === DEFAULT_DIR[k] ? "" : nextDir });
  };

  const verticalOptions = industry ? VERTICALS[industry as Industry] ?? [] : INDUSTRIES.flatMap((i) => VERTICALS[i]);

  /* Compare selection */
  const [selected, setSelected] = useState<Array<{ id: string; name: string }>>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const selectedIds = useMemo(() => new Set(selected.map((s) => s.id)), [selected]);
  const toggle = (s: SponsorSummary, on: boolean) => setSelected((cur) => (on ? (cur.length >= MAX_COMPARE || cur.some((c) => c.id === s.id) ? cur : [...cur, { id: s.id, name: s.brandName }]) : cur.filter((c) => c.id !== s.id)));

  const add = useAddToHitlist(creator?.id);
  const addingId = add.isPending ? (add.variables?.sponsorId ?? null) : null;
  const onAdd = (s: SponsorSummary) => add.mutate({ sponsorId: s.id, programId: s.program?.id ?? null, brandName: s.brandName });

  const [addOpen, setAddOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const resultsProps = { groups, sort, dir, onSort, selected: selectedIds, onToggle: toggle, canSelectMore: selected.length < MAX_COMPARE, onAdd, addingId, demo };
  const showing = rows.length;

  return (
    <div className={cn(selected.length && "pb-24")}>
      <PageHeader
        title="Discover sponsors"
        description={
          creator
            ? `Browse brands with creator programs. Each row includes a forecast of one hypothetical campaign for ${creator.channelName}, so you can see what a partnership might realistically produce.`
            : "Browse brands with creator programs and see a forecast for one hypothetical campaign each."
        }
        actions={
          <Button onClick={() => setAddOpen(true)}>
            <Plus /> Add a sponsor
          </Button>
        }
      />

      <NewChannelNotice creator={creator} className="mb-5" />
      {creator && activeCount === 0 ? <RecommendedStrip creatorId={creator.id} demo={demo} /> : null}

      <Card className="overflow-hidden">
        {/* Filters */}
        <div className="flex flex-col gap-3 border-b border-line-soft p-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <input
                type="search"
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                placeholder="Search brands, products or categories"
                aria-label="Search sponsors"
                className="h-9 w-full rounded-input border border-line bg-surface pr-9 pl-9 text-body text-ink transition-[border-color,box-shadow] duration-150 placeholder:text-ink-3 hover-fine:hover:border-[#c9cfdc] focus:border-primary focus:shadow-[var(--shadow-focus)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {qInput ? (
                <button type="button" onClick={() => setQInput("")} className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-md text-ink-3 hover-fine:hover:bg-sunken hover-fine:hover:text-ink" aria-label="Clear search">
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
            <Button variant="secondary" className="md:hidden" aria-expanded={filtersOpen} aria-controls="discover-filters" onClick={() => setFiltersOpen((o) => !o)}>
              <SlidersHorizontal /> Filters
              {activeCount - (urlQ ? 1 : 0) > 0 ? <span className="tnum grid size-5 place-items-center rounded-full bg-primary text-[11px] text-white">{activeCount - (urlQ ? 1 : 0)}</span> : null}
            </Button>
          </div>

          <div id="discover-filters" className={cn("grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center", !filtersOpen && "hidden md:flex")}>
            <FilterSelect
              label="Industry"
              value={industry}
              onChange={(v) => setMany({ industry: v, vertical: v && vertical && !(VERTICALS[v as Industry] ?? []).includes(vertical) ? "" : vertical })}
            >
              <option value="">All industries</option>
              {INDUSTRIES.map((i) => (
                <option key={i} value={i}>
                  {INDUSTRY_LABELS[i]}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Product category" value={vertical} onChange={(v) => setMany({ vertical: v })}>
              <option value="">All categories</option>
              {verticalOptions.map((v) => (
                <option key={v} value={v}>
                  {verticalLabel(v)}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Program status" value={get("status")} onChange={(v) => setMany({ status: v })}>
              <option value="">Any program status</option>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Program type" value={get("type")} onChange={(v) => setMany({ type: v })}>
              <option value="">Any program type</option>
              {Object.entries(PROGRAM_TYPE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Compensation model" value={get("comp")} onChange={(v) => setMany({ comp: v })}>
              <option value="">Any compensation</option>
              {COMPENSATION_MODELS.filter((m) => m !== "unknown").map((m) => (
                <option key={m} value={m}>
                  {compensationLabel(m)}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Market" value={get("market")} onChange={(v) => setMany({ market: v })}>
              <option value="">Any market</option>
              {Object.entries(MARKET_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Conversion type" value={family} onChange={(v) => setMany({ family: v })}>
              <option value="">Any conversion type</option>
              {CONVERSION_FAMILIES.map((f) => (
                <option key={f} value={f}>
                  {CONVERSION_FAMILY_LABELS[f].title}
                </option>
              ))}
            </FilterSelect>
            <ToggleChip on={get("contact") === "1"} onChange={(on) => setMany({ contact: on ? "1" : "" })}>
              Has contact pathway
            </ToggleChip>
            <ToggleChip on={get("forecast") === "1"} onChange={(on) => setMany({ forecast: on ? "1" : "" })}>
              Has forecast
            </ToggleChip>
            {activeCount ? (
              <Button variant="ghost" size="sm" onClick={clearAll} className="col-span-2 justify-self-start md:ml-auto">
                <X /> Clear all
              </Button>
            ) : null}
          </div>
        </div>

        {/* Result meta */}
        {q.data ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line-soft px-4 py-2.5">
            <p className="tnum flex items-center gap-2 text-small text-ink-2" aria-live="polite">
              {showing === 1 ? "1 sponsor" : `${showing.toLocaleString("en-US")} sponsors`}
              {q.isFetching ? <Loader2 className="size-3.5 animate-spin text-ink-3" aria-label="Updating" /> : null}
            </p>
            <label className="ml-auto flex items-center gap-2 text-small text-ink-2 md:hidden">
              Sort
              <NativeSelect
                value={sort}
                onChange={(e) => {
                  const k = e.target.value as SortKey;
                  setMany({ sort: k === "brand" ? "" : k, dir: "" });
                }}
                className="h-8 w-auto text-small"
              >
                {SORT_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {SORT_LABELS[k]}
                  </option>
                ))}
              </NativeSelect>
            </label>
          </div>
        ) : null}

        {sort === "conversions" && rows.length ? (
          <div className="border-b border-line-soft px-4 py-3">
            <Notice tone="primary" icon={<Info />}>
              {family
                ? `Ranked by expected ${CONVERSION_FAMILY_LABELS[family].plural}. Only sponsors that pay for this kind of conversion are shown, so the ranking compares like with like.`
                : "Grouped by conversion type. A sale, a subscription, a lead and an app install are different events, so expected conversions are only ranked within each group. Filter by conversion type to see one group."}
            </Notice>
          </div>
        ) : null}

        {/* Results */}
        {q.error && !q.data ? (
          <div className="p-4">
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          </div>
        ) : !q.data ? (
          <ResultsSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Compass />}
            title="No sponsors match these filters"
            description="Try removing a filter or searching for a broader term. If a brand you have in mind isn't in the catalog, you can add it yourself."
            action={
              <>
                {activeCount ? (
                  <Button variant="secondary" onClick={clearAll}>
                    Clear filters
                  </Button>
                ) : null}
                <Button onClick={() => setAddOpen(true)}>
                  <Plus /> Add a sponsor
                </Button>
              </>
            }
          />
        ) : (
          <div className={cn("transition-opacity duration-150", q.isPlaceholderData && "opacity-60")}>
            <div className="hidden md:block">
              <SponsorTable {...resultsProps} />
            </div>
            <div className="p-3 md:hidden">
              <SponsorCards {...resultsProps} />
            </div>
            {hiddenCount > 0 ? (
              <div className="flex flex-col items-center gap-1 border-t border-line-soft px-4 py-4">
                <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>
                  Show {Math.min(PAGE, hiddenCount)} more
                </Button>
                <span className="text-micro text-ink-2">
                  Showing {limit} of {rows.length}
                </span>
              </div>
            ) : null}
          </div>
        )}
      </Card>

      {q.data && rows.length ? <p className="mt-3 text-micro text-ink-2">Forecasts are estimates for one hypothetical campaign per sponsor, not guarantees, and each sponsor is an alternative to the others. Select up to three to compare them side by side.</p> : null}

      <CompareTray items={selected} onRemove={(id) => setSelected((c) => c.filter((x) => x.id !== id))} onClear={() => setSelected([])} onCompare={() => setCompareOpen(true)} />
      <CompareSheet open={compareOpen} onOpenChange={setCompareOpen} creatorId={creator?.id} sponsorIds={selected.map((s) => s.id)} />
      <AddSponsorDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}
