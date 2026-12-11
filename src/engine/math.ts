import { WilsonInterval } from './types';

/**
 * Acklam's rational approximation for the inverse standard normal CDF (Excel NORM.S.INV).
 * Maximum relative error < 1.15e-9 across (0, 1).
 */
export function invNormalCDF(p: number): number {
  const clamped = Math.min(Math.max(p, 1e-15), 1 - 1e-15);

  const a = [
    -3.969683028665376e1,
    2.209460984245205e2,
    -2.759285104469687e2,
    1.38357751867269e2,
    -3.066479806614716e1,
    2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1,
    1.615858368580409e2,
    -1.556989798598866e2,
    6.680131188771972e1,
    -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3,
    -3.223964580411365e-1,
    -2.400758277161838,
    -2.549732539343734,
    4.374664141464968,
    2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3,
    3.224671290700398e-1,
    2.445134137142996,
    3.754408661907416,
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (clamped < pLow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }

  if (clamped <= pHigh) {
    const q = clamped - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }

  const q = Math.sqrt(-2 * Math.log(1 - clamped));
  return -(
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

/**
 * Lanczos approximation for ln(Gamma(z)) for exact log-binomial PMFs when n is large.
 */
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];

  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm1 = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (zm1 + i);
  }
  const t = zm1 + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Inverse Binomial CDF matching Excel CRITBINOM(n, p, alpha) / BINOM.INV(n, p, alpha).
 * Returns the smallest integer k in [0, n] such that P(X <= k) >= alpha.
 */
export function critbinom(n: number, p: number, alpha: number): number {
  const trials = Math.floor(n);
  if (trials <= 0) return 0;
  if (p <= 0) return 0;
  if (p >= 1) return trials;

  const target = Math.min(Math.max(alpha, 0), 1);
  if (target <= 0) return 0;
  if (target >= 1) return trials;

  const q = 1 - p;
  const logP0 = trials * Math.log(q);

  // Fast exact recurrence when P(X=0) doesn't underflow IEEE 754 float
  if (logP0 > -650) {
    let pk = Math.exp(logP0);
    let cdf = pk;
    if (cdf >= target) return 0;
    const odds = p / q;
    for (let k = 0; k < trials; k++) {
      pk *= ((trials - k) / (k + 1)) * odds;
      cdf += pk;
      if (cdf >= target) {
        return k + 1;
      }
    }
    return trials;
  }

  // Log-space safe path for extreme n or p close to 1
  const logFactN = logGamma(trials + 1);
  const logP = Math.log(p);
  const logQ = Math.log(q);
  let cdf = 0;
  for (let k = 0; k <= trials; k++) {
    const logPm =
      logFactN -
      logGamma(k + 1) -
      logGamma(trials - k + 1) +
      k * logP +
      (trials - k) * logQ;
    if (logPm > -745) {
      cdf += Math.exp(logPm);
      if (cdf >= target) {
        return k;
      }
    }
  }
  return trials;
}

/**
 * Excel PERCENTILE.INC(values, p) on an already-sorted ascending array.
 */
export function percentileIncSorted(sortedValues: Float64Array | number[], p: number): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  if (n === 1) return sortedValues[0];
  const clampedP = Math.min(Math.max(p, 0), 1);
  const idx = clampedP * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedValues[lo];
  const weight = idx - lo;
  return sortedValues[lo] * (1 - weight) + sortedValues[hi] * weight;
}

/**
 * Wilson score confidence interval for a binomial proportion k / N.
 */
export function wilsonInterval(
  successes: number,
  total: number,
  confidenceLevel: number,
  tolerance: number
): WilsonInterval {
  if (total <= 0) {
    return {
      lower: 0,
      upper: 0,
      center: 0,
      confidenceLevel,
      crossesTolerance: false,
    };
  }
  const pHat = successes / total;
  const z = invNormalCDF(1 - (1 - confidenceLevel) / 2);
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (pHat + z2 / (2 * total)) / denom;
  const halfWidth =
    (z * Math.sqrt((pHat * (1 - pHat)) / total + z2 / (4 * total * total))) / denom;
  const lower = Math.max(0, center - halfWidth);
  const upper = Math.min(1, center + halfWidth);

  return {
    lower,
    upper,
    center,
    confidenceLevel,
    crossesTolerance: lower <= tolerance && upper >= tolerance,
  };
}

/**
 * Deterministic coordinate-hashed uniform draw in (1e-12, 1 - 1e-12)
 * using SplitMix32 mixing so changing trial count or days preserves earlier coordinates.
 */
export function seededUniformDraw(
  seed: number,
  trialIndex: number,
  dayIndex: number,
  channel: number
): number {
  let h = (seed | 0) ^ Math.imul(trialIndex + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h ^= Math.imul(dayIndex + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  h ^= Math.imul(channel + 1, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 16;
  const uint32 = h >>> 0;
  // Open interval (0, 1) safe for NORM.S.INV & CRITBINOM
  return (uint32 + 0.5) / 4294967296;
}
