import { describe, expect, it } from "vitest";
import { cacheScenarioSchema, generateTraffic, runCacheScenario, type CacheScenarioInput } from "../src/sim/models/cache";
import { createRng } from "../src/sim/rng";
import { lognormalFromQuantiles, zipf } from "../src/sim/distributions";
import { EventQueue } from "../src/sim/queue";
import { Simulator } from "../src/sim/engine";
import { Histogram } from "../src/sim/histogram";
import { simulateStampede, STAMPEDE_DEFAULTS } from "../src/sim/models/stampede";

const base: CacheScenarioInput = {
  model: "cache-expiration",
  seed: 42,
  durationS: 60,
  initialState: "warm-synchronized",
  traffic: { ratePerS: 1500, keys: 2000, distribution: "zipf", zipfExponent: 1.1 },
  cache: { capacity: 20000, ttlS: 20, coalescing: false },
  origin: { latencyMedianMs: 120, latencyP99Ms: 400, concurrency: 48, queueLimit: 96 },
  client: { timeoutMs: 400 },
};
const scenario = (patch: (s: CacheScenarioInput) => void = () => {}) => {
  const s = structuredClone(base);
  patch(s);
  return cacheScenarioSchema.parse(s);
};

describe("random numbers", () => {
  it("is reproducible for a seed and independent across streams", () => {
    const a = createRng(7), b = createRng(7), c = createRng(8);
    const seqA = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 5 }, () => c.next())).not.toEqual(seqA);
    expect(createRng(7).fork("x").next()).not.toEqual(createRng(7).fork("y").next());
  });

  it("produces uniform values in [0, 1)", () => {
    const r = createRng("u");
    let sum = 0;
    for (let i = 0; i < 100_000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 100_000).toBeCloseTo(0.5, 2);
  });

  it("samples Zipf ranks with the expected frequencies", () => {
    const z = zipf(100, 1);
    const r = createRng(1);
    const counts = new Array(100).fill(0);
    const n = 200_000;
    for (let i = 0; i < n; i++) counts[z.sample(r)]++;
    for (const k of [0, 1, 9, 49]) expect(counts[k] / n).toBeCloseTo(z.probability(k), 2);
  });

  it("matches log-normal quantiles", () => {
    const d = lognormalFromQuantiles(100, 400);
    const r = createRng(3);
    const xs = Array.from({ length: 100_000 }, () => d.sample(r)).sort((a, b) => a - b);
    expect(xs[50_000]! / 100).toBeCloseTo(1, 1);
    expect(xs[99_000]! / 400).toBeCloseTo(1, 1);
  });
});

describe("kernel", () => {
  it("orders simultaneous events by scheduling order", () => {
    const q = new EventQueue<string>();
    q.push(5, "b");
    q.push(1, "a");
    q.push(5, "c");
    q.push(3, "x");
    expect([q.pop()!.item, q.pop()!.item, q.pop()!.item, q.pop()!.item]).toEqual(["a", "x", "b", "c"]);
  });

  it("stops at the event budget instead of running forever", () => {
    const sim = new Simulator<number>({ maxEvents: 1000, endTime: Number.POSITIVE_INFINITY });
    sim.schedule(0, 0);
    // A model bug that reschedules itself endlessly must still terminate.
    expect(sim.run((e, s) => s.schedule(0, e + 1))).toBe("event-budget");
    expect(sim.processed).toBe(1000);
  });

  it("estimates percentiles within bucket precision", () => {
    const h = new Histogram();
    for (let i = 1; i <= 10_000; i++) h.record(i / 10);
    expect(h.quantile(0.5)! / 500).toBeGreaterThan(0.97);
    expect(h.quantile(0.5)! / 500).toBeLessThan(1.03);
    expect(h.quantile(0.99)! / 990).toBeCloseTo(1, 1);
  });
});

describe("cache model", () => {
  it("reproduces identical results for the same seed", () => {
    const a = runCacheScenario(scenario());
    const b = runCacheScenario(scenario());
    expect(a.summary).toEqual(b.summary);
    expect(a.series).toEqual(b.series);
    const c = runCacheScenario(scenario((s) => (s.seed = 43)));
    expect(c.summary.arrivals).not.toEqual(a.summary.arrivals);
  });

  it("generates the configured arrival rate", () => {
    const t = generateTraffic(scenario());
    const expected = 1500 * 60;
    expect(Math.abs(t.times.length - expected)).toBeLessThan(4 * Math.sqrt(expected));
  });

  it("keeps the accounting invariants", () => {
    for (const coalescing of [false, true]) {
      const r = runCacheScenario(scenario((s) => (s.cache.coalescing = coalescing)));
      const s = r.summary;
      expect(s.hits + s.staleHits + s.misses).toBe(s.arrivals);
      expect(s.succeeded + s.errors + s.timeouts + s.pendingAtEnd).toBe(s.arrivals);
      expect(s.peakOriginInFlight).toBeLessThanOrEqual(48);
      expect(s.peakOriginQueue).toBeLessThanOrEqual(96);
      expect(r.series.arrivals.reduce((a, b) => a + b, 0)).toBe(s.arrivals);
    }
  });

  it("never fetches a key twice at once when coalescing", () => {
    const r = runCacheScenario(scenario((s) => (s.cache.coalescing = true)));
    expect(r.summary.duplicateFetches).toBe(0);
    expect(r.summary.peakKeyConcurrency).toBe(1);
    const unprotected = runCacheScenario(scenario());
    expect(unprotected.summary.duplicateFetches).toBeGreaterThan(100);
  });

  it("serves only hits when everything fits and nothing expires", () => {
    const r = runCacheScenario(scenario((s) => (s.cache.ttlS = 3600)));
    expect(r.summary.misses).toBe(0);
    expect(r.summary.fetches).toBe(0);
    expect(r.summary.hitRatio).toBe(1);
  });

  it("fetches each key exactly once from a cold cache with coalescing and no expiry", () => {
    const s = scenario((x) => {
      x.initialState = "cold";
      x.cache.ttlS = 3600;
      x.cache.coalescing = true;
      x.origin.concurrency = 10_000;
      x.origin.queueLimit = 0;
      x.client.timeoutMs = 60_000;
    });
    const traffic = generateTraffic(s);
    const distinct = new Set(traffic.keys).size;
    const r = runCacheScenario(s, { traffic });
    expect(r.summary.fetches).toBe(distinct);
    expect(r.summary.errors).toBe(0);
  });

  it("satisfies Little's Law at the origin", () => {
    const r = runCacheScenario(scenario((s) => (s.cache.ttlJitterPct = 10)));
    const { meanInFlight, predicted } = r.summary.littlesLaw;
    expect(Math.abs(meanInFlight - predicted) / meanInFlight).toBeLessThan(0.03);
  });

  it("matches the M/D/1 queueing formula when every request misses", () => {
    // Capacity 1 over 100k uniform keys: practically every request misses and
    // goes to a single-worker origin with constant service time D.
    const lambda = 40; // per second
    const D = 0.015; // seconds
    const s = scenario((x) => {
      x.durationS = 600;
      x.initialState = "cold";
      x.traffic = { ratePerS: lambda, keys: 100_000, distribution: "uniform", zipfExponent: 0 };
      x.cache = { capacity: 1, ttlS: 0.1, coalescing: false };
      x.origin = { latencyMedianMs: D * 1000, latencyP99Ms: D * 1000, concurrency: 1, queueLimit: 100_000 };
      x.cache.hitLatencyMs = 0;
      x.client.timeoutMs = 120_000;
    });
    const r = runCacheScenario(s);
    const rho = lambda * D;
    const expectedMs = (D + rho / (2 * (1 / D) * (1 - rho))) * 1000;
    expect(r.summary.misses / r.summary.arrivals).toBeGreaterThan(0.999);
    expect(Math.abs(r.summary.latency.mean! - expectedMs) / expectedMs).toBeLessThan(0.05);
  });

  it("removes refill waits with stale-while-revalidate", () => {
    const r = runCacheScenario(scenario((s) => {
      s.cache.coalescing = true;
      s.cache.staleWhileRevalidateS = 10;
    }));
    const without = runCacheScenario(scenario((s) => (s.cache.coalescing = true)));
    expect(r.summary.staleHits).toBeGreaterThan(0);
    expect(r.summary.misses).toBeLessThan(without.summary.misses / 4);
    expect(r.summary.latency.p99!).toBeLessThan(without.summary.latency.p99!);
  });

  it("rejects configurations beyond the request budget with an actionable message", () => {
    const result = cacheScenarioSchema.safeParse({ ...base, durationS: 900, traffic: { ...base.traffic, ratePerS: 5000 } });
    expect(result.success).toBe(false);
    expect(result.error!.issues[0]!.message).toMatch(/limit is 1,500,000/);
  });

  it("rejects inconsistent latency parameters", () => {
    const result = cacheScenarioSchema.safeParse({ ...base, origin: { ...base.origin, latencyP99Ms: 10 } });
    expect(result.success).toBe(false);
  });

  it("handles extreme but valid parameters without hanging", () => {
    const r = runCacheScenario(scenario((s) => {
      s.durationS = 30;
      s.traffic.ratePerS = 5000;
      s.traffic.keys = 1;
      s.cache.capacity = 1;
      s.cache.ttlS = 0.1;
      s.origin.concurrency = 1;
      s.origin.queueLimit = 0;
      s.origin.failureRate = 1;
    }), { maxEvents: 2_000_000 });
    expect(["completed", "event-budget"]).toContain(r.stop);
    expect(r.summary.succeeded).toBeGreaterThan(0); // hits never happen with failure=1, but warm start serves until first expiry
  });
});

describe("stampede model", () => {
  const run = (p: Partial<import("../src/sim/models/stampede").StampedeParams>) => simulateStampede({ ...STAMPEDE_DEFAULTS, ...p });

  it("sequential requests after a cold start make one query", () => {
    const r = run({ pattern: "sequential", requests: 10 });
    expect(r.queries).toBe(1);
    expect(r.hits).toBe(9);
  });
  it("without coordination, a burst inside the load window queries once per request", () => {
    expect(run({ delayMs: 500 }).queries).toBe(100);
  });
  it("a shorter load window lets later arrivals hit", () => {
    const r = run({ delayMs: 0 });
    expect(r.queries).toBeLessThan(100);
    expect(r.queries + r.hits).toBe(100);
  });
  it("single flight costs one query per replica", () => {
    expect(run({ strategy: "single-flight" }).queries).toBe(1);
    expect(run({ strategy: "single-flight", replicas: 3 }).queries).toBe(3);
  });
  it("a distributed lock costs one query across replicas while the lock outlives the load", () => {
    expect(run({ strategy: "distributed-lock", replicas: 3, lockTtlMs: 2000 }).queries).toBe(1);
  });
  it("stale-while-revalidate answers from the stale copy and refreshes once in the background", () => {
    const r = run({ strategy: "stale-while-revalidate", cacheState: "expired" });
    expect(r.stale).toBe(100);
    expect(r.backgroundQueries).toBe(1);
    expect(r.p95).toBeLessThan(50);
  });
  it("a warm key makes no queries", () => {
    expect(run({ cacheState: "warm" }).queries).toBe(0);
  });
  it("pool timeouts appear only when the delay holds a connection", () => {
    expect(run({}).errors).toBe(0);
    expect(run({ delayHoldsConnection: true }).errors).toBeGreaterThan(0);
  });
  it("is deterministic for a seed", () => {
    expect(run({ seed: 3, delayMs: 0 })).toEqual(run({ seed: 3, delayMs: 0 }));
  });
});
