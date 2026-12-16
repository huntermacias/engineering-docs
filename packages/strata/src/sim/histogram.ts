/**
 * Log-bucketed latency histogram. Values from 0.1 ms to ~10 min with about
 * 2.3% relative bucket width, so percentile estimates are accurate to within
 * that precision without storing individual samples.
 */
const MIN = 0.1;
const GROWTH = 1.023;
const LOG_G = Math.log(GROWTH);
export const HISTOGRAM_BINS = Math.ceil(Math.log(600_000 / MIN) / LOG_G) + 1;

export class Histogram {
  readonly counts = new Uint32Array(HISTOGRAM_BINS);
  count = 0;
  sum = 0;
  max = 0;

  record(value: number) {
    const v = Math.max(value, MIN);
    const bin = Math.min(HISTOGRAM_BINS - 1, Math.floor(Math.log(v / MIN) / LOG_G));
    this.counts[bin]!++;
    this.count++;
    this.sum += value;
    if (value > this.max) this.max = value;
  }

  merge(other: Histogram) {
    for (let i = 0; i < HISTOGRAM_BINS; i++) this.counts[i]! += other.counts[i]!;
    this.count += other.count;
    this.sum += other.sum;
    this.max = Math.max(this.max, other.max);
  }

  /** Returns the upper bound of the bin containing quantile q, or null when empty. */
  quantile(q: number): number | null {
    if (!this.count) return null;
    const target = Math.max(1, Math.ceil(q * this.count));
    let acc = 0;
    for (let i = 0; i < HISTOGRAM_BINS; i++) {
      acc += this.counts[i]!;
      if (acc >= target) return Math.min(MIN * Math.pow(GROWTH, i + 1), this.max);
    }
    return this.max;
  }

  mean(): number | null {
    return this.count ? this.sum / this.count : null;
  }
}
