import { useMutation } from "@tanstack/react-query";
import { AUDIENCE_CSV_ALIASES, VIDEO_CSV_ALIASES, cleanImportedCell, mapHeaders, normalizeHeader, parseNumericCell, videoInputSchema, type VideoInput } from "@kyn/shared";
import Papa from "papaparse";
import { CircleAlert, FileUp, FlaskConical } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Dialog, Field, NativeSelect, Notice, Switch, Tabs, TabsList } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { num, pct } from "@/lib/format";
import { useSession } from "@/stores/session";
import { countryName } from "./data";

export type ImportKind = "videos" | "audience";
type Target = "geography" | "ageDistribution" | "genderDistribution";
const TARGET_LABELS: Record<Target, string> = { geography: "Geography (countries)", ageDistribution: "Viewer age", genderDistribution: "Viewer gender" };

const VIDEO_FIELDS: Array<{ key: string; label: string; required?: boolean }> = [
  { key: "title", label: "Title", required: true },
  { key: "views", label: "Views" },
  { key: "publishedAt", label: "Published" },
  { key: "likes", label: "Likes" },
  { key: "comments", label: "Comments" },
  { key: "durationSeconds", label: "Duration" },
  { key: "description", label: "Description" },
  { key: "externalId", label: "Video ID" },
];
const AUDIENCE_FIELDS = [
  { key: "dimension", label: "Category (country, age or gender)", required: true },
  { key: "share", label: "Share of views", required: true },
];
const MAX_ROWS = 1000;

type Parsed = { headers: string[]; rows: Record<string, string>[]; filename: string };
type RowResult<T> = { n: number; preview: string[]; value?: T; error?: string; skipped?: boolean };

function parseDuration(v: string): number | null {
  const s = cleanImportedCell(v);
  if (!s) return null;
  if (s.includes(":")) {
    const parts = s.split(":").map(Number);
    if (parts.some((p) => !Number.isFinite(p))) return NaN;
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }
  return parseNumericCell(s);
}

function parseDate(v: string): string | null | "invalid" {
  const s = cleanImportedCell(v);
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "invalid";
  return d.toISOString().slice(0, 10);
}

function videoRows(p: Parsed, map: Record<string, string | null>): RowResult<VideoInput>[] {
  const get = (r: Record<string, string>, k: string) => (map[k] ? r[map[k]!] ?? "" : "");
  return p.rows.map((r, i) => {
    const n = i + 2; // header is row 1
    const title = cleanImportedCell(get(r, "title"));
    const intField = (k: string) => {
      const raw = get(r, k);
      const v = parseNumericCell(raw);
      return v == null ? null : Math.round(v);
    };
    const preview = [title || "—", get(r, "views"), get(r, "publishedAt")];
    if (/^total$/i.test(title)) return { n, preview, skipped: true };
    if (!title) return { n, preview, error: "Missing title" };
    const date = parseDate(get(r, "publishedAt"));
    if (date === "invalid") return { n, preview, error: "Published date not recognised" };
    const dur = parseDuration(get(r, "durationSeconds"));
    if (dur != null && !Number.isFinite(dur)) return { n, preview, error: "Duration not recognised" };
    const candidate = {
      title: title.slice(0, 300),
      views: intField("views"),
      likes: intField("likes"),
      comments: intField("comments"),
      publishedAt: date,
      durationSeconds: dur == null ? null : Math.round(dur),
      description: cleanImportedCell(get(r, "description")).slice(0, 5000),
      externalId: cleanImportedCell(get(r, "externalId")).slice(0, 64) || undefined,
    };
    const res = videoInputSchema.safeParse(candidate);
    if (!res.success) {
      const issue = res.error.issues[0];
      const field = VIDEO_FIELDS.find((f) => f.key === issue?.path[0])?.label ?? "Row";
      return { n, preview, error: `${field}: ${issue?.message ?? "invalid"}` };
    }
    return { n, preview, value: res.data };
  });
}

function detectTarget(header: string | null): Target {
  const h = normalizeHeader(header ?? "");
  if (h.includes("age")) return "ageDistribution";
  if (h.includes("gender")) return "genderDistribution";
  return "geography";
}

function normaliseKey(raw: string, target: Target): string {
  const s = cleanImportedCell(raw);
  if (target === "geography") return /^[a-z]{2}$/i.test(s) ? s.toUpperCase() : s;
  if (target === "ageDistribution") return s.replace(/^age\s*/i, "");
  return s.toLowerCase().replace(/\s+/g, "_");
}

function audienceRows(p: Parsed, map: Record<string, string | null>, target: Target): RowResult<{ key: string; share: number }>[] {
  const dim = map.dimension;
  const sh = map.share;
  const raw = p.rows.map((r) => ({ key: dim ? r[dim] ?? "" : "", share: sh ? parseNumericCell(r[sh] ?? "") : null, rawShare: sh ? r[sh] ?? "" : "" }));
  // If any value is above 1 the column is in percent points (e.g. "42.1"), not fractions.
  const percentPoints = raw.some((r) => r.share != null && r.share > 1 && !String(r.rawShare).includes("%"));
  return raw.map((r, i) => {
    const n = i + 2;
    const key = normaliseKey(r.key, target);
    const preview = [key || "—", r.rawShare];
    if (/^total$/i.test(key)) return { n, preview, skipped: true };
    if (!key) return { n, preview, error: "Missing category" };
    if (key.length > 40) return { n, preview, error: "Category name is longer than 40 characters" };
    if (r.share == null) return { n, preview, error: "Share is not a number" };
    const share = percentPoints ? r.share / 100 : r.share;
    if (share < 0 || share > 1) return { n, preview, error: "Share must be between 0% and 100%" };
    return { n, preview, value: { key, share } };
  });
}

export function CsvImportDialog({ open, onOpenChange, creatorId, initialKind = "videos" }: { open: boolean; onOpenChange: (o: boolean) => void; creatorId: string; initialKind?: ImportKind }) {
  const [kind, setKind] = useState<ImportKind>(initialKind);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [map, setMap] = useState<Record<string, string | null>>({});
  const [target, setTarget] = useState<Target>("geography");
  const [replace, setReplace] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();
  const mode = useSession((s) => s.mode);
  const invalidate = useInvalidate();

  useEffect(() => {
    if (open) {
      setKind(initialKind);
      reset();
    }
  }, [open, initialKind]);

  function reset() {
    setParsed(null);
    setParseError(null);
    setMap({});
    setReplace(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setParseError("That file is larger than 5 MB. Export a shorter date range or fewer columns.");
      return;
    }
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim(),
      complete: (res) => {
        const headers = (res.meta.fields ?? []).filter(Boolean);
        if (!headers.length || !res.data.length) {
          setParseError("We couldn't find a header row and data in that file. Check that it's a CSV export.");
          return;
        }
        setParseError(null);
        setParsed({ headers, rows: res.data, filename: file.name });
        const m = mapHeaders(headers, kind === "videos" ? VIDEO_CSV_ALIASES : AUDIENCE_CSV_ALIASES);
        setMap(m);
        if (kind === "audience") setTarget(detectTarget(m.dimension ?? null));
      },
      error: (e) => setParseError(`Couldn't read the file: ${e.message}`),
    });
  };

  const results = useMemo(() => {
    if (!parsed) return null;
    return kind === "videos" ? videoRows(parsed, map) : audienceRows(parsed, map, target);
  }, [parsed, map, kind, target]);

  const valid = results?.filter((r) => r.value) ?? [];
  const invalid = results?.filter((r) => r.error) ?? [];
  const skipped = results?.filter((r) => r.skipped).length ?? 0;
  const fields = kind === "videos" ? VIDEO_FIELDS : AUDIENCE_FIELDS;
  const missingRequired = fields.filter((f) => f.required && !map[f.key]);
  const audienceSum = kind === "audience" ? valid.reduce((s, r) => s + (r.value as { share: number }).share, 0) : 0;
  const tooMany = valid.length > MAX_ROWS;

  const submit = useMutation({
    mutationFn: async () => {
      const rejected = invalid.slice(0, 1000).map((r) => `Row ${r.n}: ${r.error}`.slice(0, 300));
      if (kind === "videos") {
        const rows = valid.slice(0, MAX_ROWS).map((r) => r.value as VideoInput);
        // Classified in the browser; if that fails for any reason the API classifies instead.
        const classified = await import("@/lib/classifyImport").then((m) => m.classifyForImport(rows)).catch(() => ({}));
        return api.post<{ accepted: number; rejected: number }>("/audience/import", { kind: "videos", creatorId, filename: parsed?.filename.slice(0, 200), replace, rows, rejected, ...classified });
      }
      const dist: Record<string, number> = {};
      for (const r of valid) {
        const v = r.value as { key: string; share: number };
        dist[v.key] = Math.min(1, (dist[v.key] ?? 0) + v.share);
      }
      return api.post<{ accepted: number; rejected: number }>("/audience/import", { kind: "audience", creatorId, filename: parsed?.filename.slice(0, 200), [target]: dist, rejected });
    },
    onSuccess: (r) => {
      toast.success(kind === "videos" ? `Imported ${num(r.accepted)} videos` : `Imported ${TARGET_LABELS[target].toLowerCase()}`, {
        description: r.rejected ? `${num(r.rejected)} rows with errors were skipped.` : kind === "videos" ? "Each video was classified. Review the results in your content library." : undefined,
      });
      void invalidate();
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const canSubmit = !!parsed && !missingRequired.length && valid.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Import from CSV"
      description="Files are read in your browser. Only the rows you import are sent to KYN."
      className="max-w-3xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => submit.mutate()} disabled={!canSubmit} loading={submit.isPending}>
            {kind === "videos" ? `Import ${num(Math.min(valid.length, MAX_ROWS))} videos` : `Import ${valid.length} rows`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Tabs
          value={kind}
          onValueChange={(v) => {
            setKind(v as ImportKind);
            reset();
          }}
        >
          <TabsList tabs={[{ value: "videos", label: "Videos" }, { value: "audience", label: "Audience demographics" }]} />
        </Tabs>
        <p className="text-small text-ink-2">
          {kind === "videos"
            ? "Use a YouTube Studio “Content” export (Analytics → Advanced mode → Export) or any CSV with a title column. Views, publish date, likes, comments and duration are read when present."
            : "Use a YouTube Studio Geography, Viewer age or Viewer gender export, or any CSV with a category column and a share-of-views column. Import one breakdown at a time."}
        </p>
        {mode === "demo" ? (
          <Notice tone="primary" icon={<FlaskConical />}>
            Imports go into this browser's demo workspace only and disappear when you close the tab.
          </Notice>
        ) : null}

        <div>
          <label
            htmlFor={fileId}
            className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-card border border-dashed border-line bg-sunken/50 px-4 py-6 text-center transition-colors has-[:focus-visible]:shadow-[var(--shadow-focus)] hover-fine:hover:border-primary/60"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onFile(e.dataTransfer.files[0]);
            }}
          >
            <FileUp className="size-5 text-primary" aria-hidden />
            <span className="text-small font-medium text-ink">{parsed ? parsed.filename : "Choose a CSV file or drop it here"}</span>
            <span className="text-micro text-ink-2">{parsed ? `${num(parsed.rows.length)} rows · ${parsed.headers.length} columns. Choose another file to replace it.` : "Up to 5 MB"}</span>
            <input ref={fileRef} id={fileId} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {parseError ? (
            <p className="mt-2 text-micro text-negative" role="alert">
              {parseError}
            </p>
          ) : null}
        </div>

        {parsed ? (
          <>
            <section>
              <h3 className="text-small font-semibold text-ink">Match columns</h3>
              <p className="mt-0.5 text-micro text-ink-2">We matched what we could. Check each field and pick the right column if needed.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {fields.map((f) => (
                  <Field key={f.key} label={`${f.label}${f.required ? "" : " (optional)"}`} htmlFor={`map-${f.key}`} error={f.required && !map[f.key] ? "Required" : undefined}>
                    <NativeSelect
                      id={`map-${f.key}`}
                      value={map[f.key] ?? ""}
                      onChange={(e) => {
                        const v = e.target.value || null;
                        setMap((m) => ({ ...m, [f.key]: v }));
                        if (kind === "audience" && f.key === "dimension") setTarget(detectTarget(v));
                      }}
                    >
                      <option value="">Not in this file</option>
                      {parsed.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                ))}
                {kind === "audience" ? (
                  <Field label="This file is a breakdown of" htmlFor="map-target" hint="Detected from the column name.">
                    <NativeSelect id="map-target" value={target} onChange={(e) => setTarget(e.target.value as Target)}>
                      {(Object.keys(TARGET_LABELS) as Target[]).map((t) => (
                        <option key={t} value={t}>
                          {TARGET_LABELS[t]}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                ) : null}
              </div>
              {kind === "videos" ? (
                <label className="mt-4 flex items-start gap-3">
                  <Switch checked={replace} onCheckedChange={setReplace} ariaLabel="Replace existing videos" />
                  <span className="text-small text-ink">
                    Replace my existing videos
                    <span className="block text-micro text-ink-2">Off: add these to your library. On: delete every stored video for this profile first, including manual entries and corrections.</span>
                  </span>
                </label>
              ) : null}
            </section>

            {!missingRequired.length && results ? (
              <section>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-small font-semibold text-ink">Preview</h3>
                  <Badge tone="positive">{num(valid.length)} ready</Badge>
                  {invalid.length ? <Badge tone="negative">{num(invalid.length)} with errors</Badge> : null}
                  {skipped ? <Badge>{skipped} total row skipped</Badge> : null}
                  {kind === "audience" && valid.length ? <span className="tnum text-micro text-ink-2">Shares add up to {pct(audienceSum, 1)}</span> : null}
                </div>
                {kind === "audience" && valid.length && Math.abs(audienceSum - 1) > 0.03 ? (
                  <Notice tone="caution" className="mt-2" icon={<CircleAlert />}>
                    The shares add up to {pct(audienceSum, 1)}, not 100%. That's fine if the file lists only the top categories; anything missing is treated as unknown.
                  </Notice>
                ) : null}
                {tooMany ? (
                  <Notice tone="caution" className="mt-2" icon={<CircleAlert />}>
                    Only the first {num(MAX_ROWS)} valid rows are imported at once. Split the file to import the rest.
                  </Notice>
                ) : null}
                <div className="mt-3 max-h-72 overflow-auto rounded-input border border-line">
                  <table className="w-full border-collapse text-small">
                    <thead className="sticky top-0 bg-[#fbfbfe] text-micro text-ink-2">
                      <tr className="border-b border-line">
                        <th scope="col" className="h-9 w-12 px-3 text-left font-medium">
                          Row
                        </th>
                        {(kind === "videos" ? ["Title", "Views", "Published"] : ["Category", "Share"]).map((h) => (
                          <th key={h} scope="col" className="h-9 px-3 text-left font-medium">
                            {h}
                          </th>
                        ))}
                        <th scope="col" className="h-9 px-3 text-left font-medium">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...invalid, ...results.filter((r) => !r.error)].slice(0, 60).map((r) => (
                        <tr key={r.n} className={cn("border-b border-line-soft last:border-0", r.error && "bg-negative-soft/40")}>
                          <td className="tnum px-3 py-2 text-ink-3">{r.n}</td>
                          {r.preview.map((c, i) => (
                            <td key={i} className={cn("max-w-[260px] truncate px-3 py-2 text-ink", i > 0 && "tnum")}>
                              {kind === "audience" && i === 0 && target === "geography" ? countryName(c) : c || <span className="text-ink-3">—</span>}
                            </td>
                          ))}
                          <td className="px-3 py-2">{r.error ? <span className="text-micro text-negative">{r.error}</span> : r.skipped ? <span className="text-micro text-ink-3">Skipped (total)</span> : <span className="text-micro text-positive">Ready</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {results.length > 60 ? <p className="mt-1.5 text-micro text-ink-3">Showing rows with errors first, then the first valid rows. All {num(results.length)} rows are checked.</p> : null}
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
