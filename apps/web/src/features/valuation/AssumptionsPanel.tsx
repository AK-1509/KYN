import type { Forecast, StageResult } from "@kyn/intelligence";
import { EVIDENCE_TEXT, PLACEMENT_LABELS, PLACEMENTS, type EvidenceLabel, type Placement } from "@kyn/shared";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { RotateCcw } from "lucide-react";
import { useId, type ReactNode } from "react";
import { EvidenceBadge, Term } from "@/components/kyn";
import { Button } from "@/components/ui/button";
import { Badge, NativeSelect, Slider } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { money, num, pct } from "@/lib/format";
import type { SponsorSummary } from "@/lib/types";
import type { Overrides } from "./data";
import { minorToInput, NumberInput, parseMajorToMinor, parsePct, pctText } from "./shared";

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY"];

type Key = keyof Overrides;

interface Props {
  forecast: Forecast;
  /** Forecast with only campaign settings applied: the evidence-based defaults. */
  baseline: Forecast | null;
  overrides: Overrides;
  sponsor: SponsorSummary | null;
  onChange: (k: Key, v: Overrides[Key] | undefined) => void;
  onResetAll: () => void;
}

const stage = (f: Forecast | null, k: StageResult["key"]) => f?.stages.find((s) => s.key === k) ?? null;

/** Fades the evidence label when it changes (e.g. to "User assumption") so the switch is noticed. */
function LabelSwap({ id, children }: { id: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={id}
        className="inline-flex"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: -3 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, transition: { duration: 0.1 } }}
        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

function Row({
  label,
  help,
  htmlFor,
  badge,
  overridden,
  defaultText,
  source,
  onReset,
  children,
}: {
  label: string;
  help: ReactNode;
  htmlFor: string;
  badge: ReactNode;
  overridden: boolean;
  defaultText?: ReactNode;
  source?: ReactNode;
  onReset: () => void;
  children: ReactNode;
}) {
  return (
    <div className={cn("relative border-t border-line-soft px-5 py-3.5 first:border-t-0", overridden && "bg-primary-soft/40")}>
      {overridden ? <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" /> : null}
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={htmlFor} className="text-small font-medium text-ink">
          <Term help={help}>{label}</Term>
        </label>
        {badge}
      </div>
      <div className="mt-2">{children}</div>
      {overridden ? (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-micro text-ink-2">
          <span className="min-w-0">Evidence-based default: {defaultText ?? "—"}</span>
          <button type="button" onClick={onReset} className="press inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-primary hover-fine:hover:bg-primary-soft">
            <RotateCcw className="size-3" aria-hidden />
            Reset
          </button>
        </div>
      ) : source ? (
        <p className="mt-1.5 text-micro text-ink-2">{source}</p>
      ) : null}
    </div>
  );
}

function SettingBadge({ overridden }: { overridden: boolean }) {
  return <LabelSwap id={overridden ? "u" : "d"}>{overridden ? <EvidenceBadge evidence="user_assumption" /> : <Badge>Default</Badge>}</LabelSwap>;
}

function EvidenceSwap({ evidence }: { evidence: EvidenceLabel }) {
  return (
    <LabelSwap id={evidence}>
      <EvidenceBadge evidence={evidence} short />
    </LabelSwap>
  );
}

function RateRow({ k, label, help, value, base, baseEvidence, evidence, source, overrides, onChange, sliderMax }: { k: Key; label: string; help: string; value: number | null; base: number | null; baseEvidence: EvidenceLabel | null; evidence: EvidenceLabel; source?: ReactNode; overrides: Overrides; onChange: Props["onChange"]; sliderMax: number }) {
  const id = useId();
  const overridden = overrides[k] != null;
  const max = Math.max(sliderMax, (value ?? 0) * 1.5);
  const step = max <= 0.1 ? 0.0001 : max <= 0.3 ? 0.0005 : 0.005;
  return (
    <Row
      label={label}
      help={help}
      htmlFor={id}
      overridden={overridden}
      badge={<EvidenceSwap evidence={evidence} />}
      defaultText={base == null ? "Unavailable" : `${pct(base, 2)}${baseEvidence ? ` · ${EVIDENCE_TEXT[baseEvidence]}` : ""}`}
      source={source}
      onReset={() => onChange(k, undefined)}
    >
      <div className="flex items-center gap-3">
        <Slider value={value ?? 0} min={0} max={max} step={step} ariaLabel={label} onValueChange={(v) => onChange(k, Math.round(v * 1e6) / 1e6)} className="flex-1" />
        <NumberInput id={id} className="w-24 shrink-0" value={value} suffix="%" toText={(v) => pctText(v)} fromText={(s) => parsePct(s)} onCommit={(v) => onChange(k, v ?? undefined)} aria-label={`${label} in percent`} />
      </div>
    </Row>
  );
}

function MoneyRow({ k, label, help, value, currency, badge, defaultText, source, overrides, onChange }: { k: Key; label: string; help: string; value: number | null; currency: string; badge: ReactNode; defaultText?: ReactNode; source?: ReactNode; overrides: Overrides; onChange: Props["onChange"] }) {
  const id = useId();
  return (
    <Row label={label} help={help} htmlFor={id} overridden={overrides[k] != null} badge={badge} defaultText={defaultText} source={source} onReset={() => onChange(k, undefined)}>
      <NumberInput
        id={id}
        value={value}
        prefix={currency === "USD" || currency === "CAD" || currency === "AUD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency === "JPY" ? "¥" : undefined}
        toText={(v) => minorToInput(v, currency)}
        fromText={(s) => parseMajorToMinor(s, currency) ?? undefined}
        onCommit={(v) => onChange(k, v ?? undefined)}
      />
    </Row>
  );
}

function IntRow({ k, label, help, value, min, max, badge, defaultText, source, suffix, overrides, onChange }: { k: Key; label: string; help: string; value: number | null; min: number; max: number; badge: ReactNode; defaultText?: ReactNode; source?: ReactNode; suffix?: string; overrides: Overrides; onChange: Props["onChange"] }) {
  const id = useId();
  return (
    <Row label={label} help={help} htmlFor={id} overridden={overrides[k] != null} badge={badge} defaultText={defaultText} source={source} onReset={() => onChange(k, undefined)}>
      <NumberInput
        id={id}
        value={value}
        suffix={suffix}
        toText={(v) => (v == null ? "" : String(Math.round(v)))}
        fromText={(s) => {
          const n = Number(s.replace(/[,\s]/g, ""));
          return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
        }}
        onCommit={(v) => onChange(k, v ?? undefined)}
      />
    </Row>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="border-y border-line-soft bg-sunken/60 px-5 py-2 text-micro font-semibold tracking-wide text-ink-2">{title}</h3>
      {children}
    </section>
  );
}

export function AssumptionsPanel({ forecast: f, baseline: b, overrides, sponsor, onChange, onResetAll }: Props) {
  const placementId = useId();
  const currencyId = useId();
  const cur = f.currency;
  const program = sponsor?.program ?? null;
  const recurring = program?.compensationModels.includes("recurring_percent") ?? false;
  const sec = stage(f, "secondary");
  const appr = stage(f, "approved");
  const count = Object.keys(overrides).length;

  const programPct = program?.commissionRatePct ?? null;
  const commission = f.assumptions.commissionPct ?? programPct;
  const commissionEvidence: EvidenceLabel = overrides.commissionPct != null ? "user_assumption" : programPct != null ? (program?.isFictional ? "user_assumption" : "merchant_observed") : "unavailable";
  const aovEvidence: EvidenceLabel =
    overrides.averageOrderValueMinor != null ? "user_assumption" : f.aovMinor == null ? "unavailable" : /listed prices/.test(f.payoutSource.label) ? "merchant_observed" : /order-value assumption/.test(f.payoutSource.label) ? "user_assumption" : "broad_proxy";

  const rate = (key: Key, label: string, help: string, sk: StageResult["key"], sliderMax: number) => {
    const s = stage(f, sk);
    const bs = stage(b, sk);
    if (!s) return null;
    return (
      <RateRow
        k={key}
        label={label}
        help={help}
        value={s.rate}
        evidence={s.evidence}
        base={bs?.rate ?? null}
        baseEvidence={bs?.evidence ?? null}
        source={s.source.label}
        overrides={overrides}
        onChange={onChange}
        sliderMax={sliderMax}
      />
    );
  };

  const hits = stage(f, "hits");
  const bHits = stage(b, "hits");

  return (
    <div>
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <h2 className="text-lead font-semibold text-ink">Assumptions</h2>
          <p className="text-micro text-ink-2">{count === 0 ? "All values come from evidence and defaults." : `${count} ${count === 1 ? "value is" : "values are"} your assumption.`}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onResetAll} disabled={count === 0}>
          <RotateCcw aria-hidden />
          Reset all
        </Button>
      </div>

      <Group title="Campaign">
        <Row label="Placement" help="How the sponsor appears in your content. Changes which of your videos count as comparable." htmlFor={placementId} overridden={overrides.placement != null} badge={<SettingBadge overridden={overrides.placement != null} />} defaultText={b ? PLACEMENT_LABELS[b.assumptions.placement] : undefined} onReset={() => onChange("placement", undefined)}>
          <NativeSelect id={placementId} value={f.assumptions.placement} onChange={(e) => onChange("placement", e.target.value as Placement)}>
            {PLACEMENTS.map((p) => (
              <option key={p} value={p}>
                {PLACEMENT_LABELS[p]}
              </option>
            ))}
          </NativeSelect>
        </Row>
        <IntRow k="windowDays" label="Measurement window" help="Days after publishing that count toward results." value={f.assumptions.windowDays} min={1} max={365} suffix="days" badge={<SettingBadge overridden={overrides.windowDays != null} />} defaultText={b ? `${b.assumptions.windowDays} days` : undefined} overrides={overrides} onChange={onChange} />
        <IntRow
          k="expectedHits"
          label="Expected hits"
          help="Views of the sponsored content within the window."
          value={Math.round(f.expectedHits)}
          min={0}
          max={1_000_000_000}
          badge={hits ? <EvidenceSwap evidence={hits.evidence} /> : null}
          defaultText={bHits ? `${num(bHits.count)} · ${EVIDENCE_TEXT[bHits.evidence]}` : undefined}
          source={hits?.source.label}
          overrides={overrides}
          onChange={onChange}
        />
        {rate("eligibleExposure", "Eligible exposure", "Share of views from markets where the product is available.", "qualified", 1)}
      </Group>

      <Group title="Funnel rates">
        {rate("ctr", "Click-through rate", "Outbound clicks per eligible view.", "clicks", 0.05)}
        {rate("cvr", `${stage(f, "conversions")?.label ?? "Conversion"} rate`, "First conversion per outbound click.", "conversions", 0.1)}
        {sec ? rate("secondaryCvr", `${sec.label} rate`, "Share of first conversions that reach the payable step.", "secondary", 1) : null}
        {appr ? rate("approvalRate", "Approval rate", "Share of attributed conversions the sponsor approves (after returns, fraud checks and reversals).", "approved", 1) : null}
      </Group>

      <Group title="Payout">
        <MoneyRow
          k="averageOrderValueMinor"
          label="Average order value"
          help="Average basket value. Only used for percentage commissions."
          value={f.aovMinor}
          currency={cur}
          badge={<EvidenceSwap evidence={aovEvidence} />}
          defaultText={b?.aovMinor != null ? money(b.aovMinor, cur) : "Unavailable"}
          source={f.aovMinor == null ? "No order value found. Add one to estimate percentage commissions." : undefined}
          overrides={overrides}
          onChange={onChange}
        />
        <Row
          label="Commission"
          help="Percentage of order value paid per approved sale."
          htmlFor="kyn-commission"
          overridden={overrides.commissionPct != null}
          badge={<EvidenceSwap evidence={commissionEvidence} />}
          defaultText={programPct != null ? `${programPct}% · published terms` : "Not published"}
          source={programPct == null ? "Commission terms aren't published for this sponsor." : program?.isFictional ? "Fictional demo program terms." : `Published ${program?.name ?? "program"} terms.`}
          onReset={() => onChange("commissionPct", undefined)}
        >
          <div className="flex items-center gap-3">
            <Slider value={commission ?? 0} min={0} max={Math.max(50, commission ?? 0)} step={0.5} ariaLabel="Commission" onValueChange={(v) => onChange("commissionPct", v)} className="flex-1" />
            <NumberInput
              id="kyn-commission"
              className="w-24 shrink-0"
              value={commission}
              suffix="%"
              toText={(v) => (v == null ? "" : String(v))}
              fromText={(s) => {
                const n = Number(s.replace(/[%\s]/g, ""));
                return Number.isFinite(n) && n >= 0 && n <= 100 ? n : undefined;
              }}
              onCommit={(v) => onChange("commissionPct", v ?? undefined)}
            />
          </div>
        </Row>
        <MoneyRow
          k="payoutPerConversionMinor"
          label="Payout per conversion"
          help={`What you earn per ${f.payableEventLabel.replace(/s$/, "")}. Setting this replaces any percentage commission.`}
          value={f.payoutPerConversionMinor}
          currency={cur}
          badge={<EvidenceSwap evidence={f.payoutEvidence} />}
          defaultText={b ? (b.payoutPerConversionMinor == null ? "Unavailable" : `${money(b.payoutPerConversionMinor, cur, { cents: true })} · ${EVIDENCE_TEXT[b.payoutEvidence]}`) : undefined}
          source={f.payoutSource.label}
          overrides={overrides}
          onChange={onChange}
        />
        {recurring ? (
          <>
            <IntRow k="recurringMonths" label="Recurring months" help="Months of recurring commission to count per subscriber." value={f.assumptions.recurringMonths} min={1} max={24} suffix="mo" badge={<SettingBadge overridden={overrides.recurringMonths != null} />} defaultText={b ? `${b.assumptions.recurringMonths} mo` : undefined} overrides={overrides} onChange={onChange} />
            <RateRow
              k="monthlyRetention"
              label="Monthly retention"
              help="Share of subscribers who keep paying each month. Without it, only the first payment counts."
              value={f.assumptions.monthlyRetention ?? null}
              evidence={f.assumptions.monthlyRetention != null ? "user_assumption" : "unavailable"}
              base={null}
              baseEvidence={null}
              source={f.assumptions.monthlyRetention == null ? "Not set: only the first recurring payment is counted." : undefined}
              overrides={overrides}
              onChange={onChange}
              sliderMax={1}
            />
          </>
        ) : null}
        <MoneyRow k="guaranteedFeeMinor" label="Guaranteed fee" help="Flat fee paid regardless of results." value={f.guaranteedFeeMinor} currency={cur} badge={<SettingBadge overridden={overrides.guaranteedFeeMinor != null} />} defaultText={b ? money(b.guaranteedFeeMinor, cur) : undefined} overrides={overrides} onChange={onChange} />
        <MoneyRow k="campaignCostsMinor" label="Campaign costs" help="Your production and other costs for this campaign." value={f.campaignCostsMinor} currency={cur} badge={<SettingBadge overridden={overrides.campaignCostsMinor != null} />} defaultText={b ? money(b.campaignCostsMinor, cur) : undefined} overrides={overrides} onChange={onChange} />
      </Group>

      <Group title="Model">
        <Row label="Currency" help="KYN never converts currencies. Terms in another currency show earnings as unavailable." htmlFor={currencyId} overridden={overrides.currency != null} badge={<SettingBadge overridden={overrides.currency != null} />} defaultText={b?.currency} onReset={() => onChange("currency", undefined)}>
          <NativeSelect id={currencyId} value={cur} onChange={(e) => onChange("currency", e.target.value)}>
            {[...new Set([cur, ...CURRENCIES])].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
        </Row>
        <IntRow
          k="priorStrength"
          label="Prior strength"
          help="How many views' worth of weight the benchmark gets before your own campaign results take over. Higher means your results move the forecast more slowly."
          value={f.assumptions.priorStrength}
          min={1}
          max={100000}
          badge={<SettingBadge overridden={overrides.priorStrength != null} />}
          defaultText={b ? num(b.assumptions.priorStrength) : undefined}
          source={f.stages.some((s) => s.bayes) ? "Used where your own campaign results personalise a rate." : "No stage is personalised yet, so this has no effect."}
          overrides={overrides}
          onChange={onChange}
        />
      </Group>
    </div>
  );
}
