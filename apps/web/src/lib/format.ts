import { formatCompact, formatCount, formatMoney } from "@kyn/shared";

export { formatCompact, formatCount, formatMoney };

export function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const p = v * 100;
  const d = p !== 0 && Math.abs(p) < 0.1 ? 2 : digits;
  return `${p.toFixed(d).replace(/\.0+$/, "")}%`;
}

export function num(v: number | null | undefined, digits = 0): string {
  return formatCount(v === null || v === undefined ? v : digits === 0 ? Math.round(v) : v, digits);
}

export function money(minor: number | null | undefined, currency = "USD", opts?: { compact?: boolean; cents?: boolean }) {
  return formatMoney(minor, currency, opts);
}

export function dateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export function relativeDays(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const days = Math.round((d.getTime() - now.getTime()) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}
