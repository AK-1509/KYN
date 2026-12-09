import { useQuery } from "@tanstack/react-query";
import { Card, CardHeader, ErrorState, Notice, Skeleton } from "@/components/ui/primitives";
import { useKey } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { num, pct } from "@/lib/format";

interface Backtest {
  campaigns: Array<{ id: string; prior: number; posterior: number; observed: number; n: number; k: number }>;
  maePrior: number;
  maePosterior: number;
  logLossPrior: number;
  logLossPosterior: number;
}
interface ValidationPayload {
  matureCampaigns: number;
  ctrBacktest: Backtest | null;
  message: string;
}

const NEEDED = 3;

export function ValidationPanel({ creatorId, names }: { creatorId: string; names: Map<string, string> }) {
  const key = useKey("campaigns", "validation", creatorId);
  const q = useQuery({ queryKey: key, queryFn: () => api.get<ValidationPayload>(`/campaigns/validation/${creatorId}`) });

  return (
    <Card>
      <CardHeader title="Checking forecasts against your results" description="A leave-one-campaign-out test of how KYN personalises click-through rate with your own campaigns, compared with your scenario CTR alone." />
      <div className="px-5 pb-5">
        {q.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : !q.data ? null : q.data.matureCampaigns < NEEDED ? (
          <div>
            <div className="flex items-center gap-3">
              <div className="flex gap-1" aria-hidden>
                {Array.from({ length: NEEDED }, (_, i) => (
                  <span key={i} className={cn("h-2 w-8 rounded-full", i < q.data.matureCampaigns ? "bg-primary" : "bg-line-soft")} />
                ))}
              </div>
              <span className="tnum text-small font-medium text-ink">
                {q.data.matureCampaigns} of {NEEDED} final campaigns with views and clicks
              </span>
            </div>
            <p className="mt-2 text-small text-ink-2">
              Record final results for {NEEDED - q.data.matureCampaigns} more {NEEDED - q.data.matureCampaigns === 1 ? "campaign" : "campaigns"} (with views and clicks) to run this check. Until then KYN makes no claim about how accurate its forecasts are for you.
            </p>
          </div>
        ) : !q.data.ctrBacktest ? (
          <Notice>{q.data.message}</Notice>
        ) : (
          <BacktestView b={q.data.ctrBacktest} message={q.data.message} names={names} />
        )}
      </div>
    </Card>
  );
}

function BacktestView({ b, message, names }: { b: Backtest; message: string; names: Map<string, string> }) {
  const better = b.maePosterior < b.maePrior;
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-input border border-line-soft bg-line-soft sm:grid-cols-4">
        {[
          ["Avg. error, scenario CTR", pct(b.maePrior, 2)],
          ["Avg. error, personalised", pct(b.maePosterior, 2)],
          ["Log loss, scenario CTR", b.logLossPrior.toFixed(4)],
          ["Log loss, personalised", b.logLossPosterior.toFixed(4)],
        ].map(([k, v]) => (
          <div key={k} className="bg-surface px-3.5 py-2.5">
            <dt className="text-micro text-ink-2">{k}</dt>
            <dd className="tnum mt-0.5 text-lead font-semibold text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-small text-ink-2">
        On these {b.campaigns.length} campaigns, personalising CTR with your other campaigns {better ? "was closer" : "was not closer"} to what happened than the scenario CTR alone. {message} This is a small sample and does not establish forecast accuracy.
      </p>
      <div className="overflow-x-auto">
        <table className="tnum w-full min-w-[520px] text-small">
          <thead>
            <tr className="border-b border-line-soft text-micro text-ink-2">
              <th scope="col" className="py-2 pr-3 text-left font-medium">Held-out campaign</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Clicks / views</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Actual CTR</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Scenario CTR</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Personalised</th>
            </tr>
          </thead>
          <tbody>
            {b.campaigns.map((c) => (
              <tr key={c.id} className="border-b border-line-soft last:border-b-0">
                <td className="py-2 pr-3 text-ink">{names.get(c.id) ?? "Campaign"}</td>
                <td className="px-3 py-2 text-right text-ink-2">
                  {num(c.k)} / {num(c.n)}
                </td>
                <td className="px-3 py-2 text-right text-ink">{pct(c.observed, 2)}</td>
                <td className="px-3 py-2 text-right text-ink-2">{pct(c.prior, 2)}</td>
                <td className="py-2 pl-3 text-right text-ink-2">{pct(c.posterior, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
