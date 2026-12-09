import { CONVERSION_FAMILY_LABELS, PIPELINE_STAGES, PIPELINE_STAGE_LABELS, type PipelineStage } from "@kyn/shared";
import { ChevronDown, Copy, ExternalLink, Link2, Mail } from "lucide-react";
import { forwardRef, useId, type InputHTMLAttributes } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Tooltip, type Tone } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { dateShort, money, num } from "@/lib/format";
import { parseProvenance, type OpportunityListItem, type OpportunityRow } from "./data";

export const STAGE_TONE: Record<PipelineStage, Tone> = {
  discovered: "neutral",
  shortlisted: "neutral",
  ready_to_contact: "sky",
  contacted: "sky",
  follow_up_due: "caution",
  in_discussion: "primary",
  negotiating: "primary",
  secured: "positive",
  campaign_active: "positive",
  completed: "mint",
  declined_closed: "neutral",
};

/** Small swatch used in column headers; mirrors the badge tone. */
export const STAGE_DOT: Record<PipelineStage, string> = {
  discovered: "bg-[#c9cfdc]",
  shortlisted: "bg-[#aab3c5]",
  ready_to_contact: "bg-sky",
  contacted: "bg-[#8fbbe6]",
  follow_up_due: "bg-[#e6b860]",
  in_discussion: "bg-lavender",
  negotiating: "bg-[#8478d4]",
  secured: "bg-[#5fb895]",
  campaign_active: "bg-[#237a60]",
  completed: "bg-mint",
  declined_closed: "bg-[#dde2ec]",
};

export function StageBadge({ stage, className }: { stage: PipelineStage; className?: string }) {
  return (
    <Badge tone={STAGE_TONE[stage] ?? "neutral"} className={className}>
      {PIPELINE_STAGE_LABELS[stage] ?? stage}
    </Badge>
  );
}

/** Compact native select for changing stage; the accessible alternative to dragging. */
export function StageSelect({ value, onChange, label, disabled, className }: { value: PipelineStage; onChange: (s: PipelineStage) => void; label: string; disabled?: boolean; className?: string }) {
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <span className={cn("relative inline-flex max-w-full", className)}>
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as PipelineStage)}
        onPointerDown={stop}
        onMouseDown={stop}
        onTouchStart={stop}
        onKeyDown={stop}
        className="h-7 w-full cursor-pointer appearance-none truncate rounded-md border border-line-soft bg-sunken pr-6 pl-2 text-micro font-medium text-ink-2 transition-colors hover-fine:hover:border-line focus:border-primary focus:shadow-[var(--shadow-focus)] focus:outline-none disabled:opacity-60"
      >
        {PIPELINE_STAGES.map((s) => (
          <option key={s} value={s}>
            {PIPELINE_STAGE_LABELS[s]}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
    </span>
  );
}

/** Contact pathway with where it came from and when it was last checked. */
export function ContactLine({ opp, compact = false }: { opp: Pick<OpportunityRow, "contactEmail" | "contactUrl" | "contactProvenance" | "contactVerifiedAt" | "contactName">; compact?: boolean }) {
  const prov = parseProvenance(opp.contactProvenance);
  const value = opp.contactEmail ?? opp.contactUrl;
  if (!value) return <p className="text-micro text-ink-3">No contact pathway yet</p>;
  const isEmail = !!opp.contactEmail;
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1.5 text-small text-ink">
        {isEmail ? <Mail className="size-3.5 shrink-0 text-ink-3" aria-hidden /> : <Link2 className="size-3.5 shrink-0 text-ink-3" aria-hidden />}
        {isEmail ? (
          <span className="truncate">{opp.contactEmail}</span>
        ) : (
          <a href={opp.contactUrl!} target="_blank" rel="noreferrer noopener" className="truncate text-primary hover-fine:hover:underline" onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
            {prettyUrl(opp.contactUrl!)}
          </a>
        )}
      </div>
      {prov ? (
        <p className={cn("mt-0.5 truncate text-micro text-ink-2", compact && "text-ink-3")}>
          {prov.label}
          {opp.contactVerifiedAt ? ` · checked ${dateShort(opp.contactVerifiedAt)}` : ""}
          {!compact && prov.url ? (
            <>
              {" · "}
              <a href={prov.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 text-primary hover-fine:hover:underline">
                source <ExternalLink className="size-3" aria-hidden />
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

export function prettyUrl(u: string) {
  try {
    const url = new URL(u);
    return `${url.hostname.replace(/^www\./, "")}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return u;
  }
}

/** Forecast line for a card, always labeled as a forecast and never summed across sponsors. */
export function ForecastLine({ forecast }: { forecast: OpportunityListItem["forecast"] }) {
  if (!forecast) return null;
  const fam = CONVERSION_FAMILY_LABELS[forecast.family];
  if (forecast.status === "needs_more_data" || forecast.expectedApproved == null)
    return (
      <p className="text-micro text-ink-2">
        <span className="font-medium text-ink-3">Forecast</span> · needs more data
      </p>
    );
  return (
    <p className="tnum text-micro text-ink-2">
      <span className="font-medium text-ink-3">{forecast.status === "scenario" ? "Scenario" : "Forecast"}</span> · {num(forecast.expectedApproved, forecast.expectedApproved < 10 ? 1 : 0)} {fam?.plural ?? "conversions"}
      {" · "}
      {forecast.netEarningsMinor == null ? (
        <Tooltip content="Payout terms aren't published or entered, so earnings can't be estimated.">
          <span tabIndex={0} className="text-ink-3">
            earnings unavailable
          </span>
        </Tooltip>
      ) : (
        <>{money(forecast.netEarningsMinor, forecast.currency)} est.</>
      )}
    </p>
  );
}

/** Secured terms summary (actual agreed money, shown apart from forecasts). */
export function securedTermsText(o: Pick<OpportunityRow, "agreedGuaranteedFeeMinor" | "agreedCommissionPct" | "agreedPayoutMinor">, currency = "USD") {
  const parts: string[] = [];
  if (o.agreedGuaranteedFeeMinor != null && o.agreedGuaranteedFeeMinor > 0) parts.push(`${money(o.agreedGuaranteedFeeMinor, currency)} fee`);
  if (o.agreedCommissionPct != null) parts.push(`${o.agreedCommissionPct}% commission`);
  if (o.agreedPayoutMinor != null) parts.push(`${money(o.agreedPayoutMinor, currency)} per conversion`);
  return parts.join(" + ");
}

/** Money input in major units that reports integer minor units. */
export const MoneyInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onValueChange: (v: string) => void; currency?: string }>(function MoneyInput({ value, onValueChange, currency = "USD", className, id, ...props }, ref) {
  const fallback = useId();
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency;
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-body text-ink-3" aria-hidden>
        {symbol}
      </span>
      <input
        ref={ref}
        id={id ?? fallback}
        inputMode="decimal"
        value={value}
        onChange={(e) => onValueChange(e.target.value.replace(/[^0-9.]/g, ""))}
        className={cn(
          "tnum h-9 w-full rounded-input border border-line bg-surface pr-3 text-body text-ink placeholder:text-ink-3 transition-[border-color,box-shadow] duration-150 ease-out hover-fine:hover:border-[#c9cfdc] focus:border-primary focus:shadow-[var(--shadow-focus)] focus:outline-none",
          symbol.length > 1 ? "pl-12" : "pl-7",
          className,
        )}
        {...props}
      />
    </div>
  );
});

export function toMinor(v: string): number | null {
  if (!v.trim()) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}
export function fromMinor(v: number | null | undefined): string {
  return v == null ? "" : String(v / 100);
}

/**
 * Copies text to the clipboard. If the Clipboard API is unavailable or refused, selects the text in
 * the given field (or a temporary one) so the creator can press Cmd/Ctrl+C themselves.
 */
export async function copyText(text: string, what: string, fallbackField?: HTMLInputElement | HTMLTextAreaElement | null) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("unavailable");
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    let ok = false;
    if (fallbackField) {
      fallbackField.focus();
      fallbackField.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      ta.remove();
    }
    if (ok) toast.success(`${what} copied`);
    else if (fallbackField) toast.info(`${what} is selected. Press ${/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"}+C to copy it.`);
    else toast.error(`Couldn't copy the ${what.toLowerCase()}. Click Edit, then select and copy the text.`);
  }
}

export function CopyButton({ text, what, field, disabled }: { text: string; what: string; field?: () => HTMLInputElement | HTMLTextAreaElement | null; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="sm" onClick={() => void copyText(text, what, field?.())} disabled={disabled || !text}>
      <Copy aria-hidden />
      Copy {what.toLowerCase()}
    </Button>
  );
}
