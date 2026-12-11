import type { ImportedDeal, InterpretResult } from "@kyn/intelligence";
import { CONVERSION_FAMILY_LABELS } from "@kyn/shared";
import { FileText, Upload, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Badge, Field, Notice, Textarea, Tooltip } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { dateShort, money, num } from "@/lib/format";
import type { DataImport } from "./useDataImport";

export const ACCEPT = ".csv,.tsv,.xlsx,.xlsm,.docx,.zip,.txt,.md,.eml,text/csv,text/plain,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const KIND_LABELS: Record<string, string> = {
  videos: "Videos",
  geography: "Viewers by country",
  demographics: "Age and gender",
  deals: "Sponsorship deals",
  performance: "Results by date",
  transactions: "Orders and commissions",
  text: "Text",
  unknown: "Not recognised",
};

/** Drop zone for any number of files, plus a box for pasted text or cells. */
export function ImportInputs({ imp, compact = false }: { imp: DataImport; compact?: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const pasteId = useId();
  const [dragging, setDragging] = useState(false);
  return (
    <div className="space-y-4">
      <input ref={fileRef} type="file" multiple accept={ACCEPT} className="sr-only" aria-label="Choose files to import" onChange={(e) => { if (e.target.files?.length) void imp.addFiles([...e.target.files]); e.target.value = ""; }} />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) void imp.addFiles([...e.dataTransfer.files]);
        }}
        className={cn("press flex w-full flex-col items-center gap-2 rounded-card border border-dashed bg-[#fbfbfe] px-6 text-center transition-colors hover-fine:hover:border-primary", compact ? "py-6" : "py-9", dragging ? "border-primary" : "border-[#c9cfdc]")}
      >
        <Upload className="size-6 text-primary" aria-hidden />
        <span className="text-body font-medium">{imp.reading ? "Reading…" : "Drop files here or choose them"}</span>
        <span className="max-w-md text-micro text-ink-2">YouTube Studio exports (.zip or .csv), deal trackers (.xlsx, .csv), affiliate reports, contracts and recap emails (.docx, .txt). Read in your browser; nothing is uploaded until you confirm.</span>
      </button>
      {imp.files.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Files added">
          {imp.files.map((f) => (
            <li key={f.name} className="flex items-center gap-1.5 rounded-full border border-line bg-surface py-1 pr-1 pl-3 text-small">
              <FileText className="size-3.5 text-ink-3" aria-hidden />
              <span className="max-w-[220px] truncate">{f.name}</span>
              <button type="button" className="press rounded-full p-1 text-ink-3 hover-fine:hover:bg-sunken hover-fine:hover:text-ink" aria-label={`Remove ${f.name}`} onClick={() => imp.removeFile(f.name)}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Field label="Or paste anything" htmlFor={pasteId} hint="Cells copied from a spreadsheet, a sponsor's recap email, notes. KYN looks for brands with numbers next to them.">
        <Textarea id={pasteId} rows={compact ? 3 : 4} value={imp.pasted} onChange={(e) => imp.setPasted(e.target.value)} placeholder={"e.g. The NordVPN video in March got 41,200 views, 415 link clicks and 33 sales. Fee $2,500."} />
      </Field>
    </div>
  );
}

/** What was recognised in each file, and what couldn't be read. */
export function FoundSummary({ result }: { result: InterpretResult }) {
  const counts = [
    result.videos.length ? `${num(result.videos.length)} videos` : null,
    result.geography ? `viewers in ${num(Object.keys(result.geography).length)} countries` : null,
    result.age || result.gender ? "age and gender" : null,
    result.deals.length ? `${num(result.deals.length)} sponsorships` : null,
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      <p className="text-body">
        <span className="font-semibold">Found:</span> {counts.length ? counts.join(" · ") : "nothing usable yet"}
      </p>
      <ul className="flex flex-col gap-1.5 text-small" aria-label="Files read">
        {result.datasets.map((d, i) => (
          <li key={`${d.source}-${i}`} className="flex flex-wrap items-center gap-2">
            <Badge tone={d.kind === "unknown" ? "caution" : d.used ? "positive" : "neutral"}>{KIND_LABELS[d.kind] ?? d.kind}</Badge>
            <span className="min-w-0 truncate text-ink-2">{d.source}</span>
            {d.kind !== "text" && d.kind !== "unknown" ? <span className="tnum text-micro text-ink-3">{num(d.used)} used{d.skipped ? `, ${num(d.skipped)} skipped` : ""}</span> : null}
          </li>
        ))}
      </ul>
      {result.warnings.length ? (
        <Notice tone="caution">
          <ul className="list-disc space-y-0.5 pl-4">
            {result.warnings.slice(0, 8).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
    </div>
  );
}

function conversions(d: ImportedDeal): { value: number | null; label: string } {
  const label = CONVERSION_FAMILY_LABELS[d.family].plural.replace(/^approved |^payable |^qualified /, "");
  const value = d.family === "leads" ? d.leads : d.family === "installs" ? d.installs : d.family === "subscriptions" ? (d.trials ?? d.sales) : d.sales;
  return { value, label: d.family === "subscriptions" && d.trials != null ? "trials" : label };
}

/** Past sponsorships found in the files, each included or left out with one click. */
export function DealReview({ imp }: { imp: DataImport }) {
  if (!imp.deals.length) return null;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lead font-semibold">Past sponsorships</h3>
        <span className="tnum text-small text-ink-2">
          {num(imp.included.length)} of {num(imp.deals.length)} selected
        </span>
      </div>
      <div className="max-h-[340px] overflow-auto rounded-input border border-line">
        <table className="w-full min-w-[540px] text-small">
          <thead className="sticky top-0 bg-[#fafbfd]">
            <tr className="text-left text-micro text-ink-2">
              <th className="w-9 px-3 py-2"><span className="sr-only">Include</span></th>
              <th className="px-2 py-2 font-medium">Brand</th>
              <th className="px-2 py-2 font-medium">Date</th>
              <th className="px-2 py-2 text-right font-medium">Views</th>
              <th className="px-2 py-2 text-right font-medium">Clicks</th>
              <th className="px-2 py-2 text-right font-medium">Conversions</th>
              <th className="px-3 py-2 text-right font-medium">Fee</th>
            </tr>
          </thead>
          <tbody>
            {imp.deals.map((d) => {
              const on = imp.isIncluded(d);
              const conv = conversions(d);
              return (
                <tr key={d.key} className={cn("border-t border-line-soft", !on && "text-ink-3")}>
                  <td className="px-3 py-2">
                    <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={on} onChange={() => imp.toggle(d.key)} aria-label={`Include ${d.brand}${d.date ? ` on ${dateShort(d.date)}` : ""}`} />
                  </td>
                  <td className="max-w-[180px] px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("truncate font-medium", on && "text-ink")}>{d.brand}</span>
                      {d.needsReview || d.notes.length ? (
                        <Tooltip content={<span className="block max-w-xs">{[d.origin === "text" ? "Read from text; check the numbers." : d.origin === "description" ? "Found in a video description; no results yet." : null, ...d.notes].filter(Boolean).join(" · ")}</span>}>
                          <span tabIndex={0}>
                            <Badge tone={d.needsReview ? "caution" : "neutral"}>{d.needsReview ? "Check" : "Notes"}</Badge>
                          </span>
                        </Tooltip>
                      ) : null}
                    </div>
                    {d.videoTitle ? <div className="truncate text-micro text-ink-2">{d.videoTitle}</div> : null}
                  </td>
                  <td className="tnum px-2 py-2 whitespace-nowrap">{d.date ? dateShort(d.date) : "—"}</td>
                  <td className="tnum px-2 py-2 text-right">{num(d.views)}</td>
                  <td className="tnum px-2 py-2 text-right">{num(d.clicks)}</td>
                  <td className="tnum px-2 py-2 text-right">
                    {conv.value == null ? "—" : num(conv.value)} {conv.value != null ? <span className="text-micro text-ink-3">{conv.label}</span> : null}
                  </td>
                  <td className="tnum px-3 py-2 text-right whitespace-nowrap">{d.feeMinor == null ? "—" : money(d.feeMinor, d.currency ?? "USD")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-micro text-ink-2">Each selected row becomes a completed campaign. Rows marked Check were read from text or have a value KYN had to interpret; hover for details. Unknown brands are added as private sponsors only you can see.</p>
    </div>
  );
}
