import { CONVERSION_FAMILY_LABELS, type ConversionFamily } from "@kyn/shared";
import { Card, CardHeader, Tooltip } from "@/components/ui/primitives";
import { money, num, pct } from "@/lib/format";

interface Pooled {
  rate: number | null;
  k: number;
  n: number;
  campaigns: number;
}
export interface YourNumbersData {
  families: Array<{ family: ConversionFamily; campaigns: number; ctr: Pooled; conversion: Pooled; approval: Pooled }>;
  feePerThousandViews: Array<{ currency: string; medianMinor: number; low: number; high: number; deals: number }>;
}

function Rate({ p, of }: { p: Pooled; of: string }) {
  if (p.rate == null) return <span className="text-ink-3">—</span>;
  return (
    <Tooltip content={`${num(p.k)} of ${num(p.n)} ${of}, pooled across ${num(p.campaigns)} campaign${p.campaigns === 1 ? "" : "s"}`}>
      <span tabIndex={0} className="tnum cursor-help border-b border-dotted border-ink-3/70 font-medium text-ink">
        {pct(p.rate, p.rate < 0.01 ? 2 : 1)}
      </span>
    </Tooltip>
  );
}

/** The creator's own rates per conversion type and their own fee per 1,000 views. Never pooled across types. */
export function YourNumbers({ data }: { data: YourNumbersData }) {
  if (!data.families.length && !data.feePerThousandViews.length) return null;
  return (
    <Card className="mb-6">
      <CardHeader title="Your sponsorship numbers" description="From your finished campaigns only. Forecasts use these ahead of industry benchmarks." />
      <div className="overflow-x-auto px-5 pb-4">
        {data.families.length ? (
          <table className="w-full min-w-[560px] text-small">
            <thead>
              <tr className="text-left text-micro text-ink-2">
                <th className="py-2 font-medium">Conversion type</th>
                <th className="py-2 text-right font-medium">Campaigns</th>
                <th className="py-2 text-right font-medium">Click-through</th>
                <th className="py-2 text-right font-medium">Conversion</th>
                <th className="py-2 text-right font-medium">Approval</th>
              </tr>
            </thead>
            <tbody>
              {data.families.map((f) => (
                <tr key={f.family} className="border-t border-line-soft">
                  <td className="py-2 font-medium">{CONVERSION_FAMILY_LABELS[f.family].title}</td>
                  <td className="tnum py-2 text-right">{num(f.campaigns)}</td>
                  <td className="py-2 text-right"><Rate p={f.ctr} of="views clicked" /></td>
                  <td className="py-2 text-right"><Rate p={f.conversion} of="clicks converted" /></td>
                  <td className="py-2 text-right"><Rate p={f.approval} of="conversions approved" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {data.feePerThousandViews.length ? (
          <div className="mt-3 flex flex-wrap gap-x-8 gap-y-2 border-t border-line-soft pt-3 text-small">
            {data.feePerThousandViews.map((f) => (
              <div key={f.currency}>
                <div className="text-micro text-ink-2">Your fee per 1,000 views ({f.currency})</div>
                <div className="tnum text-lead font-semibold">{money(f.medianMinor, f.currency, { cents: true })}</div>
                <div className="tnum text-micro text-ink-2">
                  Median of {num(f.deals)} paid deal{f.deals === 1 ? "" : "s"}
                  {f.deals > 1 ? `, range ${money(f.low, f.currency, { cents: true })}–${money(f.high, f.currency, { cents: true })}` : ""}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
