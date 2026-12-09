import { CONVERSION_EVENTS, VERTICAL_LABELS, toMinor, type CompensationModel, type ConversionEvent } from "@kyn/shared";
import { useMutation } from "@tanstack/react-query";
import { FileSignature } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, Field, Input, NativeSelect, Notice } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api, qs } from "@/lib/api";

const EVENT_LABELS: Record<ConversionEvent, string> = {
  purchase: "Purchase (pays per sale)",
  lead: "Lead (pays per sign-up form)",
  trial: "Free trial or sign-up",
  paid_subscription: "Paid subscription",
  install: "App install",
  registration: "Game or app registration",
};
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY"];

/** Money text in major units → minor units; "" is null, invalid is undefined. */
function moneyMinor(s: string, currency: string): number | null | undefined {
  const t = s.replace(/[$£€¥,\s]/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? toMinor(n, currency) : undefined;
}

function modelsFor(event: ConversionEvent, hasPct: boolean, hasPayout: boolean, hasFee: boolean): CompensationModel[] {
  const m: CompensationModel[] = [];
  if (hasPct) m.push(event === "paid_subscription" ? "recurring_percent" : "cps_percent");
  if (hasPayout) m.push(event === "lead" ? "cpl" : event === "trial" ? "cpa_trial" : event === "install" || event === "registration" ? "cpi" : "cps_flat");
  if (hasFee) m.push("flat_fee");
  if (m.length > 1 && hasFee) m.push("hybrid");
  return m.length ? m : ["unknown"];
}

/**
 * Evaluate any offer a brand sends, even one not in the catalog: creates a private sponsor with
 * the offer's terms and opens it in the valuation workspace.
 */
export function OfferPanel() {
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const id = useId();
  const [brand, setBrand] = useState("");
  const [vertical, setVertical] = useState("");
  const [event, setEvent] = useState<ConversionEvent>("purchase");
  const [currency, setCurrency] = useState("USD");
  const [fee, setFee] = useState("");
  const [pctText, setPct] = useState("");
  const [payout, setPayout] = useState("");
  const [price, setPrice] = useState("");
  const [markets, setMarkets] = useState("");
  const [tried, setTried] = useState(false);

  const feeMinor = moneyMinor(fee, currency);
  const payoutMinor = moneyMinor(payout, currency);
  const priceMinor = moneyMinor(price, currency);
  const pctNum = pctText.trim() === "" ? null : Number(pctText.replace(/[%\s]/g, ""));
  const pctValid = pctNum === null || (Number.isFinite(pctNum) && pctNum >= 0 && pctNum <= 100);
  const marketList = markets
    .split(/[,\s]+/)
    .map((m) => m.trim().toUpperCase())
    .filter(Boolean);
  const marketsValid = marketList.every((m) => /^[A-Z]{2}$/.test(m) || m === "GLOBAL");
  const errors = {
    brand: brand.trim() ? null : "Enter the brand name.",
    vertical: vertical ? null : "Choose what the brand sells.",
    fee: feeMinor === undefined ? "Enter an amount like 1500." : null,
    pct: pctValid ? null : "Enter a percentage between 0 and 100.",
    payout: payoutMinor === undefined ? "Enter an amount like 12.50." : null,
    price: priceMinor === undefined ? "Enter an amount like 49." : null,
    markets: marketsValid ? null : "Use two-letter country codes, like US, GB, CA.",
  };
  const valid = Object.values(errors).every((e) => e == null);
  const hasTerms = !!feeMinor || pctNum != null || payoutMinor != null;

  const submit = useMutation({
    mutationFn: () =>
      api.post<{ sponsorId: string; programId: string }>("/sponsors/submit", {
        brandName: brand.trim(),
        productVertical: vertical,
        conversionEvent: event,
        compensationModels: modelsFor(event, pctNum != null, payoutMinor != null, !!feeMinor),
        commissionPct: pctNum,
        payoutPerConversionMinor: payoutMinor ?? null,
        guaranteedFeeMinor: feeMinor ?? null,
        priceMinMinor: priceMinor ?? null,
        priceMaxMinor: priceMinor ?? null,
        currency,
        targetMarkets: marketList,
      }),
    onSuccess: (r) => {
      invalidate("sponsors");
      toast.success(`Added ${brand.trim()} as a private sponsor`, { description: "Only you can see it." });
      // The fee and currency are campaign assumptions, so they travel with the link.
      navigate(`/app/analyze/${r.sponsorId}${qs({ fee: feeMinor || undefined, currency: currency !== "USD" ? currency : undefined })}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (valid) submit.mutate();
  };
  const err = (k: keyof typeof errors) => (tried || (k !== "brand" && k !== "vertical") ? errors[k] : null);
  const sym = currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency === "JPY" ? "¥" : "$";

  return (
    <Card className="mb-6">
      <form onSubmit={onSubmit} noValidate>
        <div className="flex items-start gap-3 px-5 pt-5">
          <div className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-coral-soft/70 text-coral-ink">
            <FileSignature className="size-[18px]" aria-hidden />
          </div>
          <div>
            <h2 className="text-lead font-semibold text-ink">Evaluate an offer</h2>
            <p className="mt-0.5 text-small text-ink-2">Got terms from a brand that isn't in the catalog? Enter them here to forecast what the deal is worth to you. The brand is saved privately to your account.</p>
          </div>
        </div>
        <div className="grid gap-4 px-5 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Brand name" htmlFor={`${id}-brand`} error={err("brand")}>
            <Input id={`${id}-brand`} value={brand} maxLength={120} onChange={(e) => setBrand(e.target.value)} aria-invalid={!!err("brand") || undefined} />
          </Field>
          <Field label="What they sell" htmlFor={`${id}-vertical`} error={err("vertical")}>
            <NativeSelect id={`${id}-vertical`} value={vertical} onChange={(e) => setVertical(e.target.value)} aria-invalid={!!err("vertical") || undefined}>
              <option value="">Choose a category</option>
              {Object.entries(VERTICAL_LABELS)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </NativeSelect>
          </Field>
          <Field label="They pay for" htmlFor={`${id}-event`}>
            <NativeSelect id={`${id}-event`} value={event} onChange={(e) => setEvent(e.target.value as ConversionEvent)}>
              {CONVERSION_EVENTS.map((ev) => (
                <option key={ev} value={ev}>
                  {EVENT_LABELS[ev]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Currency" htmlFor={`${id}-cur`}>
            <NativeSelect id={`${id}-cur`} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Guaranteed fee" htmlFor={`${id}-fee`} error={err("fee")} hint="Flat amount, if any.">
            <Input id={`${id}-fee`} inputMode="decimal" className="tnum" placeholder={`${sym}0`} value={fee} onChange={(e) => setFee(e.target.value)} />
          </Field>
          <Field label="Commission" htmlFor={`${id}-pct`} error={err("pct")} hint="% of each order.">
            <Input id={`${id}-pct`} inputMode="decimal" className="tnum" placeholder="e.g. 15" value={pctText} onChange={(e) => setPct(e.target.value)} />
          </Field>
          <Field label="Payout per conversion" htmlFor={`${id}-payout`} error={err("payout")} hint="Fixed amount per conversion.">
            <Input id={`${id}-payout`} inputMode="decimal" className="tnum" placeholder={`${sym}0.00`} value={payout} onChange={(e) => setPayout(e.target.value)} />
          </Field>
          <Field label="Price or order value" htmlFor={`${id}-price`} error={err("price")} hint="Needed for % commission.">
            <Input id={`${id}-price`} inputMode="decimal" className="tnum" placeholder={`${sym}0`} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Markets" htmlFor={`${id}-markets`} error={err("markets")} hint="Country codes where it's sold. Blank if unknown." className="sm:col-span-2">
            <Input id={`${id}-markets`} placeholder="US, CA, GB" value={markets} onChange={(e) => setMarkets(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-col gap-3 px-5 pt-4 pb-5 sm:flex-row sm:items-center sm:justify-between">
          {!hasTerms ? (
            <Notice className="sm:max-w-[60ch]">Without a fee, commission or payout, KYN can forecast conversions but earnings will show as unavailable.</Notice>
          ) : pctNum != null && priceMinor == null ? (
            <Notice tone="caution" className="sm:max-w-[60ch]">A % commission needs an order value to estimate earnings. Add a price, or KYN will try a category average.</Notice>
          ) : (
            <span />
          )}
          <Button type="submit" loading={submit.isPending} className="shrink-0">
            Evaluate offer
          </Button>
        </div>
      </form>
    </Card>
  );
}
