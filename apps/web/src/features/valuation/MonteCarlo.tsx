import { estimateHits, monteCarloFromForecast, type Forecast } from "@kyn/intelligence";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { Card, CardHeader, Notice, Skeleton } from "@/components/ui/primitives";
import { money, num, pct } from "@/lib/format";
import type { ForecastContextPayload } from "./data";

const SEED = 20261209;
const ITERATIONS = 4000;

/** Views of the same comparable videos the engine used for hits, as a bootstrap pool. */
function hitsPool(f: Forecast, ctx: ForecastContextPayload | undefined): { pool: number[] | null; reason: string | null } {
  const hits = f.stages.find((s) => s.key === "hits");
  if (f.assumptions.expectedHits != null) return { pool: null, reason: "Expected hits is your own fixed number, so there is no spread of comparable videos to sample from." };
  if (!hits?.range) return { pool: null, reason: "Fewer than five comparable videos have view counts, so hits can't be sampled." };
  if (!ctx) return { pool: null, reason: null };
  const est = estimateHits(ctx.creator, { placement: f.assumptions.placement, windowDays: f.assumptions.windowDays, vertical: ctx.sponsor?.row.productVerticals[0] ?? undefined, now: new Date() });
  const ids = new Set(est.comparableIds);
  const pool = ctx.creator.videos.filter((v) => ids.has(v.id ?? v.title) && v.views != null).map((v) => v.views as number);
  return pool.length >= 5 ? { pool, reason: null } : { pool: null, reason: "Comparable videos could not be loaded for sampling." };
}

export function MonteCarloCard({ forecast: f, context, contextLoading }: { forecast: Forecast; context: ForecastContextPayload | undefined; contextLoading: boolean }) {
  const reduce = useReducedMotion();
  const { pool, reason: poolReason } = useMemo(() => hitsPool(f, context), [f, context]);
  const result = useMemo(() => monteCarloFromForecast(f, pool, { iterations: ITERATIONS, seed: SEED }), [f, pool]);

  const fixedStages = f.stages.filter((s) => s.key !== "hits" && s.key !== "qualified" && !s.bayes && !(s.source.numerator != null && s.source.denominator != null && s.source.denominator > 0));
  const defensible = result != null && result.fixedStages === 0 && pool != null && result.probBreakEven != null;

  const header = <CardHeader title="Simulated outcomes" description={`${num(ITERATIONS)} simulated campaigns (Monte Carlo, fixed seed ${SEED}, so results are repeatable).`} />;

  if (contextLoading) {
    return (
      <Card>
        {header}
        <div className="px-5 pb-5">
          <Skeleton className="h-48 w-full" />
        </div>
      </Card>
    );
  }

  if (!defensible || !result || !result.netMinor) {
    const reasons: string[] = [];
    if (result == null) reasons.push("At least one funnel rate is missing, so there is nothing to simulate.");
    if (poolReason) reasons.push(poolReason);
    for (const s of fixedStages) if (s.rate != null) reasons.push(`${s.label} uses a single value (${s.source.label}) without sample counts, so its uncertainty can't be simulated.`);
    if (result && !result.netMinor) reasons.push("Earnings are unavailable, so there is no earnings distribution.");
    return (
      <Card>
        {header}
        <div className="px-5 pb-5">
          <Notice>
            <p className="font-medium text-ink">Not shown for this forecast</p>
            <p className="mt-1">A distribution is only shown when every step can be sampled from real counts. Simulating fixed values would look precise without being so.</p>
            {reasons.length ? (
              <ul className="mt-2 list-disc space-y-0.5 pl-4">
                {reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        </div>
      </Card>
    );
  }

  const payout = f.payoutPerConversionMinor ?? 0;
  const toNet = (approved: number) => f.guaranteedFeeMinor + approved * payout - f.campaignCostsMinor;
  const data = result.histogram.map((b) => ({ x: toNet((b.x0 + b.x1) / 2), lo: toNet(b.x0), hi: toNet(b.x1), count: b.count, share: b.count / result.iterations }));
  const breakEvenX = payout > 0 ? data.find((d) => d.lo <= 0 && d.hi > 0)?.x ?? null : null;
  const nm = result.netMinor;
  const cur = f.currency;

  return (
    <Card>
      {header}
      <div className="px-5 pb-5">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-input border border-line-soft bg-line-soft sm:grid-cols-4">
          {[
            ["P10 net", money(nm.p10, cur)],
            ["Median net", money(nm.median, cur)],
            ["P90 net", money(nm.p90, cur)],
            ["Chance of breaking even", pct(result.probBreakEven, 0)],
          ].map(([k, v]) => (
            <div key={k} className="bg-surface px-3.5 py-2.5">
              <dt className="text-micro text-ink-2">{k}</dt>
              <dd className="tnum mt-0.5 text-lead font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <figure className="mt-4">
          <div className="h-52" role="img" aria-label={`Histogram of simulated net earnings. 10th percentile ${money(nm.p10, cur)}, median ${money(nm.median, cur)}, 90th percentile ${money(nm.p90, cur)}. ${pct(result.probBreakEven, 0)} of simulations break even.`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="#e9ecf3" />
                <XAxis dataKey="x" tickFormatter={(v: number) => money(v, cur, { compact: true })} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={{ stroke: "#dde2ec" }} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tickFormatter={(v: number) => pct(v, 0)} dataKey="share" tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} width={40} />
                <RTooltip
                  cursor={{ fill: "rgb(98 84 181 / 0.06)" }}
                  content={({ active, payload }) => {
                    const d = payload?.[0]?.payload as (typeof data)[number] | undefined;
                    if (!active || !d) return null;
                    return (
                      <div className="tnum rounded-md bg-ink px-2.5 py-1.5 text-micro text-white shadow-raised">
                        <div className="font-semibold">{pct(d.share, 1)} of simulations</div>
                        <div className="text-white/75">
                          {money(d.lo, cur)} to {money(d.hi, cur)} net
                        </div>
                      </div>
                    );
                  }}
                />
                {breakEvenX != null ? <ReferenceLine x={breakEvenX} stroke="#293449" strokeWidth={1.5} label={{ value: "Break-even", position: "insideTopRight", fontSize: 11, fill: "#293449" }} /> : null}
                <Bar dataKey="share" fill="#9e98e6" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={!reduce} animationDuration={250} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <figcaption className="mt-2 text-micro text-ink-2">
            Each funnel rate is drawn from a Beta distribution fitted to its sample counts, and hits are resampled from your comparable videos. This shows uncertainty in the inputs, not a validated forecast interval.
          </figcaption>
        </figure>
      </div>
    </Card>
  );
}
