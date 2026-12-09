import type { Forecast } from "@kyn/intelligence";
import { FUNNEL_LABELS, type FunnelType } from "@kyn/shared";
import { useMutation } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, CheckCircle2, ClipboardPlus, ExternalLink, FileUp, Pencil } from "lucide-react";
import { useId, useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { EvidenceBadge, FictionalBadge, ForecastStatusBadge, Term } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, Dialog, EmptyState, ErrorState, Field, Input, NativeSelect, Notice, PageHeader, Skeleton } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateShort, money, num, pct } from "@/lib/format";
import { ImportCsvDialog } from "./ImportCsvDialog";
import { ATTRIBUTION_LABELS, dateInputToIso, delta, isoToDateInput, signedPct, SOURCE_LABELS, useCampaign, type Campaign, type CampaignDetail, type ComparisonRow } from "./lib";
import { RecordResultsDialog } from "./RecordResultsDialog";

export default function CampaignDetailPage() {
  const { id } = useParams();
  const q = useCampaign(id);
  const [recordKey, setRecordKey] = useState(0);
  const [recordOpen, setRecordOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editKey, setEditKey] = useState(0);
  const [importOpen, setImportOpen] = useState(false);

  if (q.isLoading)
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-72 w-full rounded-card" />
      </div>
    );
  if (q.error || !q.data)
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState error={q.error ?? new Error("Campaign not found")} onRetry={() => q.refetch()} />
      </div>
    );

  const { campaign: c, sponsor, observations, metrics: m, originalForecast, comparison } = q.data;
  const latest = observations[observations.length - 1];
  const openRecord = () => {
    setRecordKey((k) => k + 1);
    setRecordOpen(true);
  };

  return (
    <>
      <BackLink />
      <PageHeader
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {c.name}
            {c.status === "active" ? <Badge tone="sky">Active</Badge> : <Badge tone="positive">Completed</Badge>}
            {sponsor?.isFictional ? <FictionalBadge /> : null}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link to={`/app/discover/${c.sponsorId}`} className="font-medium text-ink hover-fine:hover:underline">
              {sponsor?.brandName ?? "Sponsor"}
            </Link>
            <span>{FUNNEL_LABELS[c.funnelType as FunnelType] ?? c.funnelType}</span>
            <span className="tnum">{c.publishedAt ? `Published ${dateShort(c.publishedAt)}` : "Not published yet"}</span>
            <span className="tnum">{c.measurementWindowDays}-day window</span>
            {c.contentUrl ? (
              <a href={c.contentUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-primary hover-fine:hover:underline">
                Content <ExternalLink className="size-3.5" aria-hidden />
              </a>
            ) : null}
          </span>
        }
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setEditKey((k) => k + 1);
                setEditOpen(true);
              }}
            >
              <Pencil aria-hidden />
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <FileUp aria-hidden />
              Import CSV
            </Button>
            <Button onClick={openRecord}>
              <ClipboardPlus aria-hidden />
              Record results
            </Button>
          </>
        }
      />

      <TermsStrip c={c} />

      {!m ? (
        <Card className="mb-6">
          <EmptyState
            icon={<ClipboardPlus />}
            title="No results recorded yet"
            description="Record views, clicks and conversions from your affiliate dashboard. You can update them as they come in and mark them final when the window closes."
            action={<Button onClick={openRecord}>Record results</Button>}
          />
        </Card>
      ) : (
        <>
          <MetricsGrid d={q.data} />
          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <ComparisonCard rows={comparison} currency={c.currency} forecast={originalForecast} />
            <OriginalForecastCard snap={originalForecast} />
          </div>
        </>
      )}

      <ObservationsCard d={q.data} onRecord={openRecord} />

      <RecordResultsDialog key={recordKey} open={recordOpen} onOpenChange={setRecordOpen} campaign={c} latest={latest} />
      <EditCampaignDialog key={editKey} open={editOpen} onOpenChange={setEditOpen} campaign={c} />
      <ImportCsvDialog open={importOpen} onOpenChange={setImportOpen} campaigns={[{ id: c.id, name: c.name, brandName: sponsor?.brandName ?? "", currency: c.currency }]} defaultCampaignId={c.id} />
    </>
  );
}

function BackLink() {
  return (
    <Link to="/app/campaigns" className="mb-3 inline-flex items-center gap-1.5 text-small font-medium text-ink-2 hover-fine:hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden />
      All campaigns
    </Link>
  );
}

function TermsStrip({ c }: { c: Campaign }) {
  const items: Array<[string, string]> = [
    ["Guaranteed fee", money(c.guaranteedFeeMinor, c.currency)],
    ["Commission", c.commissionPct == null ? "None" : `${c.commissionPct}%`],
    ["Payout per conversion", c.payoutPerConversionMinor == null ? "None" : money(c.payoutPerConversionMinor, c.currency, { cents: true })],
    ["Your costs", money(c.campaignCostsMinor, c.currency)],
    ["Currency", c.currency],
  ];
  return (
    <dl className="mb-6 flex flex-wrap gap-x-8 gap-y-3 rounded-card border border-line bg-surface px-5 py-3.5 shadow-card">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-micro text-ink-2">{k}</dt>
          <dd className="tnum text-small font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function MetricsGrid({ d }: { d: CampaignDetail }) {
  const m = d.metrics!;
  const cur = m.currency;
  const cells: Array<{ label: string; help: string; value: string; negative?: boolean }> = [
    { label: "Net earnings", help: "Commission plus guaranteed fee, minus your costs.", value: m.netMinor == null ? "Unknown" : money(m.netMinor, cur), negative: (m.netMinor ?? 0) < 0 },
    { label: "Commission earnings", help: "Performance pay for approved conversions: reported commission, or approved conversions × the agreed terms.", value: m.performanceEarningsMinor == null ? "Unknown" : money(m.performanceEarningsMinor, cur) },
    { label: "Guaranteed fee", help: "Flat fee received or agreed.", value: money(m.guaranteedMinor, cur) },
    { label: "Costs", help: "Your recorded campaign costs.", value: money(m.costsMinor, cur) },
    { label: "CTR", help: "Outbound clicks per view.", value: pct(m.ctr, 2) },
    { label: "Conversion rate", help: "Sales (or approved conversions) per outbound click.", value: pct(m.cvr, 2) },
    { label: "EPC", help: "Net earnings per outbound click.", value: m.epcMinor == null ? "—" : money(m.epcMinor, cur, { cents: true }) },
    { label: "EPM", help: "Net earnings per 1,000 views.", value: m.epmMinor == null ? "—" : money(m.epmMinor, cur, { cents: true }) },
  ];
  return (
    <section aria-label="Actual results">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-small text-ink-2">
        <span>Actual results as of {dateShort(m.observedAt)}</span>
        {m.maturity === "mature" ? <Badge tone="positive">Final</Badge> : <Badge tone="caution">Still coming in</Badge>}
      </div>
      <Card className="grid grid-cols-2 gap-px overflow-hidden bg-line-soft md:grid-cols-4">
        {cells.map((x) => (
          <div key={x.label} className="bg-surface px-5 py-4">
            <div className="text-small text-ink-2">
              <Term help={x.help}>{x.label}</Term>
            </div>
            <div className={cn("tnum mt-1 text-[22px] leading-[28px] font-semibold tracking-[-0.02em]", x.negative ? "text-negative" : "text-ink")}>{x.value}</div>
          </div>
        ))}
      </Card>
    </section>
  );
}

function fmtVal(r: ComparisonRow, v: number | null, currency: string) {
  if (v == null) return "—";
  return r.money ? money(v, currency) : num(v, v < 10 && r.key === "approved" ? 1 : 0);
}

/** Small multiples: each metric on its own scale (they're in different units), actual bar vs forecast tick. */
function ComparisonCard({ rows, currency, forecast }: { rows: ComparisonRow[]; currency: string; forecast: CampaignDetail["originalForecast"] }) {
  const reduce = useReducedMotion();
  if (!forecast)
    return (
      <Card>
        <CardHeader title="Forecast vs actual" />
        <p className="px-5 pb-5 text-small text-ink-2">This campaign has no original forecast to compare with.</p>
      </Card>
    );
  return (
    <Card>
      <CardHeader title="Forecast vs actual" description="Each row uses its own scale. The bar is what happened; the line marks the original forecast." />
      <div className="px-5 pb-4">
        <ul className="flex flex-col gap-4" aria-hidden>
          {rows.map((r, i) => {
            const max = Math.max(Math.abs(r.forecast ?? 0), Math.abs(r.actual ?? 0), 1e-9) * 1.1;
            const a = r.actual == null ? 0 : Math.max(0, r.actual) / max;
            const f = r.forecast == null ? null : Math.max(0, r.forecast) / max;
            return (
              <li key={r.key}>
                <div className="flex items-baseline justify-between gap-2 text-small">
                  <span className="font-medium text-ink">{r.label}</span>
                  <span className="tnum text-micro text-ink-2">
                    {fmtVal(r, r.actual, currency)} actual · {fmtVal(r, r.forecast, currency)} forecast
                  </span>
                </div>
                <div className="relative mt-1.5 h-5 rounded-[4px] bg-sunken">
                  <motion.div className="absolute inset-y-0 left-0 rounded-r-[4px] bg-[#9e98e6]" style={{ width: `${a * 100}%`, transformOrigin: "left" }} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.25, delay: reduce ? 0 : i * 0.04, ease: [0.23, 1, 0.32, 1] }} />
                  {f != null ? <span className="absolute -inset-y-1 w-[2px] rounded-full bg-ink" style={{ left: `calc(${f * 100}% - 1px)` }} /> : null}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex gap-4 text-micro text-ink-2" aria-hidden>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-[2px] bg-[#9e98e6]" /> Actual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-[2px] rounded-full bg-ink" /> Original forecast
          </span>
        </div>
      </div>
      <div className="overflow-x-auto border-t border-line-soft">
        <table className="tnum w-full min-w-[440px] text-small">
          <caption className="sr-only">Original forecast compared with actual results</caption>
          <thead>
            <tr className="text-micro text-ink-2">
              <th scope="col" className="px-5 py-2 text-left font-medium">Metric</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Forecast</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Actual</th>
              <th scope="col" className="px-5 py-2 text-right font-medium">Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const d = delta(r.forecast, r.actual);
              return (
                <tr key={r.key} className="border-t border-line-soft">
                  <th scope="row" className="px-5 py-2.5 text-left font-normal text-ink">
                    {r.label}
                  </th>
                  <td className="px-3 py-2.5 text-right text-ink-2">{r.key === "net" && r.forecast == null ? "Unavailable" : fmtVal(r, r.forecast, currency)}</td>
                  <td className="px-3 py-2.5 text-right text-ink">{fmtVal(r, r.actual, currency)}</td>
                  <td className={cn("px-5 py-2.5 text-right font-medium", d == null ? "text-ink-3" : d >= 0 ? "text-positive" : "text-negative")}>{signedPct(d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line-soft px-5 py-3 text-micro text-ink-2">One campaign doesn't say how accurate forecasts are in general. Differences also reflect attribution, timing and results that are still coming in.</p>
    </Card>
  );
}

function OriginalForecastCard({ snap }: { snap: CampaignDetail["originalForecast"] }) {
  if (!snap) return null;
  const f = snap.result as Forecast;
  return (
    <Card className="self-start">
      <CardHeader title="Original forecast" description={`Saved ${dateShort(snap.createdAt)} under the agreed terms. It never changes, so the comparison stays honest.`} />
      <dl className="space-y-2.5 px-5 pb-5 text-small">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-ink-2">Status</dt>
          <dd>
            <ForecastStatusBadge status={f.status} />
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-ink-2">Weakest evidence</dt>
          <dd>
            <EvidenceBadge evidence={f.weakestEvidence} short />
          </dd>
        </div>
        {f.stages
          .filter((s) => s.key !== "hits")
          .map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-3">
              <dt className="min-w-0 truncate text-ink-2">
                {s.label} <span className="tnum text-ink">{pct(s.rate, 2)}</span>
              </dt>
              <dd className="shrink-0">
                <EvidenceBadge evidence={s.evidence} short />
              </dd>
            </div>
          ))}
        <div className="flex items-center justify-between gap-3 border-t border-line-soft pt-2.5">
          <dt className="text-ink-2">Model</dt>
          <dd className="truncate text-micro text-ink-2">{snap.modelVersion}</dd>
        </div>
      </dl>
    </Card>
  );
}

function ObservationsCard({ d, onRecord }: { d: CampaignDetail; onRecord: () => void }) {
  const obs = [...d.observations].reverse();
  const cur = d.campaign.currency;
  if (!obs.length) return null;
  return (
    <Card className="mt-6">
      <CardHeader
        title="Results history"
        description="Each entry is a cumulative snapshot. The newest one counts as the actual result."
        actions={
          <Button variant="secondary" size="sm" onClick={onRecord}>
            Update results
          </Button>
        }
      />
      <ol className="border-t border-line-soft">
        {obs.map((o, i) => (
          <li key={o.id} className={cn("relative grid gap-2 border-b border-line-soft px-5 py-3.5 last:border-b-0 md:grid-cols-[180px_1fr]", i === 0 && "bg-primary-soft/30")}>
            <div>
              <div className="tnum text-small font-medium text-ink">{dateShort(o.observedAt)}</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {i === 0 ? (
                  <Badge tone="primary">
                    <CheckCircle2 aria-hidden />
                    Counts as actual
                  </Badge>
                ) : null}
                {o.maturity === "mature" ? <Badge tone="positive">Final</Badge> : <Badge tone="caution">In progress</Badge>}
              </div>
            </div>
            <div className="min-w-0">
              <dl className="tnum grid grid-cols-3 gap-x-4 gap-y-1 text-micro sm:grid-cols-6">
                {(
                  [
                    ["Views", num(o.hits)],
                    ["Clicks", num(o.outboundClicks)],
                    ["Sales", num(o.sales)],
                    ["Approved", num(o.approvedConversions)],
                    ["Refunds", num(o.refunds)],
                    ["Commission", o.commissionsMinor == null ? "—" : money(o.commissionsMinor, cur)],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-ink-2">{k}</dt>
                    <dd className="text-small text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-1.5 text-micro text-ink-2">
                {SOURCE_LABELS[o.dataSource] ?? o.dataSource} · {ATTRIBUTION_LABELS[o.attributionMethod] ?? o.attributionMethod}
                {o.notes ? ` · ${o.notes}` : ""}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {d.campaign.appliedToForecastsAt ? <p className="border-t border-line-soft px-5 py-3 text-micro text-ink-2">Final results were applied to your forecasts on {dateShort(d.campaign.appliedToForecastsAt)}.</p> : null}
    </Card>
  );
}

function EditCampaignDialog({ open, onOpenChange, campaign: c }: { open: boolean; onOpenChange: (o: boolean) => void; campaign: Campaign }) {
  const id = useId();
  const invalidate = useInvalidate();
  const [name, setName] = useState(c.name);
  const [status, setStatus] = useState(c.status);
  const [url, setUrl] = useState(c.contentUrl ?? "");
  const [published, setPublished] = useState(isoToDateInput(c.publishedAt));
  let urlOk = true;
  if (url.trim())
    try {
      const u = new URL(url.trim());
      urlOk = u.protocol === "https:" || u.protocol === "http:";
    } catch {
      urlOk = false;
    }
  const save = useMutation({
    mutationFn: () => api.patch<{ ok: true }>(`/campaigns/${c.id}`, { name: name.trim() || c.name, status, contentUrl: url.trim() || null, publishedAt: dateInputToIso(published) }),
    onSuccess: () => {
      invalidate("campaigns");
      if (status !== c.status) invalidate("outreach");
      toast.success("Campaign updated");
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit campaign"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={!urlOk} loading={save.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" htmlFor={`${id}-name`}>
          <Input id={`${id}-name`} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Status" htmlFor={`${id}-status`} hint={status === "completed" && c.opportunityId ? "The linked outreach opportunity will also be marked completed." : undefined}>
          <NativeSelect id={`${id}-status`} value={status} onChange={(e) => setStatus(e.target.value as Campaign["status"])}>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
          </NativeSelect>
        </Field>
        <Field label="Content link" htmlFor={`${id}-url`} error={urlOk ? null : "Enter a full link starting with https://"}>
          <Input id={`${id}-url`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        <Field label="Published on" htmlFor={`${id}-pub`}>
          <Input id={`${id}-pub`} type="date" value={published} onChange={(e) => setPublished(e.target.value)} />
        </Field>
        <Notice>Agreed terms can't be changed after a campaign is created, because the original forecast was made under them.</Notice>
      </div>
    </Dialog>
  );
}

