import type { Rng } from "./rng";

/** Exponential inter-arrival time with the given rate (events per unit time). */
export function exponential(rng: Rng, rate: number): number {
  return -Math.log(1 - rng.next()) / rate;
}

/** Standard normal via Box–Muller (one value per call; simplicity over speed). */
export function normal(rng: Rng): number {
  const u = 1 - rng.next();
  const v = rng.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Log-normal distribution parameterised by its median and 99th percentile,
 * which is how engineers usually describe latency.
 */
export function lognormalFromQuantiles(median: number, p99: number) {
  if (!(median > 0) || !(p99 >= median)) throw new Error("log-normal requires 0 < median <= p99");
  const mu = Math.log(median);
  const sigma = p99 === median ? 0 : (Math.log(p99) - mu) / 2.3263478740408408;
  return {
    mu,
    sigma,
    sample: (rng: Rng) => Math.exp(mu + sigma * normal(rng)),
    mean: Math.exp(mu + (sigma * sigma) / 2),
  };
}

/**
 * Zipf sampler over ranks 1..n with exponent s (s = 0 is uniform). Uses a
 * precomputed cumulative table and binary search: O(n) memory, O(log n) draw.
 */
export function zipf(n: number, s: number) {
  const cdf = new Float64Array(n);
  let sum = 0;
  for (let k = 1; k <= n; k++) {
    sum += 1 / Math.pow(k, s);
    cdf[k - 1] = sum;
  }
  for (let i = 0; i < n; i++) cdf[i]! /= sum;
  return {
    /** Returns a zero-based rank; rank 0 is the most popular key. */
    sample(rng: Rng) {
      const u = rng.next();
      let lo = 0;
      let hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (cdf[mid]! < u) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    },
    probability(rank: number) {
      return rank === 0 ? cdf[0]! : cdf[rank]! - cdf[rank - 1]!;
    },
  };
}
