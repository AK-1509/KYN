import { COUNTRY_CODES } from "@kyn/shared";
import { Plus, X } from "lucide-react";
import { useMemo } from "react";
import { Input, NativeSelect } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { num } from "@/lib/format";

export interface CountryShare {
  code: string;
  /** Percent as typed (0–100), kept as a string so a half-typed "12." survives. */
  pct: string;
}

const names = (() => {
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "region" });
    return (code: string) => dn.of(code) ?? code;
  } catch {
    return (code: string) => code;
  }
})();
export const countryName = (code: string) => (code === "OTHER" ? "Other countries" : names(code));

/** Where creators most often have audiences, offered as one-tap shortcuts. Order only; no shares implied. */
const COMMON = ["US", "GB", "IN", "CA", "AU", "DE", "BR", "PH"];

export function countrySharesTotal(rows: CountryShare[]) {
  return rows.reduce((a, r) => a + (Number(r.pct) || 0), 0);
}

/** Converts the rows to a geography distribution (shares in [0, 1]); anything left over is "OTHER". */
export function toGeography(rows: CountryShare[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) if (Number(r.pct) > 0) out[r.code] = Number(r.pct) / 100;
  const total = countrySharesTotal(rows);
  if (total > 0 && total < 100) out.OTHER = (100 - total) / 100;
  return out;
}

/**
 * Every country, not a fixed few: pick countries from a searchable list (type to jump in the
 * native select) and enter each one's share of views as YouTube Studio reports it.
 */
export function CountryShares({ rows, onChange }: { rows: CountryShare[]; onChange: (rows: CountryShare[]) => void }) {
  const total = countrySharesTotal(rows);
  const options = useMemo(
    () =>
      COUNTRY_CODES.map((code) => ({ code, name: countryName(code) }))
        .filter((c) => !rows.some((r) => r.code === c.code))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [rows],
  );
  const add = (code: string) => code && !rows.some((r) => r.code === code) && onChange([...rows, { code, pct: "" }]);
  const shortcuts = COMMON.filter((c) => !rows.some((r) => r.code === c));

  return (
    <div>
      {rows.length ? (
        <ul className="flex flex-col gap-2" aria-label="Countries">
          {rows.map((r, i) => (
            <li key={r.code} className="flex items-center gap-3">
              <label htmlFor={`geo-${r.code}`} className="min-w-0 flex-1 truncate text-body">
                {countryName(r.code)}
              </label>
              <div className="relative w-28 shrink-0">
                <Input
                  id={`geo-${r.code}`}
                  inputMode="decimal"
                  className="pr-8 text-right"
                  placeholder="0"
                  value={r.pct}
                  onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, pct: e.target.value.replace(/[^\d.]/g, "").slice(0, 5) } : x)))}
                />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-small text-ink-3">%</span>
              </div>
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
                aria-label={`Remove ${countryName(r.code)}`}
                className="press grid size-8 shrink-0 place-items-center rounded-input text-ink-3 hover-fine:hover:bg-sunken hover-fine:hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className={cn(rows.length ? "mt-4" : "")}>
        <label htmlFor="geo-add" className="sr-only">
          Add a country
        </label>
        <NativeSelect id="geo-add" value="" onChange={(e) => add(e.target.value)}>
          <option value="">Add a country…</option>
          {options.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        {shortcuts.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {shortcuts.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => add(c)}
                className="press inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface px-3 text-small text-ink-2 transition-colors hover-fine:hover:border-[#c9cfdc] hover-fine:hover:text-ink"
              >
                <Plus className="size-3.5" />
                {countryName(c)}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <p className={cn("tnum mt-4 text-small", total > 100 ? "text-negative" : "text-ink-2")} role={total > 100 ? "alert" : undefined}>
        {total > 100
          ? `These add up to ${num(total, 1)}%, which is over 100%.`
          : total > 0
            ? `${num(total, 1)}% entered. The remaining ${num(100 - total, 1)}% counts as other countries.`
            : "Leave this empty if you don't know. KYN will note that geography is unknown."}
      </p>
    </div>
  );
}
