import type { Forecast } from "@kyn/intelligence";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Search, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { EvidenceBadge, ExpectedValue, ForecastStatusBadge } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Badge, ErrorState, Input, Notice, Sheet, Skeleton } from "@/components/ui/primitives";
import { errorMessage, useHitlist, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { money, num, pct } from "@/lib/format";
import type { SponsorSummary } from "@/lib/types";
import { settingsOnly, type Overrides } from "./data";
import { useDebounced } from "./shared";

interface CompareResult {
  results: Array<{ sponsorId: string; brandName: string; forecast: Forecast }>;
  comparableEvents: boolean;
  note: string | null;
}

/** Overrides that describe the creator's campaign rather than one sponsor's terms. */
function sharedAssumptions(o: Overrides): Overrides {
  const out: Overrides = settingsOnly(o);
  delete out.guaranteedFeeMinor;
  delete out.recurringMonths;
  if (o.expectedHits != null) out.expectedHits = o.expectedHits;
  if (o.ctr != null) out.ctr = o.ctr;
  return out;
}

export function CompareSheet({ open, onOpenChange, creatorId, sponsorId, brandName, overrides }: { open: boolean; onOpenChange: (o: boolean) => void; creatorId: string; sponsorId: string; brandName: string; overrides: Overrides }) {
  const [picked, setPicked] = useState<Array<{ id: string; name: string }>>([]);
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 250);
  const hitlist = useHitlist(creatorId);
  const searchKey = useKey("sponsors", "compare-search", dq);
  const search = useQuery({
    queryKey: searchKey,
    queryFn: () => api.get<{ sponsors: SponsorSummary[] }>(`/sponsors${qs({ q: dq, limit: 12 })}`),
    enabled: open && dq.length >= 2,
  });
  const shared = sharedAssumptions(overrides);
  const compare = useMutation({
    mutationFn: () => api.post<CompareResult>("/forecasts/compare", { creatorId, sponsorIds: [sponsorId, ...picked.map((p) => p.id)], assumptions: shared }),
  });

  const candidates = useMemo(() => {
    if (dq.length >= 2) return (search.data?.sponsors ?? []).map((s) => ({ id: s.id, name: s.brandName, sub: s.industry ?? "" }));
    const h = hitlist.data;
    if (!h) return [];
    return [...Object.values(h.groups).flat(), ...h.needsMoreData].map((i) => ({ id: i.sponsorId, name: i.brandName, sub: "On your hitlist" }));
  }, [dq, search.data, hitlist.data]).filter((c) => c.id !== sponsorId);

  const toggle = (c: { id: string; name: string }) => {
    compare.reset();
    setPicked((p) => (p.some((x) => x.id === c.id) ? p.filter((x) => x.id !== c.id) : p.length >= 2 ? p : [...p, c]));
  };
  const sharedCount = Object.keys(shared).length;

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Compare sponsors" description={`${brandName} against up to two others, for the same hypothetical campaign.`} width="max-w-2xl">
      <div className="flex flex-col gap-5">
        <section>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">{brandName}</Badge>
            {picked.map((p) => (
              <button key={p.id} type="button" onClick={() => toggle(p)} className="press inline-flex h-[22px] items-center gap-1 rounded-full border border-line bg-surface px-2 text-micro font-medium text-ink hover-fine:hover:bg-sunken" aria-label={`Remove ${p.name}`}>
                {p.name}
                <X className="size-3" aria-hidden />
              </button>
            ))}
            <span className="text-micro text-ink-3">{2 - picked.length} more allowed</span>
          </div>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the sponsor catalog" className="pl-9" aria-label="Search sponsors to compare" />
          </div>
          <ul className="mt-2 max-h-56 overflow-y-auto rounded-input border border-line-soft" aria-label="Sponsors">
            {(dq.length >= 2 ? search.isLoading : hitlist.isLoading) ? (
              <li className="p-3">
                <Skeleton className="h-5 w-2/3" />
              </li>
            ) : candidates.length === 0 ? (
              <li className="px-3 py-4 text-small text-ink-2">{dq.length >= 2 ? "No sponsors match that search." : "Your hitlist is empty. Search the catalog above."}</li>
            ) : (
              candidates.map((c) => {
                const on = picked.some((p) => p.id === c.id);
                const full = !on && picked.length >= 2;
                return (
                  <li key={c.id} className="border-b border-line-soft last:border-b-0">
                    <button type="button" disabled={full} aria-pressed={on} onClick={() => toggle(c)} className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-small disabled:opacity-50", on ? "bg-primary-soft/60" : "hover-fine:hover:bg-sunken")}>
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{c.name}</span>
                        {c.sub ? <span className="block truncate text-micro text-ink-2">{c.sub}</span> : null}
                      </span>
                      {on ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
          <p className="mt-2 text-micro text-ink-2">
            {sharedCount
              ? "Your campaign settings, hits and CTR carry over. Each sponsor keeps its own conversion rates and payout terms."
              : "Each sponsor uses its own evidence and terms with your default campaign settings."}
          </p>
          <Button className="mt-3" onClick={() => compare.mutate()} disabled={picked.length === 0} loading={compare.isPending}>
            Compare {picked.length + 1} sponsors
          </Button>
        </section>

        {compare.isError ? <ErrorState error={new Error(errorMessage(compare.error))} onRetry={() => compare.mutate()} /> : null}
        {compare.data ? <CompareTable data={compare.data} /> : null}
      </div>
    </Sheet>
  );
}

function CompareTable({ data }: { data: CompareResult }) {
  const rows: Array<{ label: string; render: (f: Forecast) => ReactNode }> = [
    { label: "Status", render: (f) => <ForecastStatusBadge status={f.status} /> },
    { label: "Weakest evidence", render: (f) => <EvidenceBadge evidence={f.weakestEvidence} short /> },
    { label: "Pays for", render: (f) => f.payableEventLabel },
    { label: "Expected hits", render: (f) => num(f.expectedHits) },
    { label: "Outbound clicks", render: (f) => num(f.expectedClicks) },
    { label: "Expected conversions", render: (f) => <ExpectedValue forecast={f} /> },
    { label: "Net earnings", render: (f) => <ExpectedValue forecast={f} field="earnings" /> },
    { label: "Conservative net", render: (f) => (f.scenarios.conservative?.netMinor == null ? "—" : money(f.scenarios.conservative.netMinor, f.currency)) },
    { label: "EPM", render: (f) => (f.epmMinor == null ? "—" : money(f.epmMinor, f.currency, { cents: true })) },
    { label: "Payout per conversion", render: (f) => (f.payoutPerConversionMinor == null ? "Unknown" : money(f.payoutPerConversionMinor, f.currency, { cents: true })) },
    { label: "Conversion rate", render: (f) => pct(f.stages.find((s) => s.key === "conversions")?.rate, 2) },
  ];
  return (
    <section>
      {data.note ? (
        <Notice tone="caution" className="mb-3">
          {data.note}
        </Notice>
      ) : null}
      <div className="overflow-x-auto rounded-input border border-line-soft">
        <table className="w-full min-w-[460px] text-small">
          <thead>
            <tr className="border-b border-line-soft bg-sunken/60">
              <th scope="col" className="px-3 py-2.5 text-left font-medium text-ink-2">
                <span className="sr-only">Metric</span>
              </th>
              {data.results.map((r) => (
                <th key={r.sponsorId} scope="col" className="px-3 py-2.5 text-right font-semibold text-ink">
                  <Link to={`/app/analyze/${r.sponsorId}`} className="hover-fine:hover:underline">
                    {r.brandName}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-line-soft last:border-b-0">
                <th scope="row" className="px-3 py-2.5 text-left font-normal text-ink-2">
                  {row.label}
                </th>
                {data.results.map((r) => (
                  <td key={r.sponsorId} className="tnum px-3 py-2.5 text-right text-ink">
                    <span className="inline-flex justify-end">{row.render(r.forecast)}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-micro text-ink-2">Hypothetical forecasts for one campaign each. They are alternatives, not amounts to add together.</p>
    </section>
  );
}
