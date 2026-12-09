import { useQueries, useQuery } from "@tanstack/react-query";
import { ArrowRight, Calculator, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ExpectedValue, FictionalBadge, ForecastStatusBadge, ProgramStatusBadge } from "@/components/kyn";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, ErrorState, Input, PageHeader, Skeleton } from "@/components/ui/primitives";
import { useHitlist, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { dateShort, money, num } from "@/lib/format";
import type { Forecast, SponsorSummary } from "@/lib/types";
import { useSession } from "@/stores/session";
import { useSavedForecasts } from "./data";
import { OfferPanel } from "./OfferPanel";
import { useDebounced } from "./shared";

interface PickRow {
  id: string;
  brandName: string;
  isFictional: boolean;
  programStatus: string;
  industry: string | null;
  forecast: Pick<Forecast, "status" | "expectedApproved" | "netEarningsMinor" | "currency" | "earningsStatus" | "payableEventLabel"> | null;
}

function SponsorRow({ r, onPick }: { r: PickRow; onPick: (id: string) => void }) {
  const f = r.forecast;
  return (
    <li className="border-b border-line-soft last:border-b-0">
      <button type="button" onClick={() => onPick(r.id)} className="group flex min-h-14 w-full items-center gap-4 px-5 py-2.5 text-left transition-colors duration-150 hover-fine:hover:bg-sunken/70">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-body font-medium text-ink">{r.brandName}</span>
            {r.isFictional ? <FictionalBadge /> : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-micro text-ink-2">
            <ProgramStatusBadge status={r.programStatus} />
            {f ? <ForecastStatusBadge status={f.status} /> : null}
            {r.industry ? <span>{r.industry.replace(/_/g, " ")}</span> : null}
          </div>
        </div>
        {f ? (
          <div className="hidden shrink-0 text-right sm:block">
            <div className="tnum text-small font-semibold text-ink">
              <ExpectedValue forecast={f} /> <span className="font-normal text-ink-2">{f.payableEventLabel}</span>
            </div>
            <div className="tnum text-micro text-ink-2">
              <ExpectedValue forecast={f} field="earnings" /> net
            </div>
          </div>
        ) : null}
        <ArrowRight className="size-4 shrink-0 text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
      </button>
    </li>
  );
}

export function SponsorPicker({ creatorId }: { creatorId: string }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 250);
  const hitlist = useHitlist(creatorId);
  const searchKey = useKey("sponsors", "analyze-search", creatorId, dq);
  const search = useQuery({
    queryKey: searchKey,
    queryFn: () => api.get<{ sponsors: SponsorSummary[] }>(`/sponsors${qs({ q: dq, creatorId, limit: 20 })}`),
    enabled: dq.length >= 2,
  });
  const saved = useSavedForecasts(creatorId);

  const hitRows: PickRow[] = useMemo(() => {
    const h = hitlist.data;
    if (!h) return [];
    return [...Object.values(h.groups).flat(), ...h.needsMoreData].map((i) => ({ id: i.sponsorId, brandName: i.brandName, isFictional: i.sponsor.isFictional, programStatus: i.programStatus, industry: i.sponsor.industry, forecast: i.forecast }));
  }, [hitlist.data]);
  const knownNames = useMemo(() => new Map(hitRows.map((r) => [r.id, r.brandName])), [hitRows]);

  // Saved forecasts don't carry a brand name; look up the few that aren't on the hitlist.
  const unknownIds = [...new Set((saved.data?.forecasts ?? []).map((f) => f.sponsorId))].filter((id) => !knownNames.has(id)).slice(0, 12);
  const mode = useSession((s) => s.mode);
  const lookups = useQueries({
    queries: unknownIds.map((id) => ({ queryKey: [mode, "sponsors", "detail", id], queryFn: () => api.get<{ sponsor: SponsorSummary }>(`/sponsors/${id}`), staleTime: 60_000 })),
  });
  const nameOf = (id: string) => knownNames.get(id) ?? lookups.find((l) => l.data?.sponsor.id === id)?.data?.sponsor.brandName ?? "Sponsor";

  const pick = (id: string) => navigate(`/app/analyze/${id}`);
  const searching = dq.length >= 2;
  const rows: PickRow[] = searching ? (search.data?.sponsors ?? []).map((s) => ({ id: s.id, brandName: s.brandName, isFictional: s.isFictional, programStatus: s.programStatus, industry: s.industry, forecast: s.forecast })) : hitRows;

  return (
    <>
      <PageHeader title="Analyze" description="Value one sponsor in depth: adjust every assumption, see where each number comes from, and test what it takes to break even." />
      <OfferPanel />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <div className="px-5 pt-5 pb-3">
            <h2 className="text-lead font-semibold text-ink">Choose a sponsor</h2>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by brand, product or category" className="pl-9" aria-label="Search sponsors" />
            </div>
            <p className="mt-2 text-micro text-ink-2">{searching ? `Catalog results for “${dq}”` : "Your hitlist. Type at least two characters to search the full catalog."}</p>
          </div>
          {(searching ? search.isLoading : hitlist.isLoading) ? (
            <div className="space-y-3 px-5 pb-5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-11 w-full" />
              ))}
            </div>
          ) : (searching ? search.error : hitlist.error) ? (
            <div className="px-5 pb-5">
              <ErrorState error={searching ? search.error : hitlist.error} onRetry={() => (searching ? search.refetch() : hitlist.refetch())} />
            </div>
          ) : rows.length === 0 ? (
            searching ? (
              <EmptyState icon={<Search />} title="No sponsors match" description="Try a brand name or a product category, or add the sponsor from Discover." action={<ButtonLink to="/app/discover" variant="secondary">Go to Discover</ButtonLink>} />
            ) : (
              <EmptyState icon={<Calculator />} title="Your hitlist is empty" description="Search the catalog above to analyze any sponsor, or save sponsors from Discover first." action={<ButtonLink to="/app/discover" variant="secondary">Browse sponsors</ButtonLink>} />
            )
          ) : (
            <ul className="border-t border-line-soft">
              {rows.map((r) => (
                <SponsorRow key={r.id} r={r} onPick={pick} />
              ))}
            </ul>
          )}
        </Card>

        <Card className="self-start">
          <CardHeader title="Saved forecasts" description="Snapshots you saved. Opening one restores its assumptions." />
          {saved.isLoading ? (
            <div className="space-y-3 px-5 pb-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : saved.error ? (
            <div className="px-5 pb-5">
              <ErrorState error={saved.error} onRetry={() => saved.refetch()} />
            </div>
          ) : !saved.data?.forecasts.length ? (
            <p className="px-5 pb-5 text-small text-ink-2">Nothing saved yet. Use “Save forecast” on a sponsor to keep a version you can come back to.</p>
          ) : (
            <ul className="border-t border-line-soft">
              {saved.data.forecasts.map((f) => (
                <li key={f.id} className="border-b border-line-soft last:border-b-0">
                  <Link to={`/app/analyze/${f.sponsorId}?saved=${f.id}`} className="block px-5 py-3 transition-colors duration-150 hover-fine:hover:bg-sunken/70">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-small font-medium text-ink">{f.label || nameOf(f.sponsorId)}</span>
                      <ForecastStatusBadge status={f.status} />
                    </div>
                    <div className="tnum mt-0.5 flex flex-wrap gap-x-2 text-micro text-ink-2">
                      {f.label ? <span>{nameOf(f.sponsorId)}</span> : null}
                      <span>{dateShort(f.createdAt)}</span>
                      <span>{f.expectedApproved == null ? "—" : num(f.expectedApproved, f.expectedApproved < 10 ? 1 : 0)} conv.</span>
                      <span>{f.netEarningsMinor == null ? "Earnings unavailable" : `${money(f.netEarningsMinor, f.currency)} net`}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {saved.data?.forecasts.length ? (
            <p className="border-t border-line-soft px-5 py-3 text-micro text-ink-2">
              <Badge className="mr-1.5">Hypothetical</Badge>
              Saved forecasts are separate what-ifs. Don't add them together.
            </p>
          ) : null}
        </Card>
      </div>
    </>
  );
}

