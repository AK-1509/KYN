import { CAMPAIGN_CSV_ALIASES, mapHeaders, parseNumericCell, toMinor } from "@kyn/shared";
import { useMutation } from "@tanstack/react-query";
import Papa from "papaparse";
import { FileUp } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Dialog, Field, NativeSelect, Notice } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { money, num } from "@/lib/format";
import { ATTRIBUTION_LABELS, type AttributionMethod, type CampaignListItem, type Maturity, type ObservationResponse } from "./lib";
import { RecalibrationResult } from "./RecalibrationResult";

/** Fields the import endpoint accepts (observedAt is used only to explain rows). */
const FIELDS = ["hits", "outboundClicks", "leads", "sales", "approvedConversions", "merchantRevenueMinor", "commissionsMinor", "refunds"] as const;
type FieldKey = (typeof FIELDS)[number];
const FIELD_LABELS: Record<FieldKey, string> = {
  hits: "Views / hits",
  outboundClicks: "Clicks",
  leads: "Leads or sign-ups",
  sales: "Sales",
  approvedConversions: "Approved conversions",
  merchantRevenueMinor: "Revenue",
  commissionsMinor: "Commission earned",
  refunds: "Refunds / reversals",
};
const MONEY: FieldKey[] = ["merchantRevenueMinor", "commissionsMinor"];

type Row = Partial<Record<FieldKey, number | null>>;
interface Parsed {
  filename: string;
  headers: string[];
  raw: Array<Record<string, unknown>>;
}

function convert(raw: Record<string, unknown>, mapping: Record<FieldKey, string | null>, currency: string): { row: Row; errors: string[] } {
  const row: Row = {};
  const errors: string[] = [];
  for (const f of FIELDS) {
    const h = mapping[f];
    if (!h) continue;
    const cell = raw[h];
    const text = cell == null ? "" : String(cell).trim();
    const v = parseNumericCell(cell);
    if (v == null) {
      if (text !== "" && text !== "-" && text.toLowerCase() !== "n/a") errors.push(`${FIELD_LABELS[f]} “${text.slice(0, 20)}” isn't a number`);
      continue;
    }
    if (v < 0) {
      errors.push(`${FIELD_LABELS[f]} is negative`);
      continue;
    }
    if (MONEY.includes(f)) row[f] = toMinor(v, currency);
    else if (!Number.isInteger(v)) errors.push(`${FIELD_LABELS[f]} must be a whole number`);
    else row[f] = v;
  }
  if (row.outboundClicks != null && row.hits != null && row.outboundClicks > row.hits) errors.push("Clicks exceed views");
  if (row.approvedConversions != null && row.sales != null && row.approvedConversions > row.sales) errors.push("Approved exceeds sales");
  if (row.refunds != null && row.sales != null && row.refunds > row.sales) errors.push("Refunds exceed sales");
  if (!errors.length && FIELDS.every((f) => row[f] == null)) errors.push("No values in mapped columns");
  return { row, errors };
}

export function ImportCsvDialog({ open, onOpenChange, campaigns, defaultCampaignId }: { open: boolean; onOpenChange: (o: boolean) => void; campaigns: Array<Pick<CampaignListItem, "id" | "name" | "brandName" | "currency">>; defaultCampaignId?: string }) {
  const id = useId();
  const invalidate = useInvalidate();
  const [campaignId, setCampaignId] = useState(defaultCampaignId ?? "");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<FieldKey, string | null> | null>(null);
  const [maturity, setMaturity] = useState<Maturity>("in_progress");
  const [attribution, setAttribution] = useState<AttributionMethod>("affiliate_link");
  const [rowsAre, setRowsAre] = useState<"daily" | "running_total">("daily");
  const [result, setResult] = useState<(ObservationResponse & { rowsImported: number; rowsRejected: number }) | null>(null);

  const campaign = campaigns.find((c) => c.id === campaignId) ?? null;
  const currency = campaign?.currency ?? "USD";

  const reset = () => {
    setParsed(null);
    setMapping(null);
    setParseError(null);
    setResult(null);
  };

  const onFile = (file: File | undefined) => {
    reset();
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setParseError("That file is over 5 MB. Export a shorter date range.");
      return;
    }
    Papa.parse<Record<string, unknown>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: (res) => {
        const headers = (res.meta.fields ?? []).filter(Boolean);
        if (!headers.length || !res.data.length) {
          setParseError("No rows found. The first line should hold column names.");
          return;
        }
        if (res.data.length > 5000) {
          setParseError(`This file has ${num(res.data.length)} rows; the limit is 5,000.`);
          return;
        }
        const m = mapHeaders(headers, CAMPAIGN_CSV_ALIASES) as Record<string, string | null>;
        setMapping(Object.fromEntries(FIELDS.map((f) => [f, m[f] ?? null])) as Record<FieldKey, string | null>);
        setParsed({ filename: file.name, headers, raw: res.data });
      },
      error: (e) => setParseError(`Couldn't read that file: ${e.message}`),
    });
  };

  const rows = useMemo(() => (parsed && mapping ? parsed.raw.map((r, i) => ({ n: i + 2, ...convert(r, mapping, currency) })) : []), [parsed, mapping, currency]);
  const good = rows.filter((r) => r.errors.length === 0);
  const bad = rows.filter((r) => r.errors.length > 0);
  const mappedCount = mapping ? FIELDS.filter((f) => mapping[f]).length : 0;
  const dateCol = parsed ? mapHeaders(parsed.headers, { observedAt: CAMPAIGN_CSV_ALIASES.observedAt ?? [] }).observedAt : null;
  const dateOf = (n: number): string | undefined => {
    if (!parsed || !dateCol) return undefined;
    const v = String(parsed.raw[n - 2]?.[dateCol] ?? "").trim();
    return v && !Number.isNaN(Date.parse(v)) ? v.slice(0, 40) : undefined;
  };
  // Running totals: the latest row (by date when the file has one) is the campaign's total so far.
  const latest = good.length ? [...good].sort((x, y) => (Date.parse(dateOf(x.n) ?? "") || 0) - (Date.parse(dateOf(y.n) ?? "") || 0) || x.n - y.n).at(-1)! : null;
  const totals = FIELDS.map(
    (f) => [f, rowsAre === "running_total" ? (latest?.row[f] ?? null) : good.reduce<number | null>((s, r) => (r.row[f] == null ? s : (s ?? 0) + r.row[f]!), null)] as const,
  );

  const submit = useMutation({
    mutationFn: () =>
      api.post<ObservationResponse & { rowsImported: number; rowsRejected: number }>("/campaigns/import", {
        campaignId,
        filename: parsed?.filename.slice(0, 200),
        rows: good.map((r) => ({ ...r.row, observedAt: dateOf(r.n) })),
        rowsAre,
        rejected: bad.slice(0, 5000).map((r) => `Row ${r.n}: ${r.errors.join("; ")}`.slice(0, 300)),
        maturity,
        attributionMethod: attribution,
      }),
    onSuccess: (r) => {
      setResult(r);
      invalidate("campaigns");
      invalidate("hitlist");
      toast.success(`Imported ${num(r.rowsImported)} rows`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) setTimeout(reset, 200);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title="Import results from CSV"
      description="Upload an affiliate or analytics report. Rows are read in your browser; only the totals of valid rows are sent."
      className="max-w-3xl"
      footer={
        result ? (
          <Button onClick={() => close(false)}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button onClick={() => submit.mutate()} disabled={!campaign || !good.length} loading={submit.isPending}>
              Import {good.length ? `${num(good.length)} rows` : ""}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <RecalibrationResult result={result} extra={result.rowsRejected ? `${num(result.rowsRejected)} rows were skipped and recorded with their errors.` : undefined} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Campaign" htmlFor={`${id}-camp`}>
              <NativeSelect id={`${id}-camp`} value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                <option value="">Choose a campaign</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.brandName}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="CSV file" htmlFor={`${id}-file`}>
              <label htmlFor={`${id}-file`} className="flex h-9 cursor-pointer items-center gap-2 rounded-input border border-dashed border-line bg-sunken/50 px-3 text-small text-ink-2 hover-fine:hover:border-primary hover-fine:hover:text-ink">
                <FileUp className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{parsed?.filename ?? "Choose a .csv file"}</span>
              </label>
              <input id={`${id}-file`} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
            </Field>
          </div>

          <Notice>
            Tell KYN whether each row covers a separate period (like one day) or is a running total so far. Separate periods are added together; for running totals only the latest row counts, so nothing is double counted. The result becomes this campaign's latest results.
          </Notice>
          {parseError ? <Notice tone="negative">{parseError}</Notice> : null}

          {parsed && mapping ? (
            <>
              <section>
                <h3 className="text-small font-semibold text-ink">Match columns</h3>
                <p className="text-micro text-ink-2">
                  {mappedCount} of {FIELDS.length} matched automatically. Check them before importing.{dateCol ? ` Dates in “${dateCol}” aren't imported; totals are recorded as of today.` : ""}
                </p>
                <div className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  {FIELDS.map((f) => (
                    <div key={f} className="grid grid-cols-[140px_1fr] items-center gap-2">
                      <label htmlFor={`${id}-map-${f}`} className="text-small text-ink">
                        {FIELD_LABELS[f]}
                        {MONEY.includes(f) ? <span className="text-ink-3"> ({currency})</span> : null}
                      </label>
                      <NativeSelect id={`${id}-map-${f}`} value={mapping[f] ?? ""} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value || null })} className="h-8 text-small">
                        <option value="">Not imported</option>
                        {parsed.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-small font-semibold text-ink">Preview</h3>
                  <Badge tone="positive">{num(good.length)} valid</Badge>
                  {bad.length ? <Badge tone="negative">{num(bad.length)} with errors</Badge> : null}
                </div>
                <div className="mt-2 max-h-64 overflow-auto rounded-input border border-line-soft">
                  <table className="tnum w-full min-w-[640px] text-micro">
                    <thead className="sticky top-0 bg-sunken">
                      <tr className="text-ink-2">
                        <th scope="col" className="px-2.5 py-2 text-left font-medium">Row</th>
                        {FIELDS.filter((f) => mapping[f]).map((f) => (
                          <th key={f} scope="col" className="px-2.5 py-2 text-right font-medium">
                            {FIELD_LABELS[f]}
                          </th>
                        ))}
                        <th scope="col" className="px-2.5 py-2 text-left font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...bad, ...good].slice(0, 50).map((r) => (
                        <tr key={r.n} className={cn("border-t border-line-soft", r.errors.length && "bg-negative-soft/40")}>
                          <td className="px-2.5 py-1.5 text-ink-2">{r.n}</td>
                          {FIELDS.filter((f) => mapping[f]).map((f) => (
                            <td key={f} className="px-2.5 py-1.5 text-right text-ink">
                              {r.row[f] == null ? "—" : MONEY.includes(f) ? money(r.row[f]!, currency, { cents: true }) : num(r.row[f]!)}
                            </td>
                          ))}
                          <td className={cn("px-2.5 py-1.5", r.errors.length ? "text-negative" : "text-positive")}>{r.errors.length ? r.errors.join("; ") : "OK"}</td>
                        </tr>
                      ))}
                    </tbody>
                    {good.length ? (
                      <tfoot>
                        <tr className="border-t border-line bg-sunken/60 font-semibold">
                          <td className="px-2.5 py-1.5 text-ink">Total</td>
                          {totals
                            .filter(([f]) => mapping[f])
                            .map(([f, v]) => (
                              <td key={f} className="px-2.5 py-1.5 text-right text-ink">
                                {v == null ? "—" : MONEY.includes(f) ? money(v, currency) : num(v)}
                              </td>
                            ))}
                          <td />
                        </tr>
                      </tfoot>
                    ) : null}
                  </table>
                </div>
                {rows.length > 50 ? <p className="mt-1 text-micro text-ink-2">Showing rows with errors first, then the first valid rows, 50 of {num(rows.length)}. Totals cover every valid row.</p> : null}
              </section>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="What each row contains"
                  htmlFor={`${id}-rows`}
                  className="sm:col-span-2"
                  hint={rowsAre === "running_total" ? `Only the latest row${dateCol ? ` (by "${dateCol}")` : ""} is used.` : "All valid rows are added together."}
                >
                  <NativeSelect id={`${id}-rows`} value={rowsAre} onChange={(e) => setRowsAre(e.target.value as "daily" | "running_total")}>
                    <option value="daily">Results for a separate period (e.g. one day)</option>
                    <option value="running_total">A running total so far</option>
                  </NativeSelect>
                </Field>
                <Field label="How sales were tracked" htmlFor={`${id}-attr`}>
                  <NativeSelect id={`${id}-attr`} value={attribution} onChange={(e) => setAttribution(e.target.value as AttributionMethod)}>
                    {(Object.keys(ATTRIBUTION_LABELS) as AttributionMethod[]).map((a) => (
                      <option key={a} value={a}>
                        {ATTRIBUTION_LABELS[a]}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Are these results final?" htmlFor={`${id}-mat`} hint={maturity === "mature" ? "Final results update your forecasts and hitlist." : "Stored, but forecasts don't change until you mark results final."}>
                  <NativeSelect id={`${id}-mat`} value={maturity} onChange={(e) => setMaturity(e.target.value as Maturity)}>
                    <option value="in_progress">Still coming in</option>
                    <option value="mature">Final (window closed, returns settled)</option>
                  </NativeSelect>
                </Field>
              </div>
            </>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
