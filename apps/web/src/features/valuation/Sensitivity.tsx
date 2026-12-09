import { commissionForTarget, econInputsFromForecast, feeToMatch, rateAxis, salesForTarget, sensitivityGrid, type Forecast } from "@kyn/intelligence";
import { toMinor } from "@kyn/shared";
import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Card, CardHeader, Field, Notice, Tooltip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { money, num, pct } from "@/lib/format";
import { minorToInput, NumberInput, parseMajorToMinor } from "./shared";

/** Sequential mint ramp for profitable cells (light → dark = more net earnings). */
const MINT = ["#eef8f3", "#d6f0e5", "#b5e4d2", "#8fd2b8", "#5fb497", "#2f8a6c"];
/** Below break-even: flat lavender wash with a 45° hatch as a second, non-color channel. */
const LOSS_BG = "repeating-linear-gradient(135deg, #ebeafb 0 5px, #dcd9f7 5px 6px)";

type Cell = { ctr: number; cvr: number; netMinor: number | null; approved: number };

export function SensitivityCard({ forecast: f }: { forecast: Forecast }) {
  const base = econInputsFromForecast(f);
  const data = useMemo(() => {
    if (!base) return null;
    const ctrs = rateAxis(base.ctr, 7, 4);
    const cvrs = rateAxis(base.cvr, 7, 4);
    const grid = sensitivityGrid(base, ctrs, cvrs);
    return { ctrs, cvrs, grid };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(base)]);
  const [active, setActive] = useState<Cell | null>(null);
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const tableId = useId();
  const gridId = useId();

  if (!base || !data) {
    return (
      <Card>
        <CardHeader title="Profitability by CTR and conversion rate" />
        <div className="px-5 pb-5">
          <Notice tone="caution">The heatmap needs both a click-through rate and a conversion rate. Add the missing rate in Assumptions to see it.</Notice>
        </div>
      </Card>
    );
  }
  const { ctrs, cvrs, grid } = data;
  const nets = grid.map((c) => c.netMinor);
  if (nets.every((n) => n == null)) {
    return (
      <Card>
        <CardHeader title="Profitability by CTR and conversion rate" />
        <div className="px-5 pb-5">
          <Notice tone="caution">Earnings are unavailable, so there is nothing to map. Add a commission or payout per conversion in Assumptions.</Notice>
        </div>
      </Card>
    );
  }
  if (base.payoutMinor == null) {
    return (
      <Card>
        <CardHeader title="Profitability by CTR and conversion rate" />
        <div className="px-5 pb-5">
          <Notice>This is a fixed-fee deal: earnings don't change with CTR or conversion rate, so a heatmap would be flat. Net earnings are {money(nets[0] ?? null, f.currency)} at any rate.</Notice>
        </div>
      </Card>
    );
  }

  const maxPos = Math.max(0, ...nets.map((n) => n ?? 0));
  const shade = (n: number | null) => {
    if (n == null) return { background: "#f1f3f9" };
    if (n < 0) return { background: LOSS_BG };
    const t = maxPos > 0 ? n / maxPos : 0;
    return { background: MINT[Math.min(MINT.length - 1, Math.floor(t * (MINT.length - 0.001)))] };
  };
  const darkText = (n: number | null) => n != null && n >= 0 && maxPos > 0 && n / maxPos >= 4 / 6;
  const cell = (ri: number, ci: number) => grid[ri * ctrs.length + ci] ?? null;
  const mid = Math.floor(ctrs.length / 2);
  const rowsTopDown = cvrs.map((_, i) => cvrs.length - 1 - i); // highest CVR on top
  const sign = (c: Cell | null) => (c?.netMinor == null ? null : c.netMinor >= 0);
  const label = (c: Cell) => `CTR ${pct(c.ctr, 2)}, conversion rate ${pct(c.cvr, 2)}: ${c.netMinor == null ? "earnings unavailable" : `${money(c.netMinor, f.currency)} net`}, ${num(c.approved, 1)} ${f.payableEventLabel}${c.netMinor != null && c.netMinor < 0 ? ", below break-even" : ""}`;
  const shown = active ?? cell(mid, mid);
  const [fr, fc] = focus ?? [mid, mid];
  const onKey = (e: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const m = moves[e.key];
    let next: [number, number] | null = null;
    if (m) next = [Math.min(cvrs.length - 1, Math.max(0, fr + m[0])), Math.min(ctrs.length - 1, Math.max(0, fc + m[1]))];
    else if (e.key === "Home") next = [fr, 0];
    else if (e.key === "End") next = [fr, ctrs.length - 1];
    if (!next) return;
    e.preventDefault();
    setFocus(next);
    document.getElementById(`${gridId}-${next[0]}-${next[1]}`)?.focus();
  };

  return (
    <Card>
      <CardHeader title="Profitability by CTR and conversion rate" description="Net earnings across a range of rates around this forecast, from a quarter to four times each. Other inputs stay fixed." />
      <div className="px-5 pb-5">
        <div className="flex flex-col gap-5 lg:flex-row">
          <div className="min-w-0 flex-1">
            <div className="flex">
              <div className="flex w-5 shrink-0 items-center justify-center" aria-hidden>
                <span className="-rotate-90 text-micro whitespace-nowrap text-ink-2">Conversion rate</span>
              </div>
              <div className="min-w-0 flex-1">
                <div role="grid" aria-label="Net earnings by click-through rate and conversion rate" aria-describedby={tableId} className="grid gap-[2px]" style={{ gridTemplateColumns: `52px repeat(${ctrs.length}, minmax(0, 1fr))` }} onMouseLeave={() => setActive(null)} onKeyDown={onKey}>
                  {rowsTopDown.map((ri) => (
                    <div role="row" key={ri} className="contents">
                      <div role="rowheader" className="tnum flex items-center justify-end pr-1.5 text-micro text-ink-2">
                        {pct(cvrs[ri], 2)}
                      </div>
                      {ctrs.map((_, ci) => {
                        const c = cell(ri, ci)!;
                        const isCurrent = ri === mid && ci === mid;
                        const right = ci < ctrs.length - 1 ? cell(ri, ci + 1) : null;
                        const above = ri < cvrs.length - 1 ? cell(ri + 1, ci) : null;
                        const edgeRight = right && sign(right) !== sign(c);
                        const edgeTop = above && sign(above) !== sign(c);
                        return (
                          <Tooltip
                            key={ci}
                            content={
                              <span className="tnum">
                                <strong className="font-semibold">{c.netMinor == null ? "Unavailable" : money(c.netMinor, f.currency)}</strong> net · {num(c.approved, 1)} {f.payableEventLabel}
                                <br />
                                CTR {pct(c.ctr, 2)} · conv. {pct(c.cvr, 2)}
                              </span>
                            }
                          >
                          <button
                            type="button"
                            role="gridcell"
                            id={`${gridId}-${ri}-${ci}`}
                            tabIndex={ri === fr && ci === fc ? 0 : -1}
                            aria-label={label(c) + (isCurrent ? " (current forecast)" : "")}
                            onMouseEnter={() => setActive(c)}
                            onFocus={() => {
                              setActive(c);
                              setFocus([ri, ci]);
                            }}
                            onBlur={() => setActive(null)}
                            className={cn("relative h-9 rounded-[4px] outline-offset-1 transition-[filter] duration-100 hover-fine:hover:brightness-95 sm:h-10", active === c && "ring-2 ring-ink/60")}
                            style={shade(c.netMinor)}
                          >
                            {edgeRight ? <span aria-hidden className="absolute top-[-1px] right-[-2px] bottom-[-1px] w-[2px] translate-x-0 rounded-full bg-ink" /> : null}
                            {edgeTop ? <span aria-hidden className="absolute top-[-2px] right-[-1px] left-[-1px] h-[2px] rounded-full bg-ink" /> : null}
                            {isCurrent ? (
                              <span aria-hidden className={cn("absolute inset-0 m-auto size-3 rounded-full border-2", darkText(c.netMinor) ? "border-white bg-white/30" : "border-primary bg-surface")} />
                            ) : null}
                          </button>
                          </Tooltip>
                        );
                      })}
                    </div>
                  ))}
                  <div aria-hidden />
                  {ctrs.map((r, i) => (
                    <div key={i} aria-hidden className="tnum pt-1 text-center text-micro text-ink-2">
                      {pct(r, r < 0.01 ? 2 : 1)}
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-center text-micro text-ink-2">Click-through rate</div>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-3 lg:w-56">
            <div className="rounded-input border border-line-soft bg-sunken/50 px-3.5 py-3" aria-live="polite">
              <div className="text-micro text-ink-2">{active ? "Selected cell" : "Current forecast"}</div>
              {shown ? (
                <>
                  <div className={cn("tnum mt-0.5 text-title font-semibold", (shown.netMinor ?? 0) < 0 ? "text-negative" : "text-ink")}>{shown.netMinor == null ? "Unavailable" : money(shown.netMinor, f.currency)}</div>
                  <div className="tnum text-micro text-ink-2">
                    {num(shown.approved, 1)} {f.payableEventLabel}
                  </div>
                  <div className="tnum mt-1 text-micro text-ink-2">
                    CTR {pct(shown.ctr, 2)} · conv. {pct(shown.cvr, 2)}
                  </div>
                </>
              ) : null}
            </div>
            <ul className="space-y-1.5 text-micro text-ink-2">
              <li className="flex items-center gap-2">
                <span className="h-3 w-8 rounded-[3px]" style={{ background: `linear-gradient(90deg, ${MINT[0]}, ${MINT[MINT.length - 1]})` }} aria-hidden />
                Net earnings, $0 to {money(maxPos, f.currency, { compact: true })}
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-8 rounded-[3px]" style={{ background: LOSS_BG }} aria-hidden />
                Below break-even (a loss)
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-3 w-8 items-center" aria-hidden>
                  <span className="h-[2px] w-full rounded-full bg-ink" />
                </span>
                Break-even boundary
              </li>
              <li className="flex items-center gap-2">
                <span className="flex w-8 justify-center" aria-hidden>
                  <span className="size-3 rounded-full border-2 border-primary bg-surface" />
                </span>
                This forecast
              </li>
            </ul>
          </div>
        </div>
        <details className="mt-4 text-small">
          <summary className="cursor-pointer text-small font-medium text-primary">Show as table</summary>
          <div className="mt-2 overflow-x-auto">
            <table id={tableId} className="tnum w-full min-w-[560px] text-micro">
              <caption className="sr-only">Net earnings by conversion rate (rows) and click-through rate (columns)</caption>
              <thead>
                <tr className="text-ink-2">
                  <th scope="col" className="py-1.5 pr-2 text-left font-medium">Conv. \ CTR</th>
                  {ctrs.map((r, i) => (
                    <th key={i} scope="col" className="px-1.5 py-1.5 text-right font-medium">
                      {pct(r, 2)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rowsTopDown.map((ri) => (
                  <tr key={ri} className="border-t border-line-soft">
                    <th scope="row" className="py-1.5 pr-2 text-left font-medium text-ink-2">
                      {pct(cvrs[ri], 2)}
                    </th>
                    {ctrs.map((_, ci) => {
                      const c = cell(ri, ci)!;
                      return (
                        <td key={ci} className={cn("px-1.5 py-1.5 text-right", (c.netMinor ?? 0) < 0 ? "text-negative" : "text-ink", ri === mid && ci === mid && "font-semibold underline")}>
                          {money(c.netMinor, f.currency)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------- */
/* Negotiation calculators                                          */
/* ---------------------------------------------------------------- */

function MoneyField({ label, value, onChange, currency, hint }: { label: string; value: number | null; onChange: (v: number | null) => void; currency: string; hint?: string }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <NumberInput id={id} value={value} prefix={currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency === "JPY" ? "¥" : "$"} toText={(v) => minorToInput(v, currency)} fromText={(s) => parseMajorToMinor(s, currency) ?? undefined} onCommit={onChange} />
    </Field>
  );
}

function Result({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <div className={cn("tnum mt-3 rounded-input bg-sunken/70 px-3 py-2.5 text-small", muted ? "text-ink-2" : "text-ink")}>{children}</div>;
}

export function CalculatorsCard({ forecast: f }: { forecast: Forecast }) {
  const cur = f.currency;
  // Follows the forecast until the user types their own amount.
  const [matchEdited, setMatchNet] = useState<number | null | undefined>(undefined);
  const matchNet = matchEdited !== undefined ? matchEdited : f.netEarningsMinor != null ? Math.max(0, Math.round(f.netEarningsMinor)) : toMinor(500, cur);
  const [target, setTarget] = useState<number | null>(() => toMinor(1000, cur));
  const approved = f.expectedApproved;
  const payout = f.payoutPerConversionMinor;
  const fee = f.guaranteedFeeMinor;
  const costs = f.campaignCostsMinor;

  const flatFee = matchNet != null ? feeToMatch(matchNet, 0, null, costs) : null;
  const feeOnTop = matchNet != null && approved != null && payout != null ? feeToMatch(matchNet, approved, payout, costs) : null;
  const sales = target != null && payout != null ? salesForTarget(target, payout, fee, costs) : null;
  const commission = target != null && approved != null && f.aovMinor != null ? commissionForTarget(target, approved, f.aovMinor, fee, costs) : null;
  const unit = f.payableEventLabel;

  return (
    <Card>
      <CardHeader title="Negotiation calculators" description="Turn this forecast into numbers you can take into a conversation. They use the expected values above, not guarantees." />
      <div className="grid gap-px overflow-hidden rounded-b-card border-t border-line-soft bg-line-soft md:grid-cols-3">
        <div className="bg-surface p-5">
          <h3 className="text-small font-semibold text-ink">What fee would match this forecast?</h3>
          <div className="mt-3">
            <MoneyField label="Net earnings to match" value={matchNet} onChange={setMatchNet} currency={cur} hint="Defaults to this forecast's expected net." />
          </div>
          <Result muted={flatFee == null}>
            {flatFee == null ? (
              "Enter an amount."
            ) : (
              <>
                <div>
                  Flat fee, no commission: <strong className="font-semibold">{money(flatFee, cur)}</strong>
                </div>
                <div className="mt-1 text-ink-2">{feeOnTop == null ? "No payout per conversion, so there's no commission to add to." : <>Fee on top of this commission: <strong className="font-semibold text-ink">{money(feeOnTop, cur)}</strong></>}</div>
              </>
            )}
          </Result>
        </div>
        <div className="bg-surface p-5">
          <h3 className="text-small font-semibold text-ink">Sales needed to earn a target</h3>
          <div className="mt-3">
            <MoneyField label="Target net earnings" value={target} onChange={setTarget} currency={cur} />
          </div>
          <Result muted={sales == null}>
            {payout == null || payout <= 0 ? (
              "Needs a payout per conversion. Add a commission and order value, or a payout, in Assumptions."
            ) : sales == null ? (
              "Enter a target."
            ) : (
              <>
                <strong className="font-semibold">{num(sales)}</strong> {unit} at {money(payout, cur, { cents: true })} each
                {approved != null ? <div className="mt-1 text-ink-2">This forecast expects {num(approved, approved < 10 ? 1 : 0)}.</div> : null}
              </>
            )}
          </Result>
        </div>
        <div className="bg-surface p-5">
          <h3 className="text-small font-semibold text-ink">Commission needed to earn a target</h3>
          <div className="mt-3">
            <MoneyField label="Target net earnings" value={target} onChange={setTarget} currency={cur} hint="Shared with the sales calculator." />
          </div>
          <Result muted={commission == null}>
            {f.aovMinor == null ? (
              "Needs an average order value. Add one in Assumptions."
            ) : approved == null || approved <= 0 ? (
              "Needs a positive conversion estimate."
            ) : commission == null ? (
              "Enter a target."
            ) : (
              <>
                <strong className="font-semibold">{commission.toFixed(1)}%</strong> of a {money(f.aovMinor, cur)} order
                <div className="mt-1 text-ink-2">At {num(approved, approved < 10 ? 1 : 0)} expected {unit}.{commission > 100 ? " Above 100%, so not reachable through commission alone." : ""}</div>
              </>
            )}
          </Result>
        </div>
      </div>
    </Card>
  );
}
