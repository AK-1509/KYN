import { Check, Plus } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { EvidenceBadge, ExpectedValue, familyTitle, FictionalBadge, ForecastStatusBadge, ProgramStatusBadge } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Badge, Tooltip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import type { SponsorSummary } from "@/lib/types";
import { BrandAvatar, conversionEventLabel, SelectBox, SortHeader, verticalsText } from "./shared";
import { SORT_LABELS, type ResultGroup, type SortDir, type SortKey } from "./sorting";

export interface ResultsProps {
  groups: ResultGroup[];
  sort: SortKey;
  dir: SortDir;
  onSort: (k: SortKey) => void;
  selected: Set<string>;
  onToggle: (s: SponsorSummary, on: boolean) => void;
  canSelectMore: boolean;
  onAdd: (s: SponsorSummary) => void;
  addingId: string | null;
  demo: boolean;
}

const INTERACTIVE = "a,button,input,select,textarea,[tabindex]";

function useRowNav() {
  const navigate = useNavigate();
  return (id: string) => (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return;
    navigate(`/app/discover/${id}`);
  };
}

function BrandCell({ s, demo }: { s: SponsorSummary; demo: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <BrandAvatar name={s.brandName} />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <Link to={`/app/discover/${s.id}`} className="truncate font-medium text-ink hover:text-primary focus-visible:text-primary">
            {s.brandName}
          </Link>
          {demo && s.isFictional ? <FictionalBadge /> : null}
          {s.isUserSubmitted ? (
            <Badge tone="neutral" className="shrink-0">
              Yours
            </Badge>
          ) : null}
        </div>
        <div className="truncate text-micro text-ink-2" title={verticalsText(s.productVerticals)}>
          {verticalsText(s.productVerticals) || "No category"}
        </div>
      </div>
    </div>
  );
}

function SaveButton({ s, onAdd, adding }: { s: SponsorSummary; onAdd: (s: SponsorSummary) => void; adding: boolean }) {
  if (s.saved)
    return (
      <Link to="/app/hitlist" className="inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2 text-small font-medium text-positive hover-fine:hover:bg-positive-soft" aria-label={`${s.brandName} is saved. Open hitlist`}>
        <Check className="size-4" aria-hidden /> Saved
      </Link>
    );
  return (
    <Button variant="secondary" size="sm" loading={adding} onClick={() => onAdd(s)} aria-label={`Add ${s.brandName} to hitlist`}>
      {adding ? null : <Plus />} Add
    </Button>
  );
}

function ConversionsCell({ s }: { s: SponsorSummary }) {
  if (!s.forecast) return <span className="text-ink-3">—</span>;
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="font-semibold text-ink">
        <ExpectedValue forecast={s.forecast} />
      </span>
      <span className="text-micro text-ink-3">{s.forecast.payableEventLabel}</span>
    </div>
  );
}

function ForecastCell({ s }: { s: SponsorSummary }) {
  if (!s.forecast) return <span className="text-micro text-ink-3">No forecast</span>;
  if (s.forecast.status === "needs_more_data" && s.forecast.missing.length)
    return (
      <Tooltip content={`Missing: ${s.forecast.missing.join("; ")}`}>
        <span tabIndex={0} className="inline-flex rounded-full">
          <Badge tone="caution">Needs more data</Badge>
        </span>
      </Tooltip>
    );
  return <ForecastStatusBadge status={s.forecast.status} />;
}

const COLS: Array<{ key: SortKey | null; label: string; align?: "right"; className: string }> = [
  { key: "brand", label: "Sponsor", className: "min-w-[260px] pl-2" },
  { key: "status", label: "Program", className: "w-[150px]" },
  { key: null, label: "Pays for", className: "w-[150px]" },
  { key: "conversions", label: "Expected conversions", align: "right", className: "w-[150px]" },
  { key: "earnings", label: "Expected earnings", align: "right", className: "w-[140px]" },
  { key: "evidence", label: "Weakest evidence", className: "w-[170px] pl-6" },
  { key: "forecast", label: "Forecast", className: "w-[150px]" },
];

export function SponsorTable({ groups, sort, dir, onSort, selected, onToggle, canSelectMore, onAdd, addingId, demo }: ResultsProps) {
  const rowNav = useRowNav();
  const colCount = COLS.length + 2;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-small">
        <caption className="sr-only">Sponsors, sorted by {SORT_LABELS[sort].toLowerCase()}. Select up to three to compare.</caption>
        <thead>
          <tr className="text-left text-micro text-ink-2">
            <th scope="col" className="sticky top-0 z-[1] w-11 border-b border-line-soft bg-[#fafbfd] py-2.5 pl-4">
              <span className="sr-only">Select to compare</span>
            </th>
            {COLS.map((c) => (
              <th
                key={c.label}
                scope="col"
                aria-sort={c.key && c.key === sort ? (dir === "asc" ? "ascending" : "descending") : undefined}
                className={cn("sticky top-0 z-[1] border-b border-line-soft bg-[#fafbfd] py-2.5 pr-4 font-medium", c.align === "right" && "text-right", c.className)}
              >
                {c.key ? (
                  <SortHeader active={sort === c.key} dir={dir} onClick={() => onSort(c.key!)} align={c.align}>
                    {c.label}
                  </SortHeader>
                ) : (
                  c.label
                )}
              </th>
            ))}
            <th scope="col" className="sticky top-0 z-[1] w-[120px] border-b border-line-soft bg-[#fafbfd] py-2.5 pr-4 text-right font-medium">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key}>
            {g.title ? (
              <tr>
                <th scope="rowgroup" colSpan={colCount} className="border-b border-line-soft bg-surface px-4 pt-5 pb-2 text-left">
                  <span className="text-small font-semibold text-ink">{g.title}</span>
                  <span className="tnum ml-2 text-micro font-normal text-ink-2">
                    {g.total ?? g.rows.length} · {g.description}
                  </span>
                </th>
              </tr>
            ) : null}
            {g.rows.map((s, i) => {
              const isSel = selected.has(s.id);
              return (
                <tr key={s.id} onClick={rowNav(s.id)} className={cn("group h-14 cursor-pointer transition-colors duration-150 hover-fine:hover:bg-[#fafbfd]", isSel && "bg-primary-soft/40 hover-fine:hover:bg-primary-soft/60")}>
                  <td className="border-b border-line-soft pl-4">
                    <SelectBox checked={isSel} disabled={!isSel && !canSelectMore} onChange={(on) => onToggle(s, on)} label={`Compare ${s.brandName}`} />
                  </td>
                  <td className="max-w-0 border-b border-line-soft pr-4 pl-2">
                    <div className="flex items-center gap-3">
                      {g.family ? <span className="tnum w-5 shrink-0 text-right text-micro text-ink-3">{i + 1}</span> : null}
                      <BrandCell s={s} demo={demo} />
                    </div>
                  </td>
                  <td className="border-b border-line-soft pr-4">
                    <ProgramStatusBadge status={s.programStatus} />
                  </td>
                  <td className="border-b border-line-soft pr-4">
                    <div className="leading-tight text-ink">{conversionEventLabel(s.program?.conversionEvent ?? s.forecast?.conversionEvent)}</div>
                    {s.forecast ? <div className="text-micro text-ink-3">{familyTitle(s.forecast.family)}</div> : null}
                  </td>
                  <td className="tnum border-b border-line-soft pr-4 text-right">
                    <ConversionsCell s={s} />
                  </td>
                  <td className="tnum border-b border-line-soft pr-4 text-right">{s.forecast ? <ExpectedValue forecast={s.forecast} field="earnings" /> : <span className="text-ink-3">—</span>}</td>
                  <td className="border-b border-line-soft pr-4 pl-6">{s.forecast ? <EvidenceBadge evidence={s.forecast.weakestEvidence} short /> : <span className="text-ink-3">—</span>}</td>
                  <td className="border-b border-line-soft pr-4">
                    <ForecastCell s={s} />
                  </td>
                  <td className="border-b border-line-soft pr-4 text-right">
                    <SaveButton s={s} onAdd={onAdd} adding={addingId === s.id} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function CardStat({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-micro text-ink-2">{label}</dt>
      <dd className="tnum mt-0.5 text-body font-semibold text-ink">{children}</dd>
    </div>
  );
}

/** Stacked cards for small screens (< md). */
export function SponsorCards({ groups, selected, onToggle, canSelectMore, onAdd, addingId, demo }: ResultsProps) {
  const rowNav = useRowNav();
  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.title ?? "Sponsors"}>
          {g.title ? (
            <h3 className="mb-2 px-1 text-small font-semibold text-ink">
              {g.title} <span className="tnum font-normal text-ink-2">· {g.total ?? g.rows.length}</span>
            </h3>
          ) : null}
          <ul className="flex flex-col gap-2">
            {g.rows.map((s, i) => {
              const isSel = selected.has(s.id);
              return (
                <li key={s.id} onClick={rowNav(s.id)} className={cn("cursor-pointer rounded-card border bg-surface p-4 shadow-card transition-colors", isSel ? "border-[#cfc9f3] bg-primary-soft/30" : "border-line")}>
                  <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      {g.family ? <span className="tnum mt-2 w-4 shrink-0 text-micro text-ink-3">{i + 1}</span> : null}
                      <BrandCell s={s} demo={demo} />
                    </div>
                    <SelectBox checked={isSel} disabled={!isSel && !canSelectMore} onChange={(on) => onToggle(s, on)} label={`Compare ${s.brandName}`} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <ProgramStatusBadge status={s.programStatus} />
                    {s.forecast ? <EvidenceBadge evidence={s.forecast.weakestEvidence} short /> : null}
                    <ForecastCell s={s} />
                  </div>
                  {s.forecast ? (
                    <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line-soft pt-3">
                      <CardStat label={`Expected ${s.forecast.payableEventLabel}`}>
                        <ExpectedValue forecast={s.forecast} />
                      </CardStat>
                      <CardStat label="Expected earnings">
                        <ExpectedValue forecast={s.forecast} field="earnings" />
                      </CardStat>
                    </dl>
                  ) : null}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="truncate text-micro text-ink-2">Pays for: {conversionEventLabel(s.program?.conversionEvent ?? s.forecast?.conversionEvent)}</span>
                    <SaveButton s={s} onAdd={onAdd} adding={addingId === s.id} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function ResultsSkeleton() {
  return (
    <div aria-busy aria-label="Loading sponsors">
      <div className="hidden md:block">
        <div className="h-10 border-b border-line-soft bg-[#fafbfd]" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-14 items-center gap-4 border-b border-line-soft px-4">
            <span className="size-4 rounded bg-sunken" />
            <div className="flex w-[260px] items-center gap-3">
              <span className="skeleton size-8 rounded-input" />
              <div className="flex flex-col gap-1.5">
                <span className="skeleton h-3.5 w-32 rounded" />
                <span className="skeleton h-3 w-44 rounded" />
              </div>
            </div>
            <span className="skeleton h-[22px] w-24 rounded-full" />
            <span className="skeleton ml-6 h-3.5 w-20 rounded" />
            <span className="skeleton ml-auto h-3.5 w-12 rounded" />
            <span className="skeleton ml-10 h-3.5 w-16 rounded" />
            <span className="skeleton ml-10 h-[22px] w-24 rounded-full" />
            <span className="skeleton ml-4 h-[22px] w-20 rounded-full" />
            <span className="skeleton ml-6 h-8 w-16 rounded-[7px]" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 p-3 md:hidden">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-44 rounded-card" />
        ))}
      </div>
    </div>
  );
}
