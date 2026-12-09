import { PIPELINE_STAGES, type PipelineStage } from "@kyn/shared";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { FictionalBadge } from "@/components/kyn";
import { cn } from "@/lib/cn";
import { dateShort } from "@/lib/format";
import type { OpportunityListItem } from "./data";
import { ContactLine, ForecastLine, StageSelect, securedTermsText } from "./parts";

type SortKey = "brand" | "stage" | "followUp" | "lastContact" | "updated";
const STAGE_ORDER = new Map(PIPELINE_STAGES.map((s, i) => [s, i]));

function compare(a: OpportunityListItem, b: OpportunityListItem, key: SortKey): number {
  const nullLast = (x: string | null | undefined, y: string | null | undefined) => (x === y ? 0 : x == null ? 1 : y == null ? -1 : x < y ? -1 : 1);
  switch (key) {
    case "brand":
      return a.brandName.localeCompare(b.brandName);
    case "stage":
      return (STAGE_ORDER.get(a.stage) ?? 0) - (STAGE_ORDER.get(b.stage) ?? 0);
    case "followUp":
      return nullLast(a.nextTask?.dueDate, b.nextTask?.dueDate);
    case "lastContact":
      return nullLast(a.lastContactedAt, b.lastContactedAt);
    case "updated":
      return a.updatedAt < b.updatedAt ? -1 : a.updatedAt > b.updatedAt ? 1 : 0;
  }
}

export function OpportunityTable({ items, fictional, onMove }: { items: OpportunityListItem[]; fictional: Set<string>; onMove: (o: OpportunityListItem, s: PipelineStage) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "updated", dir: "desc" });
  const rows = useMemo(() => {
    const r = [...items].sort((a, b) => compare(a, b, sort.key));
    // Nulls stay last in both directions for date columns.
    if (sort.dir === "desc") {
      if (sort.key === "followUp" || sort.key === "lastContact") {
        const val = (o: OpportunityListItem) => (sort.key === "followUp" ? o.nextTask?.dueDate : o.lastContactedAt);
        const withV = r.filter((o) => val(o) != null).reverse();
        return [...withV, ...r.filter((o) => val(o) == null)];
      }
      return r.reverse();
    }
    return r;
  }, [items, sort]);

  const header = (key: SortKey, label: string, className?: string) => {
    const activeKey = sort.key === key;
    return (
      <th scope="col" aria-sort={activeKey ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("h-10 px-3 text-left font-medium", className)}>
        <button
          type="button"
          onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : s.key === key ? "asc" : key === "brand" || key === "stage" || key === "followUp" ? "asc" : "desc" }))}
          className={cn("-mx-1 inline-flex items-center gap-1 rounded px-1 transition-colors hover-fine:hover:text-ink", activeKey && "text-ink")}
        >
          {label}
          {activeKey ? sort.dir === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden /> : <ChevronsUpDown className="size-3.5 opacity-50" aria-hidden />}
        </button>
      </th>
    );
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-card border border-line bg-surface shadow-card md:block">
        <table className="w-full min-w-[960px] border-collapse text-small">
          <thead className="border-b border-line bg-[#fbfbfe] text-micro text-ink-2">
            <tr>
              {header("brand", "Brand", "w-[22%] pl-5")}
              {header("stage", "Stage", "w-[170px]")}
              <th scope="col" className="h-10 px-3 text-left font-medium">
                Contact
              </th>
              {header("followUp", "Next follow-up")}
              {header("lastContact", "Last contacted")}
              <th scope="col" className="h-10 px-3 text-left font-medium">
                Forecast or secured terms
              </th>
              {header("updated", "Updated", "pr-5")}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const due = o.nextTask?.dueDate;
              const secured = securedTermsText(o, o.agreedCurrency ?? o.forecast?.currency);
              return (
                <tr key={o.id} className="border-b border-line-soft transition-colors last:border-0 hover-fine:hover:bg-[#fbfbfe]">
                  <td className="py-3 pr-3 pl-5 align-middle">
                    <Link to={`/app/outreach/${o.id}`} className="font-semibold text-ink hover-fine:hover:text-primary">
                      {o.brandName}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      {fictional.has(o.sponsorId) ? <FictionalBadge /> : null}
                      {o.optedOut ? <span className="text-micro text-negative">Opted out</span> : null}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <StageSelect value={o.stage} onChange={(s) => onMove(o, s)} label={`Stage for ${o.brandName}`} className="w-full" />
                  </td>
                  <td className="max-w-[240px] px-3 py-3">
                    <ContactLine opp={o} compact />
                  </td>
                  <td className={cn("tnum px-3 py-3 whitespace-nowrap", due && due < today ? "font-medium text-caution" : "text-ink")}>{due ? `${dateShort(due)}${due < today ? " · overdue" : ""}` : <span className="text-ink-3">—</span>}</td>
                  <td className="tnum px-3 py-3 whitespace-nowrap text-ink">{o.lastContactedAt ? dateShort(o.lastContactedAt) : <span className="text-ink-3">Not yet</span>}</td>
                  <td className="px-3 py-3">
                    {secured ? (
                      <p className="tnum text-micro text-positive">
                        <span className="font-medium">Secured</span> · {secured}
                      </p>
                    ) : null}
                    <ForecastLine forecast={o.forecast} />
                    {!secured && !o.forecast ? <span className="text-micro text-ink-3">No forecast attached</span> : null}
                  </td>
                  <td className="tnum py-3 pr-5 pl-3 whitespace-nowrap text-ink-2">{dateShort(o.updatedAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile list */}
      <div className="flex flex-col gap-2 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="opp-sort" className="text-micro text-ink-2">
            Sort by
          </label>
          <select
            id="opp-sort"
            value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":") as [SortKey, "asc" | "desc"];
              setSort({ key, dir });
            }}
            className="h-8 rounded-md border border-line bg-surface px-2 text-small text-ink"
          >
            <option value="updated:desc">Recently updated</option>
            <option value="followUp:asc">Next follow-up</option>
            <option value="stage:asc">Stage</option>
            <option value="brand:asc">Brand A–Z</option>
            <option value="lastContact:desc">Last contacted</option>
          </select>
        </div>
        <ul className="flex flex-col gap-2">
          {rows.map((o) => {
            const due = o.nextTask?.dueDate;
            const secured = securedTermsText(o, o.agreedCurrency ?? o.forecast?.currency);
            return (
              <li key={o.id} className="rounded-card border border-line bg-surface p-3.5 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link to={`/app/outreach/${o.id}`} className="block truncate text-body font-semibold text-ink">
                      {o.brandName}
                    </Link>
                    {fictional.has(o.sponsorId) ? <FictionalBadge className="mt-1" /> : null}
                  </div>
                  <StageSelect value={o.stage} onChange={(s) => onMove(o, s)} label={`Stage for ${o.brandName}`} className="w-40 shrink-0" />
                </div>
                <div className="mt-2.5 flex flex-col gap-1.5">
                  <ContactLine opp={o} compact />
                  {due ? <p className={cn("tnum text-micro", due < today ? "font-medium text-caution" : "text-ink-2")}>Follow-up {due < today ? "overdue" : "due"} {dateShort(due)}</p> : null}
                  <ForecastLine forecast={o.forecast} />
                  {secured ? <p className="tnum text-micro text-positive">Secured · {secured}</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
