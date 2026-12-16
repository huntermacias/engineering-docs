const STEPS = [100, 200, 250, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000];

/** Picks a readable bucket width that yields at most ~240 buckets. */
export function chooseBucketMs(durationMs: number, maxBuckets = 240): number {
  for (const step of STEPS) if (durationMs / step <= maxBuckets) return step;
  return STEPS[STEPS.length - 1]!;
}

/**
 * A piecewise-constant quantity (queue length, in-flight count) sampled into
 * time buckets as a time-weighted average, a maximum and a final value.
 */
export class BucketedGauge {
  private value = 0;
  private lastT = 0;
  private readonly area: Float64Array;
  private readonly max: Float64Array;
  private readonly last: Float64Array;
  private totalArea = 0;

  constructor(private readonly bucketMs: number, private readonly n: number) {
    this.area = new Float64Array(n);
    this.max = new Float64Array(n);
    this.last = new Float64Array(n).fill(Number.NaN);
  }

  set(t: number, value: number) {
    this.advance(t);
    this.value = value;
    const b = Math.min(this.n - 1, Math.floor(t / this.bucketMs));
    if (value > this.max[b]!) this.max[b] = value;
    this.last[b] = value;
  }

  private advance(t: number) {
    if (t <= this.lastT) return;
    let from = this.lastT;
    while (from < t) {
      const b = Math.min(this.n - 1, Math.floor(from / this.bucketMs));
      const bucketEnd = b === this.n - 1 ? Number.POSITIVE_INFINITY : (b + 1) * this.bucketMs;
      const to = Math.min(t, bucketEnd);
      const a = this.value * (to - from);
      this.area[b]! += a;
      this.totalArea += a;
      if (this.value > this.max[b]!) this.max[b] = this.value;
      from = to;
    }
    this.lastT = t;
  }

  finish(t: number) {
    this.advance(t);
  }

  averages(): number[] {
    return Array.from(this.area, (a) => a / this.bucketMs);
  }

  maxima(): number[] {
    return Array.from(this.max);
  }

  /** Value at the end of each bucket, carrying the last known value forward. */
  lastValues(): number[] {
    const out: number[] = [];
    let carry = 0;
    for (let i = 0; i < this.n; i++) {
      const v = this.last[i]!;
      if (!Number.isNaN(v)) carry = v;
      out.push(carry);
    }
    return out;
  }

  overallAverage(endT: number): number {
    return endT > 0 ? this.totalArea / endT : 0;
  }
}
