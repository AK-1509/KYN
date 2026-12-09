import { useMutation, useQuery } from "@tanstack/react-query";
import { PIPELINE_STAGE_LABELS, PLACEMENT_LABELS, verticalLabel } from "@kyn/shared";
import { ArrowLeft, ArrowRight, Calculator, Check, ExternalLink as ExternalIcon, FileText, Globe, Link2, Mail, Plus, Send, ShieldCheck, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { EvidenceBadge, ExpectedValue, FictionalBadge, ForecastStatusBadge, FunnelBars, ProgramStatusBadge, Term } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, CardHeader, Dialog, EmptyState, ErrorState, Notice, Skeleton } from "@/components/ui/primitives";
import { errorMessage, useActiveCreator, useAddToHitlist, useHitlist, useInvalidate, useKey } from "@/hooks/queries";
import { api, ApiError } from "@/lib/api";
import { dateShort, money, num } from "@/lib/format";
import type { Forecast } from "@/lib/types";
import { useSession } from "@/stores/session";
import { Disclosure, MissingAndLimitations, ScenarioTable, StageSources } from "./ForecastParts";
import {
  BrandAvatar,
  compensationLabel,
  contactTypeLabel,
  conversionEventLabel,
  ExternalLink,
  hostOf,
  industryLabel,
  programTypeLabel,
  useStartOutreach,
  VERIFICATION_METHOD_LABELS,
  type ContactsPayload,
  type ProgramRecord,
  type SponsorDetailPayload,
} from "./shared";

function payoutText(p: Pick<ProgramRecord, "commissionRatePct" | "commissionRateMaxPct" | "payoutPerConversionMinor" | "currency">) {
  const parts: string[] = [];
  if (p.commissionRatePct != null)
    parts.push(p.commissionRateMaxPct != null && p.commissionRateMaxPct !== p.commissionRatePct ? `${num(p.commissionRatePct, 1)}–${num(p.commissionRateMaxPct, 1)}% commission` : `${num(p.commissionRatePct, 1)}% commission`);
  if (p.payoutPerConversionMinor != null) parts.push(`${money(p.payoutPerConversionMinor, p.currency ?? "USD")} per conversion`);
  return parts.length ? parts.join(" + ") : null;
}

function DL({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-micro text-ink-2">{k}</dt>
          <dd className="mt-0.5 text-small text-ink">{v ?? <span className="text-ink-3">Not published</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function ContactValue({ value }: { value: string }) {
  if (value.includes("@") && !value.startsWith("http"))
    return (
      <a href={`mailto:${value}`} className="inline-flex min-w-0 items-center gap-1.5 text-primary hover:underline">
        <Mail className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{value}</span>
      </a>
    );
  return (
    <ExternalLink href={value} className="inline-flex min-w-0 items-center gap-1.5">
      <Link2 className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate">{hostOf(value)}</span>
    </ExternalLink>
  );
}

export default function SponsorDetailPage() {
  const { brandId = "" } = useParams();
  const { creator } = useActiveCreator();
  const demo = useSession((s) => s.mode) === "demo";
  const navigate = useNavigate();
  const invalidate = useInvalidate();

  const detailKey = useKey("sponsors", "detail", brandId);
  const q = useQuery({ queryKey: detailKey, queryFn: () => api.get<SponsorDetailPayload>(`/sponsors/${encodeURIComponent(brandId)}`), enabled: !!brandId });
  const contactsKey = useKey("sponsors", "contacts", brandId);
  const contactsQ = useQuery({ queryKey: contactsKey, queryFn: () => api.get<ContactsPayload>(`/sponsors/${encodeURIComponent(brandId)}/contacts`), enabled: !!q.data });
  const forecastKey = useKey("forecasts", "estimate", creator?.id, brandId);
  const fq = useQuery({
    queryKey: forecastKey,
    queryFn: () => api.post<{ forecast: Forecast }>("/forecasts/estimate", { creatorId: creator!.id, sponsorId: brandId }),
    enabled: !!creator && !!q.data,
  });
  const hitlist = useHitlist(creator?.id);
  const onHitlist = useMemo(() => {
    const d = hitlist.data;
    if (!d) return null;
    return [...Object.values(d.groups).flat(), ...d.needsMoreData].find((i) => i.sponsorId === brandId) ?? null;
  }, [hitlist.data, brandId]);

  const add = useAddToHitlist(creator?.id);
  const outreach = useStartOutreach(creator?.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const del = useMutation({
    mutationFn: () => api.del<{ ok: true }>(`/sponsors/${encodeURIComponent(brandId)}`),
    onSuccess: () => {
      toast.success(`Deleted ${q.data?.sponsor.brandName ?? "sponsor"}`);
      invalidate("sponsors");
      invalidate("hitlist");
      invalidate("overview");
      navigate("/app/discover", { replace: true });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (q.error) {
    if (q.error instanceof ApiError && q.error.status === 404)
      return (
        <EmptyState
          className="py-24"
          icon={<FileText />}
          title="We couldn't find this sponsor"
          description="It may have been deleted, or the link may be wrong. Sponsors other people add are private to them, so their links won't open for you."
          action={<ButtonLink to="/app/discover">Back to Discover</ButtonLink>}
        />
      );
    return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  }
  if (!q.data) return <DetailSkeleton />;

  const { sponsor: s, programs, products, sources } = q.data;
  const f = fq.data?.forecast;
  const saved = !!onHitlist;
  const program = programs.find((p) => p.id === s.program?.id) ?? programs[0];
  const startOutreach = () => outreach.mutate({ sponsorId: s.id, programId: program?.id ?? null, brandName: s.brandName });
  const addToHitlist = () => add.mutate({ sponsorId: s.id, programId: program?.id ?? null, brandName: s.brandName });

  const hitlistButton = saved ? (
    <ButtonLink to="/app/hitlist" variant="secondary">
      <Check className="text-positive" /> On your hitlist
    </ButtonLink>
  ) : (
    <Button variant="secondary" onClick={addToHitlist} loading={add.isPending}>
      {add.isPending ? null : <Plus />} Add to hitlist
    </Button>
  );
  const outreachButton = onHitlist?.outreach ? (
    <ButtonLink to={`/app/outreach/${onHitlist.outreach.id}`} variant="secondary">
      <Send /> Outreach: {PIPELINE_STAGE_LABELS[onHitlist.outreach.stage]}
    </ButtonLink>
  ) : (
    <Button variant="secondary" onClick={startOutreach} loading={outreach.isPending}>
      {outreach.isPending ? null : <Send />} Start outreach
    </Button>
  );

  return (
    <div>
      <Link to="/app/discover" className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-small text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Discover
      </Link>

      {/* Header */}
      <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 gap-4">
          <BrandAvatar name={s.brandName} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-display font-semibold text-ink">{s.brandName}</h1>
              <ProgramStatusBadge status={s.programStatus} />
              {demo && s.isFictional ? <FictionalBadge /> : null}
              {s.isUserSubmitted ? <Badge tone="neutral">Added by you · private</Badge> : null}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-2">
              {s.website ? (
                <ExternalLink href={s.website} className="inline-flex items-center gap-1">
                  <Globe className="size-3.5" aria-hidden /> {hostOf(s.website)}
                </ExternalLink>
              ) : null}
              {industryLabel(s.industry) ? <span>{industryLabel(s.industry)}</span> : null}
              {s.productVerticals.length ? <span>{s.productVerticals.map(verticalLabel).join(", ")}</span> : null}
            </div>
            <p className="mt-1.5 flex items-start gap-1.5 text-micro text-ink-2">
              <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden />
              <span>
                {s.verifiedAt ? `Verified ${dateShort(s.verifiedAt)}` : "Not verified yet"}
                {s.verificationMethod ? ` · ${VERIFICATION_METHOD_LABELS[s.verificationMethod] ?? s.verificationMethod}` : ""}
              </span>
            </p>
            {s.description ? <p className="mt-3 max-w-[72ch] text-body text-ink-2">{s.description}</p> : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {s.isUserSubmitted ? (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)} className="text-negative hover-fine:hover:bg-negative-soft hover-fine:hover:text-negative">
              <Trash2 /> Delete
            </Button>
          ) : null}
          {hitlistButton}
        </div>
      </header>

      {/* Forecast */}
      <Card className="mb-5">
        <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-10">
          <div className="flex min-w-0 flex-col">
            <h2 className="text-lead font-semibold text-ink">Forecast for {creator?.channelName ?? "your channel"}</h2>
            <p className="mt-0.5 text-small text-ink-2">
              {f ? `One hypothetical ${PLACEMENT_LABELS[f.assumptions.placement].toLowerCase()}, measured over ${f.inputs.windowDays} days.` : "One hypothetical campaign with this sponsor's default program."}
            </p>
            {fq.error ? (
              <div className="mt-4">
                <ErrorState error={fq.error} onRetry={() => fq.refetch()} />
              </div>
            ) : !f ? (
              <div className="mt-4 flex flex-col gap-3">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-16" />
                <Skeleton className="h-9 w-56" />
              </div>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <ForecastStatusBadge status={f.status} />
                  <EvidenceBadge evidence={f.weakestEvidence} />
                </div>
                <dl className="mt-5 grid grid-cols-2 gap-4">
                  <div className="min-w-0">
                    <dt className="text-small text-ink-2">
                      <Term help="Conversions the sponsor is expected to approve and pay for, after refunds and rejections.">Expected {f.payableEventLabel}</Term>
                    </dt>
                    <dd className="tnum mt-1 text-kpi font-semibold text-ink">
                      <ExpectedValue forecast={f} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-small text-ink-2">
                      <Term help="Commission and any guaranteed fee, minus campaign costs you entered.">Expected net earnings</Term>
                    </dt>
                    <dd className="tnum mt-1 text-kpi font-semibold text-ink">
                      <ExpectedValue forecast={f} field="earnings" />
                    </dd>
                  </div>
                </dl>
                {f.earningsStatus === "conditional" ? <p className="mt-2 text-micro text-ink-2">Earnings depend on terms that aren't fully published. Confirm them with the sponsor.</p> : null}
                <div className="mt-5 flex flex-wrap gap-2">
                  <ButtonLink to={`/app/analyze/${s.id}`}>
                    <Calculator /> Open in Sponsor Valuation
                  </ButtonLink>
                  {outreachButton}
                </div>
              </>
            )}
          </div>
          <div className="min-w-0">
            {f ? (
              <>
                <h3 className="mb-3 text-micro font-medium text-ink-2">Funnel for one campaign</h3>
                <FunnelBars forecast={f} />
              </>
            ) : fq.error ? null : (
              <div className="flex flex-col gap-3">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-7" />
                ))}
              </div>
            )}
          </div>
        </div>
        {f ? (
          <div className="flex flex-col gap-3 border-t border-line-soft p-5">
            <MissingAndLimitations forecast={f} />
            <Disclosure title="Where each number comes from">
              <StageSources forecast={f} />
            </Disclosure>
            <Disclosure title="Scenarios">
              <ScenarioTable forecast={f} />
            </Disclosure>
            <p className="text-micro text-ink-2">
              Forecasts are estimates for a hypothetical campaign, not guarantees. <Link to="/methodology" className="text-primary hover:underline">How forecasts work</Link>
            </p>
          </div>
        ) : null}
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* Programs */}
          <Card>
            <CardHeader title="Programs" description={programs.length ? "Published terms, with the page each one came from." : undefined} />
            {programs.length ? (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {programs.map((p) => (
                  <li key={p.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-body font-semibold text-ink">{p.name}</h3>
                      <ProgramStatusBadge status={p.status} />
                      <Badge>{programTypeLabel(p.programType)}</Badge>
                      {demo && p.isFictional ? <FictionalBadge /> : null}
                    </div>
                    <div className="mt-3">
                      <DL
                        items={[
                          ["Commission or payout", payoutText(p)],
                          ["Cookie window", p.cookieDays != null ? `${num(p.cookieDays)} days` : null],
                          ["Pays for", p.conversionEvent ? conversionEventLabel(p.conversionEvent) : null],
                          ["Network", p.network ?? (p.programUrl ? "Direct (in-house)" : null)],
                          ["Compensation", p.compensationModels.length ? p.compensationModels.map(compensationLabel).join(", ") : null],
                          ["Terms last checked", p.verifiedAt ? dateShort(p.verifiedAt) : null],
                        ]}
                      />
                    </div>
                    {p.termsExcerpt ? (
                      <figure className="mt-4">
                        <blockquote className="border-l-2 border-lavender pl-3 text-small text-ink-2">{p.termsExcerpt}</blockquote>
                        {p.termsSourceUrl ? (
                          <figcaption className="mt-1.5 pl-3 text-micro text-ink-3">
                            Source: <ExternalLink href={p.termsSourceUrl}>{hostOf(p.termsSourceUrl)}</ExternalLink>
                          </figcaption>
                        ) : null}
                      </figure>
                    ) : null}
                    {p.applicationUrl || p.programUrl ? (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {p.applicationUrl ? (
                          <a href={p.applicationUrl} target="_blank" rel="noreferrer noopener" className="press inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-primary-soft px-3 text-small font-medium text-primary hover-fine:hover:bg-[#e4e1f8]">
                            Apply to the program <ExternalIcon className="size-3.5" aria-hidden />
                          </a>
                        ) : null}
                        {p.programUrl && p.programUrl !== p.applicationUrl ? (
                          <a href={p.programUrl} target="_blank" rel="noreferrer noopener" className="press inline-flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-small font-medium text-ink-2 hover-fine:hover:bg-sunken hover-fine:hover:text-ink">
                            Program page <ExternalIcon className="size-3.5" aria-hidden />
                          </a>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-small text-ink-2">No program has been found for this brand yet. It's listed as a prospective sponsor you could pitch directly.</p>
            )}
          </Card>

          {/* Products */}
          <Card>
            <CardHeader title="Products and prices" description="Used to estimate order value. Prices change; check the source before quoting them." />
            {products.length ? (
              <div className="overflow-x-auto border-t border-line-soft">
                <table className="w-full min-w-[480px] text-small">
                  <thead>
                    <tr className="bg-[#fafbfd] text-left text-micro text-ink-2">
                      <th scope="col" className="py-2 pl-5 font-medium">
                        Product
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        Category
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right font-medium">
                        Price range
                      </th>
                      <th scope="col" className="py-2 pr-5 font-medium">
                        Source
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id} className="h-12 border-t border-line-soft">
                        <td className="pl-5 font-medium text-ink">{p.name}</td>
                        <td className="text-ink-2">{verticalLabel(p.vertical)}</td>
                        <td className="tnum pr-4 text-right text-ink">
                          {p.priceMinMinor == null ? "—" : p.priceMaxMinor != null && p.priceMaxMinor !== p.priceMinMinor ? `${money(p.priceMinMinor, p.currency ?? "USD")}–${money(p.priceMaxMinor, p.currency ?? "USD")}` : money(p.priceMinMinor, p.currency ?? "USD")}
                        </td>
                        <td className="pr-5">{p.sourceUrl ? <ExternalLink href={p.sourceUrl}>{hostOf(p.sourceUrl)}</ExternalLink> : <span className="text-ink-3">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 pb-5 text-small text-ink-2">No product prices recorded yet. You can enter an average order value on the Sponsor Valuation page.</p>
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {/* Contacts */}
          <Card>
            <CardHeader title="Contact pathways" description="How to reach the partnerships team, in order of preference." />
            <div className="border-t border-line-soft px-5 py-4">
              {contactsQ.error ? (
                <ErrorState error={contactsQ.error} onRetry={() => contactsQ.refetch()} />
              ) : !contactsQ.data ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-10" />
                  <Skeleton className="h-10" />
                </div>
              ) : (
                <>
                  {contactsQ.data.applicationLinks.length || contactsQ.data.contacts.length ? (
                    <ul className="flex flex-col gap-3">
                      {contactsQ.data.applicationLinks.map((a) => (
                        <li key={`app-${a.value}`} className="min-w-0">
                          <div className="text-micro text-ink-2">
                            {contactTypeLabel(a.type)} · {a.program}
                          </div>
                          <div className="mt-0.5 text-small">
                            <ContactValue value={a.value} />
                          </div>
                        </li>
                      ))}
                      {contactsQ.data.contacts.map((c) => (
                        <li key={c.id} className="min-w-0">
                          <div className="text-micro text-ink-2">
                            {contactTypeLabel(c.type)}
                            {c.verifiedAt ? ` · checked ${dateShort(c.verifiedAt)}` : ""}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-small">
                            <ContactValue value={c.value} />
                            {c.sourceUrl ? (
                              <ExternalLink href={c.sourceUrl} className="text-micro">
                                Source
                              </ExternalLink>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-small text-ink-2">No published contact pathway yet. Check the brand's website footer or press page for a partnerships contact.</p>
                  )}
                  <p className="mt-4 text-micro text-ink-2">{contactsQ.data.policy}</p>
                </>
              )}
            </div>
          </Card>

          {/* Sources */}
          <Card>
            <CardHeader title="Sources" description="Pages these details were taken from." />
            {sources.length ? (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {sources.map((src) => (
                  <li key={src.id} className="flex items-start justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <ExternalLink href={src.url} className="block truncate text-small font-medium">
                        {src.title || hostOf(src.url)}
                      </ExternalLink>
                      <div className="truncate text-micro text-ink-2">
                        {hostOf(src.url)}
                        {src.kind ? ` · ${src.kind.replace(/_/g, " ")}` : ""}
                      </div>
                    </div>
                    <span className="tnum shrink-0 text-micro text-ink-3">{src.accessedAt ? `Accessed ${dateShort(src.accessedAt)}` : "Access date unknown"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-small text-ink-2">No sources recorded.</p>
            )}
          </Card>

          {s.notes ? (
            <Card>
              <CardHeader title={s.isUserSubmitted ? "Your notes" : "Catalog notes"} />
              <p className="px-5 pb-5 text-small whitespace-pre-line text-ink-2">{s.notes}</p>
            </Card>
          ) : null}

          {demo && s.isFictional ? (
            <Notice tone="neutral">This sponsor's terms and statistics are fictional demo data and don't describe the real company.</Notice>
          ) : null}

          <Link to={`/app/analyze/${s.id}`} className="group flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-5 py-4 transition-colors hover-fine:hover:border-[#c9cfdc]">
            <span>
              <span className="block text-small font-semibold text-ink">Adjust the assumptions</span>
              <span className="block text-micro text-ink-2">Change placement, click-through, order value or payout and see the forecast update.</span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>
      </div>

      <Dialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${s.brandName}?`}
        description="This removes the sponsor you added, with its program terms, contacts and any hitlist entry for it. This can't be undone."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={del.isPending} onClick={() => del.mutate()}>
              Delete sponsor
            </Button>
          </>
        }
      />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy aria-label="Loading sponsor">
      <Skeleton className="mb-5 h-4 w-20" />
      <div className="mb-6 flex gap-4">
        <Skeleton className="size-12 rounded-[10px]" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
          <Skeleton className="h-3 w-56" />
        </div>
      </div>
      <Skeleton className="mb-5 h-72 rounded-card" />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Skeleton className="h-64 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    </div>
  );
}
