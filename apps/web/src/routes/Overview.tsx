import { useQuery } from "@tanstack/react-query";
import { PIPELINE_STAGE_LABELS, type PipelineStage } from "@kyn/shared";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, BarChart3, CalendarClock, CheckCircle2, Compass, Handshake, ListChecks, Send } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { EvidenceBadge, ExpectedValue, familyTitle, FictionalBadge, ForecastStatusBadge } from "@/components/kyn";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { NewChannelNotice } from "@/features/audience/NewChannelNotice";
import { useActiveCreator, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateShort, money, num, relativeDays } from "@/lib/format";
import { EASE_OUT, useArrivesFromSkeleton, waveDelay } from "@/lib/motion";
import type { Forecast } from "@/lib/types";
import { useSession } from "@/stores/session";

interface OverviewData {
  topSponsors: Array<{ sponsorId: string; brandName: string; isFictional?: boolean; forecast: Forecast }>;
  hitlist: { saved: number; withForecast: number; needsMoreData: number; scenario: number };
  activeOutreach: Array<{ id: string; brandName: string; stage: PipelineStage; updatedAt: string }>;
  followUps: Array<{ id: string; opportunityId: string; brandName: string; dueDate: string; note?: string | null; kind?: string; overdue: boolean }>;
  secured: Array<{ id: string; brandName: string; stage: PipelineStage; agreedGuaranteedFeeMinor: number | null }>;
  recentCampaigns: Array<{ id: string; name: string; brandName: string; status: string; isFictional?: boolean }>;
  nextActions: Array<{ kind: string; label: string; href: string }>;
  pipelineCount: number;
  today: string;
}

const ACTION_ICON: Record<string, ReactNode> = {
  discover: <Compass />,
  data: <ListChecks />,
  ctr: <ListChecks />,
  followup: <CalendarClock />,
  results: <BarChart3 />,
  outreach: <Send />,
};

export default function Overview() {
  const { creator } = useActiveCreator();
  const mode = useSession((s) => s.mode);
  const reduce = useReducedMotion();
  const key = useKey("overview", creator?.id);
  const q = useQuery({ queryKey: key, queryFn: () => api.get<OverviewData>(`/overview${qs({ creatorId: creator?.id })}`), enabled: !!creator });
  const d = q.data;
  const arrive = useArrivesFromSkeleton(!!d) && !reduce;
  const now = mode === "demo" && d ? new Date(`${d.today}T12:00:00Z`) : new Date();

  return (
    <div>
      <PageHeader
        title={creator ? `${creator.channelName} overview` : "Overview"}
        description="What to do next across discovery, outreach and live campaigns. Forecasts are estimates for hypothetical campaigns; secured deals and actual results are shown separately."
        actions={
          <>
            <ButtonLink to="/app/discover" variant="secondary">
              <Compass /> Discover sponsors
            </ButtonLink>
            <ButtonLink to="/app/hitlist">
              <ListChecks /> Open hitlist
            </ButtonLink>
          </>
        }
      />
      <NewChannelNotice creator={creator} className="mb-5" />
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* Next actions */}
          <Card>
            <CardHeader title="Recommended next actions" description="Based on your hitlist, outreach and campaigns." />
            <div className="px-2 pb-3">
              {!d ? (
                <div className="flex flex-col gap-2 px-3 pb-2">
                  <Skeleton className="h-11" />
                  <Skeleton className="h-11" />
                </div>
              ) : d.nextActions.length ? (
                <ul>
                  {d.nextActions.map((a, i) => (
                    <motion.li key={a.kind} initial={arrive ? { opacity: 0, y: 4 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, delay: waveDelay(i), ease: EASE_OUT }}>
                      <Link to={a.href} className="group flex min-h-12 items-center gap-3 rounded-input px-3 py-2 transition-colors hover-fine:hover:bg-sunken">
                        <span className="grid size-8 shrink-0 place-items-center rounded-input bg-primary-soft text-primary [&_svg]:size-4">{ACTION_ICON[a.kind] ?? <ArrowRight />}</span>
                        <span className="flex-1 text-body text-ink">{a.label}</span>
                        <ArrowRight className="size-4 text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </motion.li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 px-3 pb-2 text-small text-ink-2">
                  <CheckCircle2 className="size-4 text-positive" /> You're up to date. Nothing needs attention right now.
                </p>
              )}
            </div>
          </Card>

          {/* Top recommended sponsors */}
          <Card>
            <CardHeader
              title="Top sponsors on your hitlist"
              description={`${familyTitle("sales")} ranked by expected approved sales for one hypothetical campaign each. These are alternatives, not a combined total.`}
              actions={
                <Link to="/app/hitlist" className="text-small font-medium text-primary hover:underline">
                  View all
                </Link>
              }
            />
            {!d ? (
              <div className="flex flex-col gap-2 px-5 pb-5">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : d.topSponsors.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-small">
                  <thead>
                    <tr className="border-y border-line-soft bg-[#fafbfd] text-left text-micro text-ink-2">
                      <th className="py-2 pl-5 font-medium">Sponsor</th>
                      <th className="py-2 pl-4 text-right font-medium whitespace-nowrap">Expected sales</th>
                      <th className="py-2 pl-6 text-right font-medium whitespace-nowrap">Expected earnings</th>
                      <th className="py-2 pl-6 font-medium">Weakest evidence</th>
                      <th className="py-2 pr-5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.topSponsors.map((s, i) => (
                      <tr key={s.sponsorId} className="h-14 border-b border-line-soft last:border-0 hover-fine:hover:bg-[#fafbfd]">
                        <td className="pl-5">
                          <Link to={`/app/analyze/${s.sponsorId}`} className="flex items-center gap-3 font-medium text-ink hover:text-primary">
                            <span className="tnum w-4 text-ink-3">{i + 1}</span>
                            {s.brandName}
                            {s.isFictional ? <FictionalBadge /> : null}
                          </Link>
                        </td>
                        <td className="tnum pl-4 text-right font-semibold">
                          <ExpectedValue forecast={s.forecast} />
                        </td>
                        <td className="tnum pl-6 text-right">
                          <ExpectedValue forecast={s.forecast} field="earnings" />
                        </td>
                        <td className="pl-6">
                          <EvidenceBadge evidence={s.forecast.weakestEvidence} short />
                        </td>
                        <td className="pr-5">
                          <ForecastStatusBadge status={s.forecast.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={<Compass />} title="Your hitlist is empty" description="Save sponsors from Discover. KYN forecasts each one for your audience and ranks them by expected approved sales." action={<ButtonLink to="/app/discover">Discover sponsors</ButtonLink>} />
            )}
            {d ? (
              <div className="grid grid-cols-2 gap-px border-t border-line-soft bg-line-soft sm:grid-cols-4">
                <MiniStat label="Saved sponsors" value={d.hitlist.saved} />
                <MiniStat label="With a forecast" value={d.hitlist.withForecast} />
                <MiniStat label="Scenario-based" value={d.hitlist.scenario} />
                <MiniStat label="Need more data" value={d.hitlist.needsMoreData} />
              </div>
            ) : null}
          </Card>

          {/* Recent campaign results */}
          <Card>
            <CardHeader
              title="Recent campaign results"
              description="Actual outcomes you've recorded."
              actions={
                <Link to="/app/campaigns" className="text-small font-medium text-primary hover:underline">
                  All campaigns
                </Link>
              }
            />
            {!d ? (
              <Skeleton className="mx-5 mb-5 h-14" />
            ) : d.recentCampaigns.length ? (
              <ul className="px-2 pb-3">
                {d.recentCampaigns.map((c) => (
                  <li key={c.id}>
                    <Link to={`/app/campaigns/${c.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-input px-3 py-2 hover-fine:hover:bg-sunken">
                      <span className="min-w-0">
                        <span className="block truncate text-body font-medium">{c.name}</span>
                        <span className="flex items-center gap-2 text-micro text-ink-2">
                          {c.brandName}
                          {c.isFictional ? <FictionalBadge /> : null}
                        </span>
                      </span>
                      <Badge tone={c.status === "completed" ? "positive" : c.status === "active" ? "primary" : "neutral"}>{c.status === "completed" ? "Completed" : c.status === "active" ? "Active" : c.status}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={<BarChart3 />} title="No campaign results yet" description="When a sponsorship goes live, record hits, clicks and approved conversions. KYN uses them to personalise your next forecasts." className="py-10" />
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader title="Upcoming follow-ups" description="Due in the next 7 days." />
            {!d ? (
              <Skeleton className="mx-5 mb-5 h-12" />
            ) : d.followUps.length ? (
              <ul className="px-2 pb-3">
                {d.followUps.map((t) => (
                  <li key={t.id}>
                    <Link to={`/app/outreach/${t.opportunityId}`} className="flex min-h-12 items-center justify-between gap-3 rounded-input px-3 py-2 hover-fine:hover:bg-sunken">
                      <span className="min-w-0">
                        <span className="block truncate text-body font-medium">{t.brandName}</span>
                        <span className="block text-micro text-ink-2">{t.note || (t.kind === "follow_up" ? "Send follow-up" : "Follow up")}</span>
                      </span>
                      <span className={cn("tnum shrink-0 text-micro font-medium", t.overdue ? "text-negative" : "text-ink-2")}>{t.overdue ? `Overdue · ${dateShort(t.dueDate)}` : relativeDays(t.dueDate, now)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-small text-ink-2">No follow-ups due this week.</p>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Active conversations"
              description={d ? `${num(d.pipelineCount)} open opportunities in your pipeline` : undefined}
              actions={
                <Link to="/app/outreach" className="text-small font-medium text-primary hover:underline">
                  Outreach
                </Link>
              }
            />
            {!d ? (
              <Skeleton className="mx-5 mb-5 h-12" />
            ) : d.activeOutreach.length ? (
              <ul className="px-2 pb-3">
                {d.activeOutreach.map((o) => (
                  <li key={o.id}>
                    <Link to={`/app/outreach/${o.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-input px-3 py-2 hover-fine:hover:bg-sunken">
                      <span className="truncate text-body font-medium">{o.brandName}</span>
                      <Badge tone="sky">{PIPELINE_STAGE_LABELS[o.stage]}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={<Send />} title="No active conversations" description="Start outreach from your hitlist. KYN drafts the message; you review and send it yourself." className="py-8" />
            )}
          </Card>

          <Card>
            <CardHeader title="Secured partnerships" description="Agreed deals. Separate from hypothetical forecasts." />
            {!d ? (
              <Skeleton className="mx-5 mb-5 h-12" />
            ) : d.secured.length ? (
              <ul className="px-2 pb-3">
                {d.secured.map((o) => (
                  <li key={o.id}>
                    <Link to={`/app/outreach/${o.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-input px-3 py-2 hover-fine:hover:bg-sunken">
                      <span className="flex min-w-0 items-center gap-2">
                        <Handshake className="size-4 shrink-0 text-positive" aria-hidden />
                        <span className="truncate text-body font-medium">{o.brandName}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {o.agreedGuaranteedFeeMinor ? <span className="tnum text-small font-semibold">{money(o.agreedGuaranteedFeeMinor)} fee</span> : null}
                        <Badge tone="positive">{PIPELINE_STAGE_LABELS[o.stage]}</Badge>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-small text-ink-2">No secured partnerships yet.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-surface px-5 py-3">
      <div className="text-micro text-ink-2">{label}</div>
      <div className="tnum mt-0.5 text-title font-semibold">{num(value)}</div>
    </div>
  );
}
