import { FUNNEL_LABELS, FUNNEL_TYPES, toMinor, type FunnelType } from "@kyn/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Search } from "lucide-react";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { FictionalBadge } from "@/components/kyn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog, Field, Input, NativeSelect, Notice, Skeleton, Tabs, TabsContent, TabsList } from "@/components/ui/primitives";
import { errorMessage, useInvalidate, useKey } from "@/hooks/queries";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { money } from "@/lib/format";
import type { SponsorSummary } from "@/lib/types";
import { useDebounced } from "../valuation/shared";
import { dateInputToIso } from "./lib";

interface Opportunity {
  id: string;
  sponsorId: string;
  brandName: string;
  stage: string;
  agreedTerms: string | null;
  agreedGuaranteedFeeMinor: number | null;
  agreedCommissionPct: number | null;
  agreedPayoutMinor: number | null;
  forecast: { currency: string } | null;
}

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY"];

function money2Minor(s: string, currency: string): number | null | undefined {
  const t = s.replace(/[$£€¥,\s]/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? toMinor(n, currency) : undefined;
}

export function NewCampaignDialog({ open, onOpenChange, creatorId }: { open: boolean; onOpenChange: (o: boolean) => void; creatorId: string }) {
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const id = useId();
  const [tab, setTab] = useState<"opportunity" | "manual">("opportunity");
  const [oppId, setOppId] = useState("");
  const [sponsor, setSponsor] = useState<{ id: string; name: string; isFictional: boolean } | null>(null);
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 250);
  const [name, setName] = useState("");
  const [funnel, setFunnel] = useState<FunnelType>("direct_sale");
  const [currency, setCurrency] = useState("USD");
  const [fee, setFee] = useState("");
  const [pctText, setPct] = useState("");
  const [payout, setPayout] = useState("");
  const [costs, setCosts] = useState("");
  const [windowDays, setWindowDays] = useState("30");
  const [url, setUrl] = useState("");
  const [published, setPublished] = useState("");
  const [tried, setTried] = useState(false);

  const oppKey = useKey("outreach", "opportunities", creatorId);
  const opps = useQuery({ queryKey: oppKey, queryFn: () => api.get<{ opportunities: Opportunity[] }>(`/outreach/opportunities${qs({ creatorId })}`), enabled: open });
  const secured = (opps.data?.opportunities ?? []).filter((o) => o.stage === "secured");
  const opp = secured.find((o) => o.id === oppId) ?? null;

  const searchKey = useKey("sponsors", "campaign-search", dq);
  const search = useQuery({ queryKey: searchKey, queryFn: () => api.get<{ sponsors: SponsorSummary[] }>(`/sponsors${qs({ q: dq, limit: 8 })}`), enabled: open && tab === "manual" && dq.length >= 2 });

  const feeMinor = money2Minor(fee, currency);
  const payoutMinor = money2Minor(payout, currency);
  const costsMinor = money2Minor(costs, currency);
  const pctNum = pctText.trim() === "" ? null : Number(pctText.replace(/[%\s]/g, ""));
  const win = Number(windowDays);
  let urlOk = true;
  if (url.trim()) {
    try {
      const u = new URL(url.trim());
      urlOk = u.protocol === "https:" || u.protocol === "http:";
    } catch {
      urlOk = false;
    }
  }
  const errors = {
    source: tab === "opportunity" ? (opp ? null : "Choose a secured opportunity.") : sponsor ? null : "Choose the sponsor.",
    fee: feeMinor === undefined ? "Enter an amount like 1500." : null,
    pct: pctNum === null || (Number.isFinite(pctNum) && pctNum >= 0 && pctNum <= 100) ? null : "Enter 0–100.",
    payout: payoutMinor === undefined ? "Enter an amount like 12.50." : null,
    costs: costsMinor === undefined ? "Enter an amount like 200." : null,
    window: Number.isInteger(win) && win >= 1 && win <= 365 ? null : "Enter 1–365 days.",
    url: urlOk ? null : "Enter a full link starting with https://",
  };
  const valid = Object.values(errors).every((e) => e == null);

  const create = useMutation({
    mutationFn: () => {
      const common = {
        creatorId,
        name: name.trim() || undefined,
        contentUrl: url.trim() || null,
        publishedAt: dateInputToIso(published),
        measurementWindowDays: win,
        campaignCostsMinor: costsMinor ?? 0,
        currency,
      };
      if (tab === "opportunity" && opp)
        return api.post<{ id: string }>("/campaigns", { ...common, opportunityId: opp.id, sponsorId: opp.sponsorId, guaranteedFeeMinor: feeMinor ?? 0 });
      return api.post<{ id: string }>("/campaigns", {
        ...common,
        sponsorId: sponsor!.id,
        funnelType: funnel,
        guaranteedFeeMinor: feeMinor ?? 0,
        commissionPct: pctNum,
        payoutPerConversionMinor: payoutMinor ?? null,
      });
    },
    onSuccess: (r) => {
      invalidate("campaigns");
      invalidate("outreach");
      toast.success("Campaign created", { description: "The forecast under these terms was saved as its original forecast." });
      onOpenChange(false);
      navigate(`/app/campaigns/${r.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = () => {
    setTried(true);
    if (valid) create.mutate();
  };
  const err = (k: keyof typeof errors) => (tried || k !== "source" ? errors[k] : null);
  const sym = currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency === "JPY" ? "¥" : "$";

  const terms = (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Campaign name (optional)" htmlFor={`${id}-name`} className="sm:col-span-2">
          <Input id={`${id}-name`} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder={opp ? `${opp.brandName} campaign` : sponsor ? `${sponsor.name} campaign` : ""} />
        </Field>
        <Field label="Currency" htmlFor={`${id}-cur`}>
          <NativeSelect id={`${id}-cur`} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Measurement window" htmlFor={`${id}-win`} error={err("window")} hint="Days after publishing.">
          <Input id={`${id}-win`} inputMode="numeric" className="tnum" value={windowDays} onChange={(e) => setWindowDays(e.target.value)} />
        </Field>
        {tab === "manual" || (opp && opp.agreedGuaranteedFeeMinor == null) ? (
          <Field label="Guaranteed fee" htmlFor={`${id}-fee`} error={err("fee")}>
            <Input id={`${id}-fee`} inputMode="decimal" className="tnum" placeholder={`${sym}0`} value={fee} onChange={(e) => setFee(e.target.value)} />
          </Field>
        ) : null}
        <Field label="Your campaign costs" htmlFor={`${id}-costs`} error={err("costs")} hint="Production, editing, travel.">
          <Input id={`${id}-costs`} inputMode="decimal" className="tnum" placeholder={`${sym}0`} value={costs} onChange={(e) => setCosts(e.target.value)} />
        </Field>
        <Field label="Content link" htmlFor={`${id}-url`} error={err("url")}>
          <Input id={`${id}-url`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/watch?v=…" />
        </Field>
        <Field label="Published on" htmlFor={`${id}-pub`} hint="Leave blank if not live yet.">
          <Input id={`${id}-pub`} type="date" value={published} onChange={(e) => setPublished(e.target.value)} />
        </Field>
      </div>
    </>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New campaign"
      description="Track a sponsorship you've secured. KYN saves the forecast under these terms so you can compare it with what actually happens."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending}>
            Create campaign
          </Button>
        </>
      }
    >
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList tabs={[{ value: "opportunity", label: "From outreach" }, { value: "manual", label: "Manual" }]} />
        <TabsContent value="opportunity" className="mt-4 flex flex-col gap-4">
          {opps.isLoading ? (
            <Skeleton className="h-9 w-full" />
          ) : secured.length === 0 ? (
            <Notice>
              No secured opportunities yet. Move an outreach opportunity to “Secured” once terms are agreed, or switch to Manual.{" "}
              <ButtonLink to="/app/outreach" variant="link" size="sm" className="h-auto">
                Open outreach
              </ButtonLink>
            </Notice>
          ) : (
            <>
              <Field label="Secured opportunity" htmlFor={`${id}-opp`} error={err("source")}>
                <NativeSelect id={`${id}-opp`} value={oppId} onChange={(e) => setOppId(e.target.value)}>
                  <option value="">Choose an opportunity</option>
                  {secured.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.brandName}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {opp ? (
                <div className="rounded-input border border-line-soft bg-sunken/60 px-3.5 py-3 text-small">
                  <div className="font-medium text-ink">Agreed terms</div>
                  <dl className="tnum mt-1 grid grid-cols-3 gap-2 text-micro">
                    <div>
                      <dt className="text-ink-2">Fee</dt>
                      <dd className="text-ink">{opp.agreedGuaranteedFeeMinor == null ? "Not recorded" : money(opp.agreedGuaranteedFeeMinor, currency)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-2">Commission</dt>
                      <dd className="text-ink">{opp.agreedCommissionPct == null ? "Not recorded" : `${opp.agreedCommissionPct}%`}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-2">Payout</dt>
                      <dd className="text-ink">{opp.agreedPayoutMinor == null ? "Not recorded" : money(opp.agreedPayoutMinor, currency, { cents: true })}</dd>
                    </div>
                  </dl>
                  {opp.agreedTerms ? <p className="mt-2 text-micro whitespace-pre-line text-ink-2">{opp.agreedTerms}</p> : null}
                  <p className="mt-2 text-micro text-ink-2">Recorded terms come from the opportunity. Update them there if they changed.</p>
                </div>
              ) : null}
              {terms}
            </>
          )}
        </TabsContent>
        <TabsContent value="manual" className="mt-4 flex flex-col gap-4">
          <Field label="Sponsor" htmlFor={`${id}-q`} error={err("source")}>
            {sponsor ? (
              <div className="flex h-9 items-center justify-between gap-2 rounded-input border border-line bg-sunken/60 px-3">
                <span className="inline-flex items-center gap-2 text-body text-ink">
                  {sponsor.name}
                  {sponsor.isFictional ? <FictionalBadge /> : null}
                </span>
                <Button variant="link" size="sm" onClick={() => setSponsor(null)}>
                  Change
                </Button>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                <Input id={`${id}-q`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the catalog" className="pl-9" />
              </div>
            )}
          </Field>
          {!sponsor && dq.length >= 2 ? (
            <ul className="-mt-2 max-h-48 overflow-y-auto rounded-input border border-line-soft" aria-label="Matching sponsors">
              {search.isLoading ? (
                <li className="p-3">
                  <Skeleton className="h-5 w-1/2" />
                </li>
              ) : (search.data?.sponsors ?? []).length === 0 ? (
                <li className="px-3 py-3 text-small text-ink-2">No match. Add the brand from Analyze → Evaluate an offer first.</li>
              ) : (
                search.data!.sponsors.map((s) => (
                  <li key={s.id} className="border-b border-line-soft last:border-b-0">
                    <button
                      type="button"
                      className={cn("flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-small hover-fine:hover:bg-sunken")}
                      onClick={() => {
                        setSponsor({ id: s.id, name: s.brandName, isFictional: s.isFictional });
                        if (s.program?.commissionRatePct != null && pctText === "") setPct(String(s.program.commissionRatePct));
                        if (s.program?.currency) setCurrency(s.program.currency);
                      }}
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-ink">
                        {s.brandName}
                        {s.isFictional ? <FictionalBadge /> : null}
                      </span>
                      <Check className="size-4 text-transparent" aria-hidden />
                    </button>
                  </li>
                ))
              )}
            </ul>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Funnel" htmlFor={`${id}-funnel`} className="sm:col-span-3">
              <NativeSelect id={`${id}-funnel`} value={funnel} onChange={(e) => setFunnel(e.target.value as FunnelType)}>
                {FUNNEL_TYPES.map((f) => (
                  <option key={f} value={f}>
                    {FUNNEL_LABELS[f]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Commission" htmlFor={`${id}-pct`} error={err("pct")} hint="% of order value.">
              <Input id={`${id}-pct`} inputMode="decimal" className="tnum" value={pctText} onChange={(e) => setPct(e.target.value)} placeholder="e.g. 15" />
            </Field>
            <Field label="Payout per conversion" htmlFor={`${id}-payout`} error={err("payout")} className="sm:col-span-2">
              <Input id={`${id}-payout`} inputMode="decimal" className="tnum" value={payout} onChange={(e) => setPayout(e.target.value)} placeholder={`${sym}0.00`} />
            </Field>
          </div>
          {terms}
        </TabsContent>
      </Tabs>
    </Dialog>
  );
}
