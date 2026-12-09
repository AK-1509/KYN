import { PIPELINE_STAGE_LABELS } from "@kyn/shared";
import { DropdownMenu as DM } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Calculator, ExternalLink, MoreHorizontal, Send, Trash2 } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { EvidenceBadge, ExpectedValue, FictionalBadge, ForecastStatusBadge, ProgramStatusBadge, Term } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { dateShort, money } from "@/lib/format";
import type { HitlistItem } from "@/lib/types";
import { BrandAvatar, conversionEventLabel, scenariosAreHypothetical, SelectBox } from "../discovery/shared";

export interface RowHandlers {
  onOpen: (i: HitlistItem) => void;
  onRemove: (i: HitlistItem) => void;
  onStartOutreach: (i: HitlistItem) => void;
  selected: Set<string>;
  onToggle: (i: HitlistItem, on: boolean) => void;
  canSelectMore: boolean;
  demo: boolean;
}

const EASE = [0.23, 1, 0.32, 1] as const;
const INTERACTIVE = "a,button,input,select,textarea,[tabindex],[role=menuitem]";

function ActionsMenu({ item, h }: { item: HitlistItem; h: RowHandlers }) {
  const navigate = useNavigate();
  const itemCls = "flex h-9 cursor-default items-center gap-2 rounded-md px-2.5 text-body text-ink outline-none data-[highlighted]:bg-sunken [&_svg]:size-4 [&_svg]:text-ink-2";
  return (
    <DM.Root>
      <DM.Trigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${item.brandName}`}>
          <MoreHorizontal />
        </Button>
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={4} onClick={(e) => e.stopPropagation()} className="kyn-pop z-50 w-52 rounded-[10px] border border-line bg-surface p-1 shadow-raised">
          <DM.Item className={itemCls} onSelect={() => navigate(`/app/analyze/${item.sponsorId}`)}>
            <Calculator /> Analyze
          </DM.Item>
          {item.outreach ? (
            <DM.Item className={itemCls} onSelect={() => navigate(`/app/outreach/${item.outreach!.id}`)}>
              <Send /> Open outreach
            </DM.Item>
          ) : (
            <DM.Item className={itemCls} onSelect={() => h.onStartOutreach(item)}>
              <Send /> Start outreach
            </DM.Item>
          )}
          <DM.Item className={itemCls} onSelect={() => navigate(`/app/discover/${item.sponsorId}`)}>
            <ExternalLink /> Sponsor details
          </DM.Item>
          <DM.Separator className="my-1 h-px bg-line-soft" />
          <DM.Item className={cn(itemCls, "text-negative data-[highlighted]:bg-negative-soft [&_svg]:text-negative")} onSelect={() => h.onRemove(item)}>
            <Trash2 /> Remove from hitlist
          </DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

function BrandButton({ item, h, sub }: { item: HitlistItem; h: RowHandlers; sub?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <BrandAvatar name={item.brandName} />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <button type="button" onClick={() => h.onOpen(item)} className="truncate rounded-sm text-left font-medium text-ink hover:text-primary focus-visible:text-primary">
            {item.brandName}
          </button>
          {h.demo && item.sponsor.isFictional ? <FictionalBadge /> : null}
        </div>
        {sub ? <div className="truncate text-micro text-ink-2">{sub}</div> : null}
      </div>
    </div>
  );
}

function OutreachCell({ item }: { item: HitlistItem }) {
  if (!item.outreach) return <span className="text-micro text-ink-3">Not started</span>;
  return (
    <Link to={`/app/outreach/${item.outreach.id}`} className="inline-flex items-center gap-1.5 text-small text-ink hover:text-primary">
      <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
      {PIPELINE_STAGE_LABELS[item.outreach.stage]}
    </Link>
  );
}

function Conservative({ item }: { item: HitlistItem }) {
  const f = item.forecast;
  const v = f.scenarios.conservative?.netMinor;
  if (v == null) return <span className="text-ink-3">Unavailable</span>;
  return (
    <div className="flex flex-col items-end leading-tight">
      <span>{money(v, f.currency)}</span>
      {scenariosAreHypothetical(f) ? <span className="text-micro text-ink-3">hypothetical</span> : null}
    </div>
  );
}

const epm = (i: HitlistItem) => (i.forecast.epmMinor != null ? money(i.forecast.epmMinor, i.forecast.currency, { cents: true }) : <span className="text-ink-3">—</span>);

const TH = "border-b border-line-soft bg-[#fafbfd] py-2.5 pr-4 text-left text-micro font-medium text-ink-2";
const TD = "border-b border-line-soft pr-4";

/** One ranked conversion family: a table on desktop, stacked cards below md. */
export function FamilySection({ title, description, items, h }: { title: string; description: ReactNode; items: HitlistItem[]; h: RowHandlers }) {
  const reduce = useReducedMotion();
  const layout = reduce ? false : ("position" as const);
  const transition = { duration: 0.24, ease: EASE };
  const rowClick = (i: HitlistItem) => (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    h.onOpen(i);
  };
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-4 pb-3">
        <h2 className="text-lead font-semibold text-ink">
          {title} <span className="tnum ml-1 text-small font-normal text-ink-2">{items.length}</span>
        </h2>
        <p className="text-micro text-ink-2">{description}</p>
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[960px] 2xl:min-w-[1240px] border-separate border-spacing-0 text-small">
          <thead>
            <tr>
              <th scope="col" className={cn(TH, "w-11 pl-4")}>
                <span className="sr-only">Select to compare</span>
              </th>
              <th scope="col" className={cn(TH, "w-12 text-right")}>
                Rank
              </th>
              <th scope="col" className={cn(TH, "min-w-[220px] pl-2")}>
                Sponsor
              </th>
              <th scope="col" className={cn(TH, "hidden w-[140px] 2xl:table-cell")}>
                Program
              </th>
              <th scope="col" className={cn(TH, "w-[110px] text-right")}>
                Expected
              </th>
              <th scope="col" className={cn(TH, "w-[120px] text-right")}>
                Net earnings
              </th>
              <th scope="col" className={cn(TH, "w-[120px] text-right")}>
                <Term help="The lower scenario. Where a funnel step has no supported range, it's a hypothetical −50%, not a calibrated interval.">Conservative</Term>
              </th>
              <th scope="col" className={cn(TH, "hidden w-[90px] text-right 2xl:table-cell")}>
                <Term help="Expected net earnings per 1,000 video views.">EPM</Term>
              </th>
              <th scope="col" className={cn(TH, "w-[160px] pl-4")}>
                Weakest evidence
              </th>
              <th scope="col" className={cn(TH, "w-[130px]")}>
                Forecast
              </th>
              <th scope="col" className={cn(TH, "w-[140px]")}>
                Outreach
              </th>
              <th scope="col" className={cn(TH, "hidden w-[90px] 2xl:table-cell")}>
                Forecasted
              </th>
              <th scope="col" className={cn(TH, "w-12")}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {items.map((it) => {
                const sel = h.selected.has(it.sponsorId);
                return (
                  <motion.tr
                    key={it.hitlistId}
                    layout={layout}
                    transition={transition}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, transition: { duration: 0.15 } }}
                    onClick={rowClick(it)}
                    className={cn("h-14 cursor-pointer bg-surface transition-colors duration-150 hover-fine:hover:bg-[#fafbfd]", sel && "bg-primary-soft/40 hover-fine:hover:bg-primary-soft/60")}
                  >
                    <td className={cn(TD, "pl-4")}>
                      <SelectBox checked={sel} disabled={!sel && !h.canSelectMore} onChange={(on) => h.onToggle(it, on)} label={`Compare ${it.brandName}`} />
                    </td>
                    <td className={cn(TD, "tnum text-right font-semibold text-ink-2")}>{it.rank}</td>
                    <td className={cn(TD, "max-w-0 pl-2")}>
                      <BrandButton item={it} h={h} sub={conversionEventLabel(it.forecast.conversionEvent)} />
                    </td>
                    <td className={cn(TD, "hidden 2xl:table-cell")}>
                      <ProgramStatusBadge status={it.programStatus} />
                    </td>
                    <td className={cn(TD, "tnum text-right font-semibold text-ink")}>
                      <ExpectedValue forecast={it.forecast} />
                    </td>
                    <td className={cn(TD, "tnum text-right")}>
                      <ExpectedValue forecast={it.forecast} field="earnings" />
                    </td>
                    <td className={cn(TD, "tnum text-right")}>
                      <Conservative item={it} />
                    </td>
                    <td className={cn(TD, "tnum hidden text-right 2xl:table-cell")}>{epm(it)}</td>
                    <td className={cn(TD, "pl-4")}>
                      <EvidenceBadge evidence={it.forecast.weakestEvidence} short />
                    </td>
                    <td className={TD}>
                      <ForecastStatusBadge status={it.forecast.status} />
                    </td>
                    <td className={TD}>
                      <OutreachCell item={it} />
                    </td>
                    <td className={cn(TD, "tnum hidden text-micro text-ink-2 2xl:table-cell")}>{dateShort(it.forecastCreatedAt)}</td>
                    <td className={cn(TD, "pr-3 text-right")}>
                      <ActionsMenu item={it} h={h} />
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-2 border-t border-line-soft p-3 md:hidden">
        <AnimatePresence initial={false}>
          {items.map((it) => {
            const sel = h.selected.has(it.sponsorId);
            return (
              <motion.li
                key={it.hitlistId}
                layout={layout}
                transition={transition}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                onClick={rowClick(it)}
                className={cn("cursor-pointer rounded-card border bg-surface p-4", sel ? "border-[#cfc9f3] bg-primary-soft/30" : "border-line")}
              >
                <div className="flex items-start gap-3">
                  <span className="tnum mt-1.5 w-5 shrink-0 text-small font-semibold text-ink-2">{it.rank}</span>
                  <div className="min-w-0 flex-1">
                    <BrandButton item={it} h={h} sub={conversionEventLabel(it.forecast.conversionEvent)} />
                  </div>
                  <SelectBox checked={sel} disabled={!sel && !h.canSelectMore} onChange={(on) => h.onToggle(it, on)} label={`Compare ${it.brandName}`} />
                  <ActionsMenu item={it} h={h} />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <ProgramStatusBadge status={it.programStatus} />
                  <ForecastStatusBadge status={it.forecast.status} />
                  <EvidenceBadge evidence={it.forecast.weakestEvidence} short />
                </div>
                <dl className="tnum mt-3 grid grid-cols-3 gap-3 border-t border-line-soft pt-3">
                  <div className="min-w-0">
                    <dt className="truncate text-micro text-ink-2">Expected</dt>
                    <dd className="text-body font-semibold text-ink">
                      <ExpectedValue forecast={it.forecast} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-micro text-ink-2">Net earnings</dt>
                    <dd className="text-body font-semibold text-ink">
                      <ExpectedValue forecast={it.forecast} field="earnings" />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-micro text-ink-2">Conservative</dt>
                    <dd className="text-body font-semibold text-ink">
                      <Conservative item={it} />
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 flex items-center justify-between gap-2 text-micro text-ink-2">
                  <OutreachCell item={it} />
                  <span>Forecast {dateShort(it.forecastCreatedAt)}</span>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </Card>
  );
}

/** Sponsors without a defensible conversion estimate. Not ranked; lists exactly what's missing. */
export function NeedsDataSection({ items, h }: { items: HitlistItem[]; h: RowHandlers }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-4 pb-3">
        <h2 className="text-lead font-semibold text-ink">
          Needs more data <span className="tnum ml-1 text-small font-normal text-ink-2">{items.length}</span>
        </h2>
        <p className="text-micro text-ink-2">Not ranked until a missing input is added. Add it on the Analyze page.</p>
      </div>
      <ul className="divide-y divide-line-soft border-t border-line-soft">
        <AnimatePresence initial={false}>
          {items.map((it) => (
            <motion.li key={it.hitlistId} exit={{ opacity: 0, transition: { duration: 0.15 } }} className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 sm:w-64 sm:shrink-0">
                <BrandButton item={it} h={h} sub={conversionEventLabel(it.forecast.conversionEvent)} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap gap-1.5">
                  <ProgramStatusBadge status={it.programStatus} />
                  <ForecastStatusBadge status={it.forecast.status} />
                </div>
                <p className="text-micro text-caution">{it.forecast.missing.length ? `Missing: ${it.forecast.missing.join("; ")}` : "A funnel step has no usable evidence yet."}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <OutreachCell item={it} />
                <Link to={`/app/analyze/${it.sponsorId}`} className="press inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-primary-soft px-3 text-small font-medium text-primary hover-fine:hover:bg-[#e4e1f8]">
                  <Calculator className="size-4" aria-hidden /> Add data
                </Link>
                <ActionsMenu item={it} h={h} />
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Card>
  );
}
