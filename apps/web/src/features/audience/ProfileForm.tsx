import { useMutation } from "@tanstack/react-query";
import { CONTENT_NICHES, NICHE_KEYS, PLACEMENT_LABELS, PLACEMENTS, PLATFORMS, creatorPatchSchema, type Placement } from "@kyn/shared";
import { Check } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Term } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Notice } from "@/components/ui/primitives";
import { errorMessage, useInvalidate } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { Creator } from "@/lib/types";

const PLATFORM_LABELS: Record<string, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", twitch: "Twitch", podcast: "Podcast", other: "Other" };
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"];

interface FormState {
  creatorName: string;
  channelName: string;
  platform: string;
  channelUrl: string;
  subscribers: string;
  medianViews: string;
  uploadsPerMonth: string;
  primaryNiche: string;
  secondaryNiches: string[];
  scenarioCtrPct: string;
  placement: Placement;
  windowDays: string;
  campaignCosts: string;
  currency: string;
  stage: "established" | "new";
}

function initial(c: Creator): FormState {
  const a = (c.campaignAssumptions ?? {}) as Record<string, unknown>;
  return {
    creatorName: c.creatorName,
    channelName: c.channelName,
    platform: c.platform,
    channelUrl: c.channelUrl ?? "",
    subscribers: c.subscribers == null ? "" : String(c.subscribers),
    medianViews: String(c.medianViews ?? 0),
    uploadsPerMonth: c.uploadsPerMonth == null ? "" : String(c.uploadsPerMonth),
    primaryNiche: c.primaryNiche,
    secondaryNiches: (c.secondaryNiches ?? []).filter((n) => n !== c.primaryNiche),
    scenarioCtrPct: c.scenarioCtr == null ? "" : String(+(c.scenarioCtr * 100).toFixed(3)),
    placement: (PLACEMENTS as readonly string[]).includes(String(a.placement)) ? (a.placement as Placement) : "integration",
    windowDays: typeof a.windowDays === "number" ? String(a.windowDays) : "30",
    campaignCosts: typeof a.campaignCostsMinor === "number" && a.campaignCostsMinor > 0 ? String(a.campaignCostsMinor / 100) : "",
    currency: typeof a.currency === "string" ? a.currency : "USD",
    stage: c.stage === "new" ? "new" : "established",
  };
}

const intOrNull = (s: string) => (s.trim() === "" ? null : Number(s.replace(/[, ]/g, "")));

/**
 * Creator profile editor shared by Audience (edit dialog) and Settings (Profile tab). Validates with
 * the API's creatorPatchSchema before sending.
 */
export function ProfileForm({ creator, withAssumptions = false, onSaved, onCancel, submitLabel = "Save profile" }: { creator: Creator; withAssumptions?: boolean; onSaved?: () => void; onCancel?: () => void; submitLabel?: string }) {
  const [f, setF] = useState<FormState>(() => initial(creator));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const invalidate = useInvalidate();
  useEffect(() => {
    setF(initial(creator));
    setErrors({});
  }, [creator]);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<{ creator: Creator }>(`/creators/${creator.id}`, body),
    onSuccess: () => {
      toast.success("Profile saved", { description: "Forecasts that depend on your profile will use the new values." });
      void invalidate();
      onSaved?.();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = () => {
    const ctr = f.scenarioCtrPct.trim() === "" ? null : Number(f.scenarioCtrPct) / 100;
    const payload: Record<string, unknown> = {
      creatorName: f.creatorName.trim(),
      channelName: f.channelName.trim(),
      platform: f.platform,
      channelUrl: f.channelUrl.trim() || null,
      subscribers: intOrNull(f.subscribers),
      medianViews: intOrNull(f.medianViews) ?? 0,
      uploadsPerMonth: intOrNull(f.uploadsPerMonth),
      primaryNiche: f.primaryNiche,
      secondaryNiches: f.secondaryNiches.filter((n) => n !== f.primaryNiche),
      scenarioCtr: ctr,
      stage: f.stage,
    };
    const parsed = creatorPatchSchema.safeParse(payload);
    const errs: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const k = String(issue.path[0] ?? "form");
        errs[k] ??= k === "scenarioCtr" ? "Enter a percentage from 0 to 100." : k === "channelUrl" ? "Enter a full URL, starting with https://" : k === "subscribers" || k === "medianViews" ? "Enter a whole number." : issue.message;
      }
    }
    if (!f.creatorName.trim()) errs.creatorName = "Enter your name.";
    if (!f.channelName.trim()) errs.channelName = "Enter your channel name.";
    let assumptions: Record<string, unknown> | undefined;
    if (withAssumptions) {
      const wd = Number(f.windowDays);
      if (!Number.isInteger(wd) || wd < 1 || wd > 365) errs.windowDays = "Enter a number of days from 1 to 365.";
      const costs = f.campaignCosts.trim() === "" ? 0 : Math.round(Number(f.campaignCosts) * 100);
      if (!Number.isFinite(costs) || costs < 0) errs.campaignCosts = "Enter an amount of 0 or more.";
      assumptions = { ...((creator.campaignAssumptions ?? {}) as Record<string, unknown>), placement: f.placement, windowDays: wd, campaignCostsMinor: costs, currency: f.currency };
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    save.mutate(assumptions ? { ...payload, campaignAssumptions: assumptions } : payload);
  };

  const err = (k: string) => errors[k];
  const nicheOptions = NICHE_KEYS.map((k) => ({ value: k, label: CONTENT_NICHES[k].label }));
  const nicheKnown = NICHE_KEYS.includes(f.primaryNiche as (typeof NICHE_KEYS)[number]);

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <Group title="Channel">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" htmlFor="pf-name" error={err("creatorName")}>
            <Input id="pf-name" value={f.creatorName} onChange={(e) => set("creatorName", e.target.value)} maxLength={120} aria-invalid={!!err("creatorName")} />
          </Field>
          <Field label="Channel name" htmlFor="pf-channel" error={err("channelName")}>
            <Input id="pf-channel" value={f.channelName} onChange={(e) => set("channelName", e.target.value)} maxLength={120} aria-invalid={!!err("channelName")} />
          </Field>
          <Field label="Platform" htmlFor="pf-platform">
            <NativeSelect id="pf-platform" value={f.platform} onChange={(e) => set("platform", e.target.value)}>
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_LABELS[p] ?? p}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Channel URL" htmlFor="pf-url" error={err("channelUrl")} hint="Used in the sign-off of your outreach drafts.">
            <Input id="pf-url" type="url" value={f.channelUrl} onChange={(e) => set("channelUrl", e.target.value)} placeholder="https://youtube.com/@yourchannel" aria-invalid={!!err("channelUrl")} />
          </Field>
        </div>
      </Group>

      <Group title="Reach">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Subscribers" htmlFor="pf-subs" error={err("subscribers")}>
            <Input id="pf-subs" inputMode="numeric" className="tnum" value={f.subscribers} onChange={(e) => set("subscribers", e.target.value.replace(/[^0-9,]/g, ""))} aria-invalid={!!err("subscribers")} />
          </Field>
          <Field
            label={
              f.stage === "new" ? (
                <Term help="Your own estimate for a new channel. Forecasts label it as your assumption, and use your videos' median instead once you have five, or sooner if it's lower.">Expected views</Term>
              ) : (
                <Term help="The middle value of views per video. It drives the expected views (hits) in every forecast.">Median views</Term>
              )
            }
            htmlFor="pf-median"
            error={err("medianViews")}
          >
            <Input id="pf-median" inputMode="numeric" className="tnum" value={f.medianViews} onChange={(e) => set("medianViews", e.target.value.replace(/[^0-9,]/g, ""))} aria-invalid={!!err("medianViews")} />
          </Field>
          <Field label="Uploads per month" htmlFor="pf-uploads" error={err("uploadsPerMonth")}>
            <Input id="pf-uploads" inputMode="decimal" className="tnum" value={f.uploadsPerMonth} onChange={(e) => set("uploadsPerMonth", e.target.value.replace(/[^0-9.]/g, ""))} aria-invalid={!!err("uploadsPerMonth")} />
          </Field>
          <Field label="Channel stage" htmlFor="pf-stage" hint={f.stage === "new" ? "New-creator estimates are in Beta." : undefined} className="sm:col-span-3">
            <NativeSelect id="pf-stage" value={f.stage} onChange={(e) => set("stage", e.target.value as FormState["stage"])}>
              <option value="established">Established: forecasts use my videos' views</option>
              <option value="new">New channel (Beta): forecasts use the views I expect</option>
            </NativeSelect>
          </Field>
        </div>
      </Group>

      <Group title="Niches">
        <Field label="Primary niche" htmlFor="pf-niche">
          <NativeSelect id="pf-niche" value={f.primaryNiche} onChange={(e) => set("primaryNiche", e.target.value)} className="sm:max-w-xs">
            {!nicheKnown ? <option value={f.primaryNiche}>{f.primaryNiche}</option> : null}
            {nicheOptions.map((n) => (
              <option key={n.value} value={n.value}>
                {n.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <fieldset className="mt-4">
          <legend className="text-small font-medium text-ink">Secondary niches</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {nicheOptions
              .filter((n) => n.value !== f.primaryNiche)
              .map((n) => {
                const on = f.secondaryNiches.includes(n.value);
                return (
                  <label key={n.value} className={cn("press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-small transition-colors has-[:focus-visible]:shadow-[var(--shadow-focus)]", on ? "border-primary bg-primary-soft text-primary" : "border-line text-ink-2 hover-fine:hover:border-[#c9cfdc]")}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => set("secondaryNiches", on ? f.secondaryNiches.filter((x) => x !== n.value) : [...f.secondaryNiches, n.value].slice(0, 6))} />
                    {on ? <Check className="size-3.5" aria-hidden /> : null}
                    {n.label}
                  </label>
                );
              })}
          </div>
        </fieldset>
      </Group>

      <Group title="Scenario click-through rate">
        <div className="grid gap-4 sm:grid-cols-[200px_1fr] sm:items-start">
          <Field label="Your assumed CTR" htmlFor="pf-ctr" error={err("scenarioCtr")}>
            <div className="relative">
              <Input id="pf-ctr" inputMode="decimal" className="tnum pr-8" value={f.scenarioCtrPct} onChange={(e) => set("scenarioCtrPct", e.target.value.replace(/[^0-9.]/g, ""))} placeholder="Not set" aria-invalid={!!err("scenarioCtr")} />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-body text-ink-3" aria-hidden>
                %
              </span>
            </div>
          </Field>
          <Notice tone="primary" className="sm:mt-6">
            The share of viewers you expect to click a sponsor link. KYN uses it only where no observed or benchmark rate exists, and labels those forecasts “Scenario” with the evidence “User assumption”. Leave it empty to see which sponsors need more data instead.
          </Notice>
        </div>
      </Group>

      {withAssumptions ? (
        <Group title="Default campaign assumptions" description="Starting values for new forecasts. You can override them per sponsor on the Analyze page.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Placement" htmlFor="pf-placement">
              <NativeSelect id="pf-placement" value={f.placement} onChange={(e) => set("placement", e.target.value as Placement)}>
                {PLACEMENTS.map((p) => (
                  <option key={p} value={p}>
                    {PLACEMENT_LABELS[p]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Measurement window (days)" htmlFor="pf-window" error={err("windowDays")}>
              <Input id="pf-window" inputMode="numeric" className="tnum" value={f.windowDays} onChange={(e) => set("windowDays", e.target.value.replace(/[^0-9]/g, ""))} aria-invalid={!!err("windowDays")} />
            </Field>
            <Field label="Production cost per video" htmlFor="pf-costs" error={err("campaignCosts")} hint="Subtracted from net earnings.">
              <Input id="pf-costs" inputMode="decimal" className="tnum" value={f.campaignCosts} onChange={(e) => set("campaignCosts", e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0" aria-invalid={!!err("campaignCosts")} />
            </Field>
            <Field label="Currency" htmlFor="pf-currency">
              <NativeSelect id="pf-currency" value={f.currency} onChange={(e) => set("currency", e.target.value)}>
                {(CURRENCIES.includes(f.currency) ? CURRENCIES : [f.currency, ...CURRENCIES]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        </Group>
      ) : null}

      <div className="flex justify-end gap-2 border-t border-line-soft pt-4">
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => setF(initial(creator))}>
            Reset
          </Button>
        )}
        <Button type="submit" loading={save.isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function Group({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-small font-semibold text-ink">{title}</h3>
      {description ? <p className="mt-0.5 text-micro text-ink-2">{description}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}
