/** Money helpers. All amounts are integer minor units tagged with an ISO-4217 currency. */

export interface Money {
  amountMinor: number;
  currency: string;
}

const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "HUF"]);

export function minorPerMajor(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100;
}

export function toMinor(major: number, currency = "USD"): number {
  return Math.round(major * minorPerMajor(currency));
}

export function toMajor(minor: number, currency = "USD"): number {
  return minor / minorPerMajor(currency);
}

export function formatMoney(minor: number | null | undefined, currency = "USD", opts: { compact?: boolean; cents?: boolean } = {}): string {
  if (minor === null || minor === undefined || !Number.isFinite(minor)) return "—";
  const major = toMajor(minor, currency);
  const abs = Math.abs(major);
  const fractionDigits = opts.cents ? 2 : abs < 10 && abs !== Math.round(abs) ? 2 : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: opts.compact && abs >= 10000 ? "compact" : "standard",
    maximumFractionDigits: opts.compact && abs >= 10000 ? 1 : fractionDigits,
    minimumFractionDigits: opts.compact && abs >= 10000 ? 0 : fractionDigits,
  }).format(major);
}

/** Adds money values, refusing to mix currencies silently. */
export function sumMoney(values: Money[]): Money[] {
  const byCurrency = new Map<string, number>();
  for (const v of values) byCurrency.set(v.currency, (byCurrency.get(v.currency) ?? 0) + v.amountMinor);
  return [...byCurrency.entries()].map(([currency, amountMinor]) => ({ currency, amountMinor }));
}

export class CurrencyMismatchError extends Error {
  constructor(a: string, b: string) {
    super(`Cannot combine ${a} and ${b} amounts without an explicit conversion`);
    this.name = "CurrencyMismatchError";
  }
}

export function assertSameCurrency(a: string, b: string): void {
  if (a.toUpperCase() !== b.toUpperCase()) throw new CurrencyMismatchError(a, b);
}

export function formatCount(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(n);
}

export function formatCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function formatPct(p: number | null | undefined, digits = 2): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  const v = p * 100;
  const d = v !== 0 && Math.abs(v) < 0.1 ? Math.max(digits, 3) : digits;
  return `${v.toFixed(d).replace(/\.?0+$/, (m) => (m.includes(".") ? "" : m))}%`;
}
