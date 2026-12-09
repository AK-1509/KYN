/** Date helpers (UTC, ISO strings). */

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Adds business days (Mon–Fri), skipping weekends. Holidays are not modelled. */
export function addBusinessDays(from: Date | string, days: number): Date {
  const d = new Date(typeof from === "string" ? from : from.getTime());
  let added = 0;
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) added++;
  }
  return d;
}

export function daysBetween(a: string | Date, b: string | Date): number {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  return Math.round((tb - ta) / 86_400_000);
}

export function nowIso(): string {
  return new Date().toISOString();
}
