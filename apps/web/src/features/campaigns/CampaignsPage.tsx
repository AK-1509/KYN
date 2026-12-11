import { useQueries, useQuery } from "@tanstack/react-query";
import { BarChart3, FileStack, FileUp, Plus, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { FictionalBadge } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, EmptyState, ErrorState, Notice, PageHeader, Skeleton, Tooltip } from "@/components/ui/primitives";
import { useActiveCreator, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateShort, money, num } from "@/lib/format";
import { useSession } from "@/stores/session";
import { ImportCsvDialog } from "./ImportCsvDialog";
import { delta, signedPct, type CampaignDetail, type CampaignListItem, type CampaignSummary } from "./lib";
import { NewCampaignDialog } from "./NewCampaignDialog";
import { ValidationPanel } from "./ValidationPanel";
import { YourNumbers, type YourNumbersData } from "./YourNumbers";
import { ImportHistoryDialog } from "@/features/import/ImportHistoryDialog";

export default function CampaignsPage() {
  const { creator, isLoading, error } = useActiveCreator();
  if (isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  if (error) return <ErrorState error={error} onRetry={() => window.location.reload()} />;
  if (!creator) return <EmptyState icon={<UserRound />} title="Set up your creator profile first" description="Campaigns belong to a creator profile." action={<ButtonLink to="/onboarding">Set up profile</ButtonLink>} />;
  return <Campaigns creatorId={creator.id} />;
}

function StatusBadge({ status }: { status: string }) {
  return status === "active" ? <Badge tone="sky">Active</Badge> : <Badge tone="positive">Completed</Badge>;
}

function DeltaCell({ d }: { d: CampaignDetail | undefined }) {
  if (!d) return <Skeleton className="ml-auto h-4 w-12" />;
  const row = d.comparison.find((c) => c.key === "approved");
  if (!d.originalForecast) return <span className="text-ink-3">No forecast</span>;
  if (!row || row.actual == null) return <span className="text-ink-3">No results</span>;
  if (row.forecast == null) return <span className="text-ink-3">Not forecast</span>;
  const dd = delta(row.forecast, row.actual);
  return (
    <Tooltip content={`${row.label}: forecast ${num(row.forecast, 1)}, actual ${num(row.actual)}`}>
      <span tabIndex={0} className={cn("tnum font-medium", dd == null ? "text-ink-2" : dd >= 0 ? "text-positive" : "text-negative")}>
        {signedPct(dd)}
      </span>
    </Tooltip>
  );
}

function Campaigns({ creatorId }: { creatorId: string }) {
  const navigate = useNavigate();
  const mode = useSession((s) => s.mode);
  const [newOpen, setNewOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const listKey = useKey("campaigns", "list", creatorId);
  const list = useQuery({ queryKey: listKey, queryFn: () => api.get<{ campaigns: CampaignListItem[] }>(`/campaigns${qs({ creatorId })}`) });
  const sumKey = useKey("campaigns", "summary", creatorId);
  const summary = useQuery({ queryKey: sumKey, queryFn: () => api.get<CampaignSummary & { yourNumbers: YourNumbersData | null }>(`/campaigns/summary${qs({ creatorId })}`) });
  const campaigns = useMemo(() => list.data?.campaigns ?? [], [list.data]);
  // The list doesn't include the original forecast or sponsor flags, so read each campaign's detail.
  const details = useQueries({
    queries: campaigns.slice(0, 50).map((c) => ({ queryKey: [mode, "campaigns", "detail", c.id], queryFn: () => api.get<CampaignDetail>(`/campaigns/${c.id}`), staleTime: 30_000 })),
  });
  const detailOf = (id: string) => details.find((d) => d.data?.campaign.id === id)?.data;
  const names = useMemo(() => new Map(campaigns.map((c) => [c.id, c.name])), [campaigns]);

  const t = summary.data?.totals;

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Actual results from sponsorships you've run. These are recorded outcomes, kept separate from forecasts."
        actions={
          <>
            <Button variant="secondary" onClick={() => setHistoryOpen(true)} disabled={mode === "demo"}>
              <FileStack aria-hidden />
              Import from files
            </Button>
            <Button variant="secondary" onClick={() => setImportOpen(true)} disabled={!campaigns.length}>
              <FileUp aria-hidden />
              Import results CSV
            </Button>
            <Button onClick={() => setNewOpen(true)}>
              <Plus aria-hidden />
              New campaign
            </Button>
          </>
        }
      />

      <section aria-label="Actual results" className="mb-6">
        {summary.isLoading ? (
          <Skeleton className="h-[106px] w-full rounded-card" />
        ) : summary.error ? (
          <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
        ) : t ? (
          <Card className="grid grid-cols-2 gap-px overflow-hidden bg-line-soft lg:grid-cols-4">
            <div className="bg-surface px-5 py-4">
              <div className="text-small text-ink-2">Actual net earnings</div>
              {t.earningsByCurrency.length === 0 ? (
                <div className="mt-1 text-[24px] leading-[30px] font-semibold text-ink-3">—</div>
              ) : (
                t.earningsByCurrency.map((e) => (
                  <div key={e.currency} className="tnum mt-1 text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">
                    {money(e.amountMinor, e.currency)}
                  </div>
                ))
              )}
              <div className="mt-0.5 text-micro text-ink-2">{t.earningsByCurrency.length > 1 ? "Per currency, never converted" : "Recorded, after costs"}</div>
            </div>
            <div className="bg-surface px-5 py-4">
              <div className="text-small text-ink-2">Approved conversions</div>
              <div className="tnum mt-1 text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">{num(t.approved)}</div>
              <div className="tnum mt-0.5 text-micro text-ink-2">{num(t.clicks)} clicks from {num(t.hits)} hits</div>
            </div>
            <div className="bg-surface px-5 py-4">
              <div className="text-small text-ink-2">Active campaigns</div>
              <div className="tnum mt-1 text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">{num(t.active)}</div>
              <div className="tnum mt-0.5 text-micro text-ink-2">{num(t.completed)} completed</div>
            </div>
            <div className="bg-surface px-5 py-4">
              <div className="text-small text-ink-2">All campaigns</div>
              <div className="tnum mt-1 text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink">{num(t.campaigns)}</div>
              <div className="mt-0.5 text-micro text-ink-2">Latest recorded results each</div>
            </div>
          </Card>
        ) : null}
      </section>

      {summary.data?.yourNumbers ? <YourNumbers data={summary.data.yourNumbers} /> : null}

      <Card className="mb-6 overflow-hidden">
        {list.isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : list.error ? (
          <div className="p-5">
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          </div>
        ) : campaigns.length === 0 ? (
          <EmptyState
            icon={<BarChart3 />}
            title="No campaigns yet"
            description="Bring in past sponsorships from your spreadsheets, affiliate reports or recap emails, or add a campaign when a new deal is agreed. Results improve your forecasts."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setHistoryOpen(true)} disabled={mode === "demo"}>
                  <FileStack aria-hidden />
                  Import past sponsorships
                </Button>
                <Button variant="secondary" onClick={() => setNewOpen(true)}>
                  <Plus aria-hidden />
                  New campaign
                </Button>
              </div>
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[920px] text-small">
                <thead>
                  <tr className="border-b border-line-soft bg-sunken/60 text-micro text-ink-2">
                    <th scope="col" className="px-5 py-2.5 text-left font-medium">Campaign</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Status</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-medium">Published</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Hits</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Clicks</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Approved</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Net earnings</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-medium">
                      <Tooltip content="Approved conversions compared with the campaign's original forecast.">
                        <span tabIndex={0} className="cursor-help border-b border-dotted border-ink-3/70">
                          vs forecast
                        </span>
                      </Tooltip>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => {
                    const m = c.metrics;
                    const d = detailOf(c.id);
                    return (
                      <tr key={c.id} className="h-14 cursor-pointer border-b border-line-soft transition-colors duration-150 last:border-b-0 hover-fine:hover:bg-sunken/60" onClick={() => navigate(`/app/campaigns/${c.id}`)}>
                        <td className="px-5 py-2">
                          <Link to={`/app/campaigns/${c.id}`} className="font-medium text-ink hover-fine:hover:underline" onClick={(e) => e.stopPropagation()}>
                            {c.name}
                          </Link>
                          <div className="flex items-center gap-1.5 text-micro text-ink-2">
                            {c.brandName}
                            {d?.sponsor?.isFictional ? <FictionalBadge /> : null}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="tnum px-3 py-2 text-ink-2">{dateShort(c.publishedAt)}</td>
                        <td className="tnum px-3 py-2 text-right text-ink">{num(m?.hits)}</td>
                        <td className="tnum px-3 py-2 text-right text-ink">{num(m?.clicks)}</td>
                        <td className="tnum px-3 py-2 text-right text-ink">{num(m?.approved)}</td>
                        <td className={cn("tnum px-3 py-2 text-right font-medium", (m?.netMinor ?? 0) < 0 ? "text-negative" : "text-ink")}>{m ? (m.netMinor == null ? <span className="font-normal text-ink-3">Unknown</span> : money(m.netMinor, c.currency)) : <span className="font-normal text-ink-3">No results</span>}</td>
                        <td className="px-5 py-2 text-right">
                          <DeltaCell d={d} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line-soft md:hidden">
              {campaigns.map((c) => {
                const m = c.metrics;
                const d = detailOf(c.id);
                return (
                  <li key={c.id}>
                    <Link to={`/app/campaigns/${c.id}`} className="block px-4 py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-ink">{c.name}</div>
                          <div className="flex items-center gap-1.5 text-micro text-ink-2">
                            {c.brandName}
                            {d?.sponsor?.isFictional ? <FictionalBadge /> : null}
                          </div>
                        </div>
                        <StatusBadge status={c.status} />
                      </div>
                      <dl className="tnum mt-2 grid grid-cols-3 gap-2 text-micro">
                        <div>
                          <dt className="text-ink-2">Approved</dt>
                          <dd className="text-small text-ink">{num(m?.approved)}</dd>
                        </div>
                        <div>
                          <dt className="text-ink-2">Net</dt>
                          <dd className="text-small text-ink">{m?.netMinor == null ? "—" : money(m.netMinor, c.currency)}</dd>
                        </div>
                        <div>
                          <dt className="text-ink-2">vs forecast</dt>
                          <dd className="text-small">
                            <DeltaCell d={d} />
                          </dd>
                        </div>
                      </dl>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <ValidationPanel creatorId={creatorId} names={names} />
      <Notice className="mt-6">Campaign results are what you record or import. KYN doesn't verify them with the sponsor, so keep your affiliate reports as the source of truth.</Notice>

      <NewCampaignDialog open={newOpen} onOpenChange={setNewOpen} creatorId={creatorId} />
      <ImportCsvDialog open={importOpen} onOpenChange={setImportOpen} campaigns={campaigns} />
      <ImportHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} creatorId={creatorId} />
    </>
  );
}
