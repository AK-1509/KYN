/**
 * Statistical primitives used by the forecasting engine.
 * Pure functions, no dependencies, deterministic given a seed.
 */

/* ---------------- Seeded PRNG ---------------- */

/** mulberry32 — small, fast, reproducible 32-bit PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic string → 32-bit seed (FNV-1a). */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/* ---------------- Descriptive statistics ---------------- */

export function mean(xs: number[]): number {
  if (xs.length === 0) return NaN;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Empirical quantile with linear interpolation (type 7, same as numpy default). */
export function quantile(xs: number[], q: number): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const lv = s[lo]!;
  const hv = s[hi]!;
  return lv + (hv - lv) * (pos - lo);
}

export function median(xs: number[]): number {
  return quantile(xs, 0.5);
}

/** Percentile bootstrap of a statistic. Returns [lo, hi] for the given level. */
export function bootstrapInterval(
  xs: number[],
  stat: (sample: number[]) => number,
  opts: { iterations?: number; level?: number; seed?: number } = {},
): [number, number] {
  const iterations = opts.iterations ?? 2000;
  const level = opts.level ?? 0.8;
  const rand = mulberry32(opts.seed ?? 42);
  const stats: number[] = [];
  const n = xs.length;
  const sample = new Array<number>(n);
  for (let i = 0; i < iterations; i++) {
    for (let j = 0; j < n; j++) sample[j] = xs[Math.floor(rand() * n)]!;
    stats.push(stat(sample));
  }
  const a = (1 - level) / 2;
  return [quantile(stats, a), quantile(stats, 1 - a)];
}

/* ---------------- Beta-Binomial personalisation (spec §10) ---------------- */

export interface BetaPrior {
  alpha: number;
  beta: number;
}

/** α₀ = m·p₀, β₀ = m·(1−p₀). */
export function betaPriorFromRate(p0: number, m: number): BetaPrior {
  if (!(p0 > 0 && p0 < 1)) throw new RangeError(`prior rate must be in (0,1), got ${p0}`);
  if (!(m > 0)) throw new RangeError(`prior strength must be > 0, got ${m}`);
  return { alpha: m * p0, beta: m * (1 - p0) };
}

/** Posterior expected rate (m·p₀ + k) / (m + n). */
export function posteriorMean(p0: number, m: number, k: number, n: number): number {
  if (k < 0 || n < 0 || k > n) throw new RangeError(`invalid counts k=${k} n=${n}`);
  return (m * p0 + k) / (m + n);
}

export function posteriorParams(p0: number, m: number, k: number, n: number): BetaPrior {
  const prior = betaPriorFromRate(p0, m);
  if (k < 0 || n < 0 || k > n) throw new RangeError(`invalid counts k=${k} n=${n}`);
  return { alpha: prior.alpha + k, beta: prior.beta + (n - k) };
}

/** Credibility weight of observed data: n / (m + n). */
export function dataWeight(m: number, n: number): number {
  return n / (m + n);
}

/* ---------------- Special functions ---------------- */

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

export function logGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < LANCZOS.length; i++) x += LANCZOS[i]! / (z + i + 1);
  const t = z + LANCZOS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 300;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularised incomplete beta function I_x(a, b) — the Beta CDF. */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Beta quantile by bisection (robust; ~60 iterations gives 1e-15 precision). */
export function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/* ---------------- Random variates (for Monte Carlo) ---------------- */

export function normalSample(rand: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Marsaglia–Tsang gamma sampler. */
export function gammaSample(shape: number, rand: () => number): number {
  if (shape < 1) {
    const u = rand();
    return gammaSample(1 + shape, rand) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = normalSample(rand);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rand();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export function betaSample(a: number, b: number, rand: () => number): number {
  const x = gammaSample(a, rand);
  const y = gammaSample(b, rand);
  return x / (x + y);
}

/** Binomial draw; exact for small n, normal approximation for large n·p·(1-p). */
export function binomialSample(n: number, p: number, rand: () => number): number {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  const variance = n * p * (1 - p);
  if (n < 200) {
    let k = 0;
    for (let i = 0; i < n; i++) if (rand() < p) k++;
    return k;
  }
  if (variance < 9) {
    // Poisson approximation via inversion
    const lambda = n * p;
    const L = Math.exp(-lambda);
    let k = 0;
    let prob = 1;
    do {
      k++;
      prob *= rand();
    } while (prob > L);
    return Math.min(n, k - 1);
  }
  const draw = Math.round(n * p + Math.sqrt(variance) * normalSample(rand));
  return Math.max(0, Math.min(n, draw));
}

export function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}
