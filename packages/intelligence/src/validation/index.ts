/**
 * Validation metrics (spec §11). Used by the Python-free TypeScript back-tests on a creator's
 * own campaign history and by unit tests. Ranking metrics are only meaningful where comparable
 * commercial outcomes exist and are subject to selection bias (creators choose their sponsors).
 */
import { posteriorMean } from "../statistics";

export function mae(pred: number[], actual: number[]): number {
  if (pred.length !== actual.length || pred.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < pred.length; i++) s += Math.abs(pred[i]! - actual[i]!);
  return s / pred.length;
}

const EPS = 1e-12;

/** Mean binary log loss for probabilities vs 0/1 outcomes. */
export function logLoss(p: number[], y: number[]): number {
  if (p.length !== y.length || p.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const q = Math.min(1 - EPS, Math.max(EPS, p[i]!));
    s += -(y[i]! * Math.log(q) + (1 - y[i]!) * Math.log(1 - q));
  }
  return s / p.length;
}

/** Log loss for aggregated binomial counts: predicted rate p for k successes out of n trials. */
export function binomialLogLoss(rows: Array<{ p: number; k: number; n: number }>): number {
  let s = 0;
  let total = 0;
  for (const r of rows) {
    const q = Math.min(1 - EPS, Math.max(EPS, r.p));
    s += -(r.k * Math.log(q) + (r.n - r.k) * Math.log(1 - q));
    total += r.n;
  }
  return total ? s / total : NaN;
}

export function brier(p: number[], y: number[]): number {
  if (p.length !== y.length || p.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < p.length; i++) s += (p[i]! - y[i]!) ** 2;
  return s / p.length;
}

export function calibrationBins(p: number[], y: number[], bins = 10): Array<{ lo: number; hi: number; meanPred: number; observed: number; count: number }> {
  const out = Array.from({ length: bins }, (_, i) => ({ lo: i / bins, hi: (i + 1) / bins, sp: 0, sy: 0, count: 0 }));
  for (let i = 0; i < p.length; i++) {
    const b = Math.min(bins - 1, Math.floor(p[i]! * bins));
    out[b]!.sp += p[i]!;
    out[b]!.sy += y[i]!;
    out[b]!.count++;
  }
  return out.filter((b) => b.count > 0).map((b) => ({ lo: b.lo, hi: b.hi, meanPred: b.sp / b.count, observed: b.sy / b.count, count: b.count }));
}

/** Expected calibration error. */
export function ece(p: number[], y: number[], bins = 10): number {
  const cb = calibrationBins(p, y, bins);
  const n = p.length;
  return cb.reduce((s, b) => s + (b.count / n) * Math.abs(b.meanPred - b.observed), 0);
}

export function intervalCoverage(intervals: Array<[number, number]>, actual: number[]): number {
  if (intervals.length !== actual.length || actual.length === 0) return NaN;
  let c = 0;
  for (let i = 0; i < actual.length; i++) if (actual[i]! >= intervals[i]![0] && actual[i]! <= intervals[i]![1]) c++;
  return c / actual.length;
}

function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const r = new Array<number>(xs.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1]!.v === idx[i]!.v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k]!.i] = avg;
    i = j + 1;
  }
  return r;
}

export function spearman(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length < 2) return NaN;
  const ra = ranks(a);
  const rb = ranks(b);
  const n = a.length;
  const ma = ra.reduce((s, x) => s + x, 0) / n;
  const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i]! - ma) * (rb[i]! - mb);
    da += (ra[i]! - ma) ** 2;
    db += (rb[i]! - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : NaN;
}

/** Fraction of pairs whose predicted order matches the actual order (ties in actual skipped). */
export function pairwiseAccuracy(pred: number[], actual: number[]): number {
  let ok = 0;
  let total = 0;
  for (let i = 0; i < pred.length; i++)
    for (let j = i + 1; j < pred.length; j++) {
      if (actual[i] === actual[j]) continue;
      total++;
      if (Math.sign(pred[i]! - pred[j]!) === Math.sign(actual[i]! - actual[j]!)) ok++;
    }
  return total ? ok / total : NaN;
}

/** NDCG@k using actual values as graded relevance. */
export function ndcgAtK(pred: number[], actual: number[], k: number): number {
  const order = pred.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p).slice(0, k);
  const dcg = order.reduce((s, o, r) => s + actual[o.i]! / Math.log2(r + 2), 0);
  const ideal = [...actual].sort((a, b) => b - a).slice(0, k).reduce((s, v, r) => s + v / Math.log2(r + 2), 0);
  return ideal ? dcg / ideal : NaN;
}

/**
 * Leave-one-campaign-out back-test of the Beta-Binomial personalisation on a creator's own
 * mature campaigns for one funnel stage. Compares against the prior-only baseline.
 */
export function leaveOneOutBacktest(rows: Array<{ id: string; k: number; n: number }>, p0: number, m: number) {
  if (rows.length < 3) return null;
  const preds: Array<{ id: string; prior: number; posterior: number; observed: number; n: number; k: number }> = [];
  for (const r of rows) {
    const others = rows.filter((x) => x.id !== r.id);
    const k = others.reduce((s, x) => s + x.k, 0);
    const n = others.reduce((s, x) => s + x.n, 0);
    preds.push({ id: r.id, prior: p0, posterior: posteriorMean(p0, m, k, n), observed: r.n ? r.k / r.n : 0, n: r.n, k: r.k });
  }
  return {
    campaigns: preds,
    maePrior: mae(preds.map((p) => p.prior), preds.map((p) => p.observed)),
    maePosterior: mae(preds.map((p) => p.posterior), preds.map((p) => p.observed)),
    logLossPrior: binomialLogLoss(preds.map((p) => ({ p: p.prior, k: p.k, n: p.n }))),
    logLossPosterior: binomialLogLoss(preds.map((p) => ({ p: p.posterior, k: p.k, n: p.n }))),
  };
}
