import { useMutation } from "@tanstack/react-query";
import { COMPENSATION_MODELS, CONVERSION_EVENTS, INDUSTRIES, INDUSTRY_LABELS, sponsorSubmitSchema, VERTICALS, verticalLabel, type SponsorSubmit } from "@kyn/shared";
import { AlertTriangle, Check, Globe, Lock, ScanSearch } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, Field, Input, NativeSelect, Notice, Tabs, TabsContent, TabsList, Textarea } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useSession } from "@/stores/session";
import { compensationLabel, conversionEventLabel, hostOf, type ExtractedMetadata } from "./shared";

type FormKey =
  | "brandName"
  | "website"
  | "description"
  | "productVertical"
  | "programUrl"
  | "conversionEvent"
  | "commissionPct"
  | "payoutPerConversionMinor"
  | "guaranteedFeeMinor"
  | "priceMinMinor"
  | "priceMaxMinor"
  | "currency"
  | "cookieDays"
  | "contactEmail"
  | "contactUrl"
  | "targetMarkets"
  | "notes";

type FormState = Record<FormKey, string> & { compensationModels: string[] };

const EMPTY: FormState = {
  brandName: "",
  website: "",
  description: "",
  productVertical: "",
  programUrl: "",
  conversionEvent: "purchase",
  commissionPct: "",
  payoutPerConversionMinor: "",
  guaranteedFeeMinor: "",
  priceMinMinor: "",
  priceMaxMinor: "",
  currency: "USD",
  cookieDays: "",
  contactEmail: "",
  contactUrl: "",
  targetMarkets: "",
  notes: "",
  compensationModels: [],
};

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];
const MODEL_OPTIONS = COMPENSATION_MODELS.filter((m) => m !== "unknown");

const str = (v: string) => (v.trim() ? v.trim() : null);
const numOrNull = (v: string) => {
  const t = v.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const minor = (v: string) => {
  const n = numOrNull(v);
  return n == null || Number.isNaN(n) ? n : Math.round(n * 100);
};

function toPayload(f: FormState): Record<string, unknown> {
  return {
    brandName: f.brandName.trim(),
    website: str(f.website),
    description: str(f.description),
    productVertical: f.productVertical,
    programUrl: str(f.programUrl),
    conversionEvent: f.conversionEvent,
    compensationModels: f.compensationModels.length ? f.compensationModels : ["unknown"],
    commissionPct: numOrNull(f.commissionPct),
    payoutPerConversionMinor: minor(f.payoutPerConversionMinor),
    guaranteedFeeMinor: minor(f.guaranteedFeeMinor),
    priceMinMinor: minor(f.priceMinMinor),
    priceMaxMinor: minor(f.priceMaxMinor),
    currency: f.currency,
    cookieDays: numOrNull(f.cookieDays),
    contactEmail: str(f.contactEmail),
    contactUrl: str(f.contactUrl),
    targetMarkets: f.targetMarkets
      .split(/[\s,]+/)
      .map((m) => m.trim().toUpperCase())
      .filter(Boolean),
    notes: str(f.notes),
  };
}

const FRIENDLY: Partial<Record<FormKey, string>> = {
  brandName: "Enter the brand name.",
  productVertical: "Choose the product category.",
  website: "Enter a full address starting with https://",
  programUrl: "Enter a full address starting with https://",
  contactUrl: "Enter a full address starting with https://",
  contactEmail: "Enter a valid email address.",
  commissionPct: "Enter a percentage between 0 and 100.",
  cookieDays: "Enter a whole number of days.",
  payoutPerConversionMinor: "Enter an amount of 0 or more.",
  guaranteedFeeMinor: "Enter an amount of 0 or more.",
  priceMinMinor: "Enter an amount of 0 or more.",
  priceMaxMinor: "Enter an amount of 0 or more.",
  targetMarkets: "Use two-letter country codes, like US, GB.",
};

/** Pull obvious terms out of the extracted snippets. Every value is shown as "from the page" for the user to confirm. */
function prefillFrom(meta: ExtractedMetadata, f: FormState): { next: FormState; filled: FormKey[] } {
  const next = { ...f, compensationModels: [...f.compensationModels] };
  const filled: FormKey[] = [];
  const set = (k: FormKey, v: string | null | undefined) => {
    if (v && v.trim()) {
      next[k] = v.trim();
      filled.push(k);
    }
  };
  set("brandName", meta.brandGuess);
  try {
    set("website", new URL(meta.finalUrl).origin);
  } catch {
    /* ignore */
  }
  set("programUrl", meta.finalUrl);
  set("description", meta.description?.slice(0, 1000));
  set("contactEmail", meta.emails[0]);
  const addModel = (m: string) => {
    if (!next.compensationModels.includes(m)) next.compensationModels.push(m);
  };
  for (const m of meta.commissionMentions) {
    const p = m.match(/(\d{1,3}(?:\.\d+)?)\s?%/);
    if (p && !filled.includes("commissionPct") && Number(p[1]) <= 100) {
      set("commissionPct", p[1]);
      addModel("cps_percent");
    }
    const flat = m.match(/\$\s?(\d{1,4}(?:\.\d{2})?)\s(?:per|for each)\s(sale|signup|sign-up|lead|install|referral)/i);
    if (flat && !filled.includes("payoutPerConversionMinor")) {
      set("payoutPerConversionMinor", flat[1]);
      const ev = flat[2]!.toLowerCase();
      addModel(ev === "lead" ? "cpl" : ev === "install" ? "cpi" : ev.startsWith("sign") ? "cpa_trial" : "cps_flat");
    }
  }
  const cookie = meta.cookieMentions.map((m) => m.match(/(\d{1,3})[- ]day/)?.[1]).find(Boolean);
  set("cookieDays", cookie);
  return { next, filled };
}

export function AddSponsorDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const uid = useId();
  const mode = useSession((s) => s.mode);
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const [tab, setTab] = useState<"form" | "extract">("form");
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<FormKey, string>>>({});
  const [prefilled, setPrefilled] = useState<Set<FormKey>>(new Set());
  const [url, setUrl] = useState("");
  const [found, setFound] = useState<ExtractedMetadata | null>(null);

  const reset = () => {
    setTab("form");
    setForm(EMPTY);
    setErrors({});
    setPrefilled(new Set());
    setUrl("");
    setFound(null);
    extract.reset();
    submit.reset();
  };

  const extract = useMutation({
    mutationFn: (u: string) => api.post<{ metadata: ExtractedMetadata }>("/sponsors/extract", { url: u }),
    onSuccess: ({ metadata }) => {
      setFound(metadata);
      const { next, filled } = prefillFrom(metadata, form);
      setForm(next);
      setPrefilled(new Set(filled));
      setErrors({});
    },
  });

  const submit = useMutation({
    mutationFn: (payload: SponsorSubmit) => api.post<{ sponsorId: string; programId: string }>("/sponsors/submit", payload),
    onSuccess: (r, v) => {
      toast.success(`Added ${v.brandName}. It's private to your account.`);
      invalidate("sponsors");
      onOpenChange(false);
      reset();
      navigate(`/app/discover/${r.sponsorId}`);
    },
  });

  const update = (k: FormKey, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = sponsorSubmitSchema.safeParse(toPayload(form));
    if (!parsed.success) {
      const next: Partial<Record<FormKey, string>> = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0] as FormKey | undefined;
        if (k && !next[k]) next[k] = FRIENDLY[k] ?? issue.message;
      }
      setErrors(next);
      const first = Object.keys(next)[0];
      if (first) document.getElementById(`${uid}-${first}`)?.focus();
      return;
    }
    if (parsed.data.priceMinMinor != null && parsed.data.priceMaxMinor != null && parsed.data.priceMaxMinor < parsed.data.priceMinMinor) {
      setErrors({ priceMaxMinor: "The highest price can't be lower than the lowest price." });
      return;
    }
    submit.mutate(parsed.data);
  };

  const onExtract = (e: FormEvent) => {
    e.preventDefault();
    const u = url.trim();
    if (!u) return;
    extract.mutate(/^https?:\/\//i.test(u) ? u : `https://${u}`);
  };

  const fid = (k: FormKey) => `${uid}-${k}`;
  const hint = (k: FormKey, fallback?: ReactNode) => (prefilled.has(k) ? <span className="text-primary">From the page. Confirm before saving.</span> : fallback);
  const field = (k: FormKey, label: ReactNode, input: ReactNode, opts: { hint?: ReactNode; className?: string } = {}) => (
    <Field label={label} htmlFor={fid(k)} error={errors[k]} hint={hint(k, opts.hint)} className={opts.className}>
      {input}
    </Field>
  );
  const text = (k: FormKey, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Input id={fid(k)} value={form[k]} onChange={(e) => update(k, e.target.value)} aria-invalid={!!errors[k] || undefined} {...props} />
  );
  const moneyInput = (k: FormKey) => (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-micro text-ink-3">{form.currency}</span>
      {text(k, { inputMode: "decimal", placeholder: "0.00", className: "tnum pl-12" })}
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
      className="max-w-2xl"
      title="Add a sponsor"
      description={
        <span className="inline-flex items-center gap-1.5">
          <Lock className="size-3.5 shrink-0" aria-hidden /> Sponsors you add are private to your account. KYN doesn't share them or add them to the catalog.
        </span>
      }
      footer={
        tab === "form" ? (
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form={`${uid}-form`} loading={submit.isPending}>
              Add sponsor
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        )
      }
    >
      <Tabs value={tab} onValueChange={(v) => setTab(v as "form" | "extract")}>
        <TabsList
          className="mb-5"
          tabs={[
            { value: "form", label: "Enter details" },
            { value: "extract", label: "Read from a URL" },
          ]}
        />

        <TabsContent value="extract" className="outline-none">
          <form onSubmit={onExtract} className="flex flex-col gap-3">
            <Field label="Program or partner page" htmlFor={`${uid}-url`} hint="Paste the public affiliate or creator program page. KYN reads only the page's public text; it never logs in or gets around bot protection.">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Globe className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                  <Input id={`${uid}-url`} type="url" inputMode="url" placeholder="https://brand.com/affiliates" value={url} onChange={(e) => setUrl(e.target.value)} className="pl-9" disabled={mode === "demo"} />
                </div>
                <Button type="submit" variant="secondary" loading={extract.isPending} disabled={!url.trim() || mode === "demo"}>
                  <ScanSearch /> Read page
                </Button>
              </div>
            </Field>
            {mode === "demo" ? <Notice tone="primary">Reading external pages is turned off in the demo workspace. Enter the terms on the Enter details tab instead.</Notice> : null}
            {extract.error ? (
              <Notice tone="negative" icon={<AlertTriangle />}>
                <p className="font-medium">We couldn't read that page.</p>
                <p className="mt-0.5">{errorMessage(extract.error)}</p>
                <button type="button" className="mt-1.5 font-medium underline underline-offset-4" onClick={() => setTab("form")}>
                  Enter the details manually
                </button>
              </Notice>
            ) : null}
          </form>

          {found ? (
            <div className="mt-5 rounded-card border border-line">
              <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
                <div className="min-w-0">
                  <h3 className="text-small font-semibold text-ink">Found on {hostOf(found.finalUrl)}</h3>
                  {found.finalUrl !== found.url ? <p className="truncate text-micro text-ink-2">Redirected from {found.url}</p> : null}
                </div>
                <Button size="sm" onClick={() => setTab("form")}>
                  Review the form
                </Button>
              </div>
              <dl className="grid gap-x-4 gap-y-3 px-4 py-3 text-small sm:grid-cols-[140px_1fr]">
                <FoundRow label="Brand">{found.brandGuess}</FoundRow>
                <FoundRow label="Page title">{found.title}</FoundRow>
                <FoundRow label="Description">{found.description}</FoundRow>
                <FoundRow label="Commission">{found.commissionMentions.length ? <Quotes items={found.commissionMentions} /> : null}</FoundRow>
                <FoundRow label="Cookie window">{found.cookieMentions.length ? <Quotes items={found.cookieMentions} /> : null}</FoundRow>
                <FoundRow label="Partner email">{found.emails.length ? found.emails.join(", ") : null}</FoundRow>
              </dl>
              <p className="border-t border-line-soft px-4 py-3 text-micro text-ink-2">
                {found.note} {prefilled.size ? `We filled ${prefilled.size} field${prefilled.size === 1 ? "" : "s"} in the form.` : "Nothing could be filled automatically."}
              </p>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="form" className="outline-none">
          <form id={`${uid}-form`} onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
            {submit.error ? (
              <Notice tone="negative" icon={<AlertTriangle />}>
                {errorMessage(submit.error)}
              </Notice>
            ) : null}
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-3 text-small font-semibold text-ink">Brand</legend>
              {field("brandName", "Brand name", text("brandName", { autoComplete: "organization", required: true }))}
              {field("website", "Website", text("website", { type: "url", inputMode: "url", placeholder: "https://" }))}
              {field(
                "productVertical",
                "Product category",
                <NativeSelect id={fid("productVertical")} value={form.productVertical} onChange={(e) => update("productVertical", e.target.value)} aria-invalid={!!errors.productVertical || undefined}>
                  <option value="">Choose a category</option>
                  {INDUSTRIES.map((ind) => (
                    <optgroup key={ind} label={INDUSTRY_LABELS[ind]}>
                      {VERTICALS[ind].map((v) => (
                        <option key={v} value={v}>
                          {verticalLabel(v)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </NativeSelect>,
              )}
              {field("targetMarkets", "Markets", text("targetMarkets", { placeholder: "US, GB, CA" }), { hint: "Country codes. Leave empty if it ships worldwide." })}
              {field("description", "What they sell", <Textarea id={fid("description")} value={form.description} onChange={(e) => update("description", e.target.value)} className="min-h-20" maxLength={1000} />, { className: "sm:col-span-2" })}
            </fieldset>

            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-3 text-small font-semibold text-ink">Program terms</legend>
              {field("programUrl", "Program page", text("programUrl", { type: "url", inputMode: "url", placeholder: "https://" }), { hint: "Used as the source for these terms.", className: "sm:col-span-2" })}
              {field(
                "conversionEvent",
                "Pays for",
                <NativeSelect id={fid("conversionEvent")} value={form.conversionEvent} onChange={(e) => update("conversionEvent", e.target.value)}>
                  {CONVERSION_EVENTS.map((e) => (
                    <option key={e} value={e}>
                      {conversionEventLabel(e)}
                    </option>
                  ))}
                </NativeSelect>,
              )}
              {field(
                "currency",
                "Currency",
                <NativeSelect id={fid("currency")} value={form.currency} onChange={(e) => update("currency", e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </NativeSelect>,
              )}
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-small font-medium text-ink" id={`${uid}-models`}>
                  How they pay
                </span>
                <div role="group" aria-labelledby={`${uid}-models`} className="flex flex-wrap gap-1.5">
                  {MODEL_OPTIONS.map((m) => {
                    const on = form.compensationModels.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setForm((f) => ({ ...f, compensationModels: on ? f.compensationModels.filter((x) => x !== m) : [...f.compensationModels, m] }))}
                        className={cn(
                          "press inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-small transition-colors duration-150",
                          on ? "border-[#cfc9f3] bg-primary-soft text-primary" : "border-line bg-surface text-ink-2 hover-fine:hover:border-[#c9cfdc] hover-fine:hover:text-ink",
                        )}
                      >
                        {on ? <Check className="size-3.5" aria-hidden /> : null}
                        {compensationLabel(m)}
                      </button>
                    );
                  })}
                </div>
                <p className="text-micro text-ink-2">Leave all unselected if you don't know yet.</p>
              </div>
              {field("commissionPct", "Commission (%)", text("commissionPct", { inputMode: "decimal", placeholder: "e.g. 15", className: "tnum" }))}
              {field("payoutPerConversionMinor", "Flat payout per conversion", moneyInput("payoutPerConversionMinor"))}
              {field("guaranteedFeeMinor", "Guaranteed fee", moneyInput("guaranteedFeeMinor"), { hint: "A fixed sponsorship fee, if offered." })}
              {field("cookieDays", "Cookie window (days)", text("cookieDays", { inputMode: "numeric", placeholder: "e.g. 30", className: "tnum" }))}
              {field("priceMinMinor", "Lowest product price", moneyInput("priceMinMinor"))}
              {field("priceMaxMinor", "Highest product price", moneyInput("priceMaxMinor"))}
            </fieldset>

            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-3 text-small font-semibold text-ink">Contact and notes</legend>
              {field("contactEmail", "Partnership email", text("contactEmail", { type: "email", inputMode: "email", placeholder: "partners@brand.com" }), { hint: "Only a published business address, or one the brand gave you." })}
              {field("contactUrl", "Application or contact page", text("contactUrl", { type: "url", inputMode: "url", placeholder: "https://" }))}
              {field("notes", "Notes", <Textarea id={fid("notes")} value={form.notes} onChange={(e) => update("notes", e.target.value)} className="min-h-20" maxLength={2000} />, { hint: "Shown as the terms excerpt for this program.", className: "sm:col-span-2" })}
            </fieldset>
          </form>
        </TabsContent>
      </Tabs>
    </Dialog>
  );
}

function FoundRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-2">{label}</dt>
      <dd className="min-w-0 text-ink">{children ?? <span className="text-ink-3">Not found on the page</span>}</dd>
    </>
  );
}

function Quotes({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((q) => (
        <li key={q} className="border-l-2 border-lavender pl-2.5 text-ink-2">
          “{q}”
        </li>
      ))}
    </ul>
  );
}
