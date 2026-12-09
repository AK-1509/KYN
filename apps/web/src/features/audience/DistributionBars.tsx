import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { pct } from "@/lib/format";

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  /** Optional secondary text for the hover readout, e.g. "12 videos". */
  detail?: string;
}

/**
 * Accessible horizontal bar list: one series, one hue, value printed at the bar's end, and a hover /
 * focus readout. Rendered as a description list so screen readers get label → value pairs.
 */
export function DistributionBars({ data, label, max: maxProp, format = (v) => pct(v, 1), className }: { data: BarDatum[]; label: string; max?: number; format?: (v: number) => string; className?: string }) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<string | null>(null);
  const max = maxProp ?? Math.max(...data.map((d) => d.value), 0.0001);
  return (
    <dl aria-label={label} className={cn("flex flex-col gap-2", className)}>
      {data.map((d, i) => {
        const w = Math.max(0, Math.min(1, d.value / max));
        const active = hover === d.key;
        return (
          <div
            key={d.key}
            tabIndex={0}
            onMouseEnter={() => setHover(d.key)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(d.key)}
            onBlur={() => setHover(null)}
            className="group grid grid-cols-[minmax(84px,38%)_minmax(0,1fr)_52px] items-center gap-3 rounded-md outline-none focus-visible:shadow-[var(--shadow-focus)]"
            aria-label={`${d.label}: ${format(d.value)}${d.detail ? `, ${d.detail}` : ""}`}
          >
            <dt className={cn("truncate text-small transition-colors", active ? "text-ink" : "text-ink-2")} title={d.label}>
              {d.label}
            </dt>
            <div className="relative h-3 min-w-0" aria-hidden>
              <div className="absolute inset-0 rounded-[4px] bg-sunken" />
              <motion.div
                className={cn("absolute inset-y-0 left-0 rounded-r-[4px] rounded-l-[2px] transition-colors duration-150", active ? "bg-primary" : "bg-[#8478d4]")}
                style={{ width: `${Math.max(w * 100, d.value > 0 ? 1.5 : 0)}%`, transformOrigin: "left" }}
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.25, delay: reduce ? 0 : Math.min(i * 0.03, 0.24), ease: [0.23, 1, 0.32, 1] }}
              />
              {active && d.detail ? (
                <span className="pointer-events-none absolute -top-7 left-0 z-10 rounded-md bg-ink px-2 py-1 text-micro whitespace-nowrap text-white shadow-raised">
                  {d.label} · {format(d.value)} · {d.detail}
                </span>
              ) : null}
            </div>
            <dd className="tnum text-right text-small font-medium text-ink">{format(d.value)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Sorts a distribution, folding everything past `limit` into one "Other" row. */
export function topWithOther(dist: Record<string, number>, limit: number, labelFor: (k: string) => string): BarDatum[] {
  const entries = Object.entries(dist).filter(([, v]) => Number.isFinite(v) && v > 0);
  const other = entries.filter(([k]) => k.toUpperCase() === "OTHER").reduce((s, [, v]) => s + v, 0);
  const named = entries.filter(([k]) => k.toUpperCase() !== "OTHER").sort((a, b) => b[1] - a[1]);
  const head = named.slice(0, limit).map(([k, v]) => ({ key: k, label: labelFor(k), value: v }));
  const rest = named.slice(limit).reduce((s, [, v]) => s + v, 0) + other;
  return rest > 0 ? [...head, { key: "__other", label: "Other", value: rest }] : head;
}
