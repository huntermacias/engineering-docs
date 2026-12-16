import { z } from "zod";
import { exponential, lognormalFromQuantiles, zipf } from "../distributions";
import { Simulator, type StopReason } from "../engine";
import { Histogram } from "../histogram";
import { createRng } from "../rng";
import { BucketedGauge, chooseBucketMs } from "../series";

/* ------------------------------------------------------------------------ */
/* Scenario contract                                                          */
/* ------------------------------------------------------------------------ */

export const MAX_ARRIVALS = 1_500_000;

export const cacheScenarioSchema = z
  .object({
    model: z.literal("cache-expiration"),
    version: z.literal(1).default(1),
    title: z.string().optional(),
    description: z.string().optional(),
    seed: z.union([z.number().int(), z.string().min(1)]).default(1),
    durationS: z.number().min(5).max(900),
    initialState: z.enum(["cold", "warm-synchronized", "warm-staggered"]).default("warm-synchronized"),
    traffic: z
      .object({
        ratePerS: z.number().min(0.1).max(5000),
        keys: z.number().int().min(1).max(100_000),
        distribution: z.enum(["zipf", "uniform"]).default("zipf"),
        zipfExponent: z.number().min(0).max(2.5).default(1),
        burst: z
          .object({ atS: z.number().min(0), durationS: z.number().positive(), multiplier: z.number().min(1).max(20) })
          .strict()
          .optional(),
      })
      .strict(),
    cache: z
      .object({
        capacity: z.number().int().min(1).max(1_000_000),
        ttlS: z.number().min(0.1).max(86_400),
        ttlJitterPct: z.number().min(0).max(50).default(0),
        coalescing: z.boolean().default(false),
        staleWhileRevalidateS: z.number().min(0).max(3600).default(0),
        refreshAheadPct: z.number().min(0).max(90).default(0),
        hitLatencyMs: z.number().min(0).max(50).default(1),
      })
      .strict(),
    origin: z
      .object({
        latencyMedianMs: z.number().min(0.1).max(60_000),
        latencyP99Ms: z.number().min(0.1).max(120_000),
        concurrency: z.number().int().min(1).max(10_000),
        queueLimit: z.number().int().min(0).max(100_000),
        failureRate: z.number().min(0).max(1).default(0),
      })
      .strict(),
    client: z.object({ timeoutMs: z.number().min(1).max(120_000) }).strict(),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.origin.latencyP99Ms < s.origin.latencyMedianMs) {
      ctx.addIssue({ code: "custom", path: ["origin", "latencyP99Ms"], message: "p99 latency must be at least the median latency" });
    }
    const burstExtra = s.traffic.burst ? s.traffic.burst.durationS * (s.traffic.burst.multiplier - 1) : 0;
    const expected = s.traffic.ratePerS * (s.durationS + burstExtra);
    if (expected > MAX_ARRIVALS) {
      ctx.addIssue({
        code: "custom",
        path: ["traffic", "ratePerS"],
        message: `this scenario generates about ${Math.round(expected).toLocaleString("en-US")} requests; the limit is ${MAX_ARRIVALS.toLocaleString("en-US")}. Reduce the rate or the duration.`,
      });
    }
    if (s.traffic.burst && s.traffic.burst.atS >= s.durationS) {
      ctx.addIssue({ code: "custom", path: ["traffic", "burst", "atS"], message: "the burst starts after the simulation ends" });
    }
  });

export type CacheScenarioInput = z.input<typeof cacheScenarioSchema>;
export type CacheScenario = z.output<typeof cacheScenarioSchema>;

/** Model documentation rendered next to every run. Kept beside the code it describes. */
export const cacheModelInfo = {
  id: "cache-expiration",
  name: "Cache expiration and refill",
  approach: "Discrete-event simulation with a virtual millisecond clock and seeded randomness.",
  assumptions: [
    "Requests arrive as a Poisson process; an optional burst multiplies the rate for a fixed window.",
    "Keys are drawn independently from a Zipf or uniform popularity distribution. Popularity does not change over time.",
    "The cache is a single node with LRU eviction by entry count. Entry size, memory and network between client and cache are not modelled.",
    "The origin is a pool of identical workers (an M/G/c queue): each fetch holds one worker for a log-normally distributed service time. Load does not slow individual fetches; congestion appears only as queueing.",
    "A fetch that fails is not cached. Failures are independent with a fixed probability.",
    "A client that times out gives up, but its origin fetch keeps running and still fills the cache.",
    "Refresh-ahead and stale-while-revalidate refreshes run in the background and never block a client.",
  ],
  limitations: [
    "No network partitions, retries, or client-side backoff. Retry amplification is a separate model.",
    "No negative caching, write paths, or invalidation messages.",
    "Results describe this model, not a production system. Use them to reason about mechanisms and relative effects, not to predict absolute latency.",
  ],
  invariants: [
    "Every request is classified exactly once: hit + stale hit + miss = arrivals.",
    "Every request ends exactly once: succeeded + failed + timed out + still pending = arrivals.",
    "In-flight origin fetches never exceed the concurrency limit, and the origin queue never exceeds its limit.",
    "With request coalescing enabled, no key ever has two concurrent fetches (duplicate fetches = 0).",
    "Little's Law holds for the origin: mean in-flight fetches ≈ fetch throughput × mean fetch time.",
    "The same scenario and seed always produce identical results.",
  ],
} as const;

/* ------------------------------------------------------------------------ */
/* Traffic                                                                    */
/* ------------------------------------------------------------------------ */

export interface Traffic {
  times: Float64Array;
  keys: Int32Array;
}

/**
 * Generates the request trace up front from the scenario seed. Comparisons run
 * two configurations against the very same trace, so differences in results
 * come from the configuration rather than from sampling noise.
 */
export function generateTraffic(s: CacheScenario): Traffic {
  const rng = createRng(s.seed).fork("traffic");
  const keyDist = zipf(s.traffic.keys, s.traffic.distribution === "uniform" ? 0 : s.traffic.zipfExponent);
  const end = s.durationS * 1000;
  const burst = s.traffic.burst;
  const rateAt = (t: number) => {
    const base = s.traffic.ratePerS / 1000;
    if (burst && t >= burst.atS * 1000 && t < (burst.atS + burst.durationS) * 1000) return base * burst.multiplier;
    return base;
  };
  const boundaries = burst ? [burst.atS * 1000, (burst.atS + burst.durationS) * 1000] : [];
  const times: number[] = [];
  const keys: number[] = [];
  let t = 0;
  while (t < end) {
    const rate = rateAt(t);
    const gap = exponential(rng, rate);
    const nextBoundary = boundaries.find((b) => b > t);
    if (nextBoundary !== undefined && t + gap >= nextBoundary) {
      // The process is memoryless, so restarting at a rate change is exact.
      t = nextBoundary;
      continue;
    }
    t += gap;
    if (t >= end) break;
    times.push(t);
    keys.push(keyDist.sample(rng));
    if (times.length > MAX_ARRIVALS) throw new Error("arrival budget exceeded");
  }
  return { times: Float64Array.from(times), keys: Int32Array.from(keys) };
}

/* ------------------------------------------------------------------------ */
/* Results                                                                    */
/* ------------------------------------------------------------------------ */

export type KeyState = "empty" | "fresh" | "stale" | "expired";

export interface KeyTimeline {
  key: number;
  /** Share of all requests that target this key. */
  share: number;
  /** State changes as [time ms, state]. */
  states: [number, KeyState][];
  /** Intervals during which at least one fetch was in flight: [start, end, peak concurrent fetches]. */
  fetches: [number, number, number][];
}

export interface Episode {
  key: number;
  start: number;
  end: number | null;
  requests: number;
  fetches: number;
  coalesced: number;
  failed: number;
}

export interface LogEntry {
  t: number;
  kind: "expire" | "episode" | "reject" | "timeout" | "failure" | "burst";
  key?: number;
  text: string;
}

export interface CacheSeries {
  bucketMs: number;
  /** Bucket start times in seconds. */
  t: number[];
  arrivals: number[];
  hits: number[];
  staleHits: number[];
  misses: number[];
  coalesced: number[];
  fetches: number[];
  duplicateFetches: number[];
  expirations: number[];
  succeeded: number[];
  errors: number[];
  timeouts: number[];
  rejected: number[];
  originInFlightAvg: number[];
  originInFlightMax: number[];
  originQueueMax: number[];
  waitingClientsMax: number[];
  cacheEntries: number[];
  /** Latency of successful client requests, ms. null where no request completed. */
  p50: (number | null)[];
  p95: (number | null)[];
  p99: (number | null)[];
}

export interface CacheSummary {
  arrivals: number;
  hits: number;
  staleHits: number;
  misses: number;
  coalesced: number;
  succeeded: number;
  errors: number;
  timeouts: number;
  pendingAtEnd: number;
  fetches: number;
  backgroundFetches: number;
  duplicateFetches: number;
  rejectedFetches: number;
  failedFetches: number;
  expirations: number;
  hitRatio: number;
  errorRate: number;
  latency: { p50: number | null; p95: number | null; p99: number | null; mean: number | null; max: number };
  peakOriginInFlight: number;
  peakOriginQueue: number;
  peakKeyConcurrency: number;
  littlesLaw: { meanInFlight: number; throughputPerMs: number; meanFetchMs: number; predicted: number };
}

export interface CacheResult {
  scenario: CacheScenario;
  stop: StopReason;
  eventsProcessed: number;
  wallMs: number;
  series: CacheSeries;
  summary: CacheSummary;
  keys: KeyTimeline[];
  episodes: Episode[];
  log: LogEntry[];
  logTruncated: boolean;
}

/* ------------------------------------------------------------------------ */
/* Model                                                                      */
/* ------------------------------------------------------------------------ */

type Ev =
  | { type: "arrival"; i: number }
  | { type: "fetch-done"; fetch: Fetch }
  | { type: "timeout"; req: number }
  | { type: "expire"; key: number; version: number };

interface Fetch {
  key: number;
  waiters: number[];
  background: boolean;
  start: number;
  ok: boolean;
}

interface Entry {
  writtenAt: number;
  expiresAt: number;
  version: number;
}

const TRACKED_KEYS = 12;
const MAX_LOG = 1500;

export interface RunOptions {
  /** Called periodically; return true to stop early. */
  shouldAbort?: () => boolean;
  /** Reuse a pre-generated trace (for comparisons). */
  traffic?: Traffic;
  maxEvents?: number;
}

export function runCacheScenario(input: CacheScenario, options: RunOptions = {}): CacheResult {
  const started = typeof performance !== "undefined" ? performance.now() : Date.now();
  const s = input;
  const traffic = options.traffic ?? generateTraffic(s);
  const endTime = s.durationS * 1000;
  const sim = new Simulator<Ev>({ maxEvents: options.maxEvents ?? 8_000_000, endTime });
  const rng = createRng(s.seed);
  const latencyRng = rng.fork("origin-latency");
  const failureRng = rng.fork("origin-failure");
  const jitterRng = rng.fork("ttl-jitter");
  const originLatency = lognormalFromQuantiles(s.origin.latencyMedianMs, s.origin.latencyP99Ms);
  const keyPopularity = zipf(s.traffic.keys, s.traffic.distribution === "uniform" ? 0 : s.traffic.zipfExponent);

  const bucketMs = chooseBucketMs(endTime);
  const nBuckets = Math.ceil(endTime / bucketMs);
  const zeros = () => new Array<number>(nBuckets).fill(0);
  const bucket = (t: number) => Math.min(nBuckets - 1, Math.floor(t / bucketMs));

  const series: CacheSeries = {
    bucketMs,
    t: Array.from({ length: nBuckets }, (_, i) => (i * bucketMs) / 1000),
    arrivals: zeros(), hits: zeros(), staleHits: zeros(), misses: zeros(), coalesced: zeros(), fetches: zeros(),
    duplicateFetches: zeros(), expirations: zeros(), succeeded: zeros(), errors: zeros(), timeouts: zeros(), rejected: zeros(),
    originInFlightAvg: [], originInFlightMax: [], originQueueMax: [], waitingClientsMax: [], cacheEntries: [],
    p50: [], p95: [], p99: [],
  };
  const latencyByBucket = Array.from({ length: nBuckets }, () => new Histogram());
  const latencyAll = new Histogram();
  const inFlightGauge = new BucketedGauge(bucketMs, nBuckets);
  const queueGauge = new BucketedGauge(bucketMs, nBuckets);
  const waitingGauge = new BucketedGauge(bucketMs, nBuckets);
  const entriesGauge = new BucketedGauge(bucketMs, nBuckets);

  // Cache: Map preserves insertion order, which gives O(1) LRU by re-inserting on access.
  const cache = new Map<number, Entry>();
  let version = 0;
  const inflightByKey = new Map<number, Fetch[]>();
  let originActive = 0;
  const originQueue: Fetch[] = [];
  let originQueueHead = 0;
  const originQueueLength = () => originQueue.length - originQueueHead;

  // Per-request state: 0 pending, 1 succeeded, 2 failed, 3 timed out.
  const reqState = new Uint8Array(traffic.times.length);
  let waitingClients = 0;

  const sum = {
    arrivals: 0, hits: 0, staleHits: 0, misses: 0, coalesced: 0, succeeded: 0, errors: 0, timeouts: 0,
    fetches: 0, backgroundFetches: 0, duplicateFetches: 0, rejectedFetches: 0, failedFetches: 0, expirations: 0,
    peakOriginInFlight: 0, peakOriginQueue: 0, peakKeyConcurrency: 0, fetchTimeTotal: 0, fetchesCompleted: 0,
  };

  // Observability for the most popular keys.
  const tracked = new Map<number, KeyTimeline>();
  for (let k = 0; k < Math.min(TRACKED_KEYS, s.traffic.keys); k++) {
    tracked.set(k, { key: k, share: keyPopularity.probability(k), states: [[0, "empty"]], fetches: [] });
  }
  const openFetchInterval = new Map<number, [number, number, number]>();
  const setKeyState = (key: number, t: number, state: KeyState) => {
    const tl = tracked.get(key);
    if (!tl) return;
    const last = tl.states[tl.states.length - 1];
    if (last && last[1] === state) return;
    if (tl.states.length < 4000) tl.states.push([t, state]);
  };

  const episodes = new Map<number, Episode>();
  const finishedEpisodes: Episode[] = [];
  const log: LogEntry[] = [];
  let logTruncated = false;
  const lastLogBucket = { reject: -1, timeout: -1, failure: -1 };
  const addLog = (e: LogEntry) => {
    if (log.length < MAX_LOG) log.push(e);
    else logTruncated = true;
  };
  if (s.traffic.burst) {
    addLog({ t: s.traffic.burst.atS * 1000, kind: "burst", text: `Traffic burst begins: ${s.traffic.burst.multiplier}× the base rate for ${s.traffic.burst.durationS}s.` });
  }

  const writeEntry = (key: number, t: number) => {
    const jitter = s.cache.ttlJitterPct ? 1 + ((jitterRng.next() * 2 - 1) * s.cache.ttlJitterPct) / 100 : 1;
    const ttl = s.cache.ttlS * 1000 * jitter;
    const v = ++version;
    cache.delete(key);
    cache.set(key, { writtenAt: t, expiresAt: t + ttl, version: v });
    if (t + ttl <= endTime) sim.scheduleAt(t + ttl, { type: "expire", key, version: v });
    while (cache.size > s.cache.capacity) {
      const oldest = cache.keys().next().value as number;
      cache.delete(oldest);
      setKeyState(oldest, t, "empty");
    }
    entriesGauge.set(t, cache.size);
    setKeyState(key, t, "fresh");
  };

  // Initial cache state.
  if (s.initialState !== "cold") {
    const n = Math.min(s.cache.capacity, s.traffic.keys);
    for (let k = n - 1; k >= 0; k--) {
      const offset = s.initialState === "warm-staggered" ? -jitterRng.next() * s.cache.ttlS * 1000 : 0;
      const jitter = s.cache.ttlJitterPct ? 1 + ((jitterRng.next() * 2 - 1) * s.cache.ttlJitterPct) / 100 : 1;
      const expiresAt = offset + s.cache.ttlS * 1000 * jitter;
      const v = ++version;
      cache.set(k, { writtenAt: offset, expiresAt, version: v });
      if (expiresAt <= endTime) sim.scheduleAt(Math.max(0, expiresAt), { type: "expire", key: k, version: v });
      setKeyState(k, 0, "fresh");
    }
    entriesGauge.set(0, cache.size);
  }

  const complete = (req: number, t: number, ok: boolean) => {
    if (reqState[req] !== 0) return;
    reqState[req] = ok ? 1 : 2;
    const b = bucket(t);
    if (ok) {
      const latency = t - traffic.times[req]!;
      latencyByBucket[b]!.record(latency);
      latencyAll.record(latency);
      series.succeeded[b]!++;
      sum.succeeded++;
    } else {
      series.errors[b]!++;
      sum.errors++;
    }
  };

  const startOrQueue = (f: Fetch, t: number) => {
    if (originActive < s.origin.concurrency) {
      originActive++;
      sum.peakOriginInFlight = Math.max(sum.peakOriginInFlight, originActive);
      inFlightGauge.set(t, originActive);
      f.start = t;
      f.ok = failureRng.next() >= s.origin.failureRate;
      sim.schedule(originLatency.sample(latencyRng), { type: "fetch-done", fetch: f });
      return true;
    }
    if (originQueueLength() < s.origin.queueLimit) {
      originQueue.push(f);
      sum.peakOriginQueue = Math.max(sum.peakOriginQueue, originQueueLength());
      queueGauge.set(t, originQueueLength());
      return true;
    }
    return false;
  };

  const beginFetch = (key: number, t: number, waiter: number | null) => {
    const list = inflightByKey.get(key) ?? [];
    const f: Fetch = { key, waiters: waiter === null ? [] : [waiter], background: waiter === null, start: t, ok: true };
    sum.fetches++;
    series.fetches[bucket(t)]!++;
    if (f.background) sum.backgroundFetches++;
    if (list.length > 0) {
      sum.duplicateFetches++;
      series.duplicateFetches[bucket(t)]!++;
    }
    const ep = episodes.get(key);
    if (ep) ep.fetches++;
    if (!startOrQueue(f, t)) {
      sum.rejectedFetches++;
      series.rejected[bucket(t)]!++;
      const b = bucket(t);
      if (lastLogBucket.reject !== b) {
        lastLogBucket.reject = b;
        addLog({ t, kind: "reject", key, text: `Origin queue full (${s.origin.queueLimit} waiting, ${s.origin.concurrency} in flight). Fetch for key ${key} rejected.` });
      }
      for (const w of f.waiters) {
        complete(w, t, false);
        waitingClients--;
      }
      waitingGauge.set(t, waitingClients);
      return;
    }
    list.push(f);
    inflightByKey.set(key, list);
    sum.peakKeyConcurrency = Math.max(sum.peakKeyConcurrency, list.length);
    const tl = tracked.get(key);
    if (tl) {
      const open = openFetchInterval.get(key);
      if (open) open[2] = Math.max(open[2], list.length);
      else openFetchInterval.set(key, [t, t, list.length]);
    }
  };

  const handle = (ev: Ev, sim: Simulator<Ev>) => {
    const t = sim.now;
    switch (ev.type) {
      case "arrival": {
        const key = traffic.keys[ev.i]!;
        const b = bucket(t);
        sum.arrivals++;
        series.arrivals[b]!++;
        if (ev.i + 1 < traffic.times.length) sim.scheduleAt(traffic.times[ev.i + 1]!, { type: "arrival", i: ev.i + 1 });
        const entry = cache.get(key);
        const inflight = (inflightByKey.get(key)?.length ?? 0) > 0;

        if (entry && t < entry.expiresAt) {
          sum.hits++;
          series.hits[b]!++;
          cache.delete(key);
          cache.set(key, entry);
          complete(ev.i, t + s.cache.hitLatencyMs, true);
          const ttl = entry.expiresAt - entry.writtenAt;
          if (s.cache.refreshAheadPct > 0 && !inflight && t >= entry.expiresAt - (ttl * s.cache.refreshAheadPct) / 100) {
            beginFetch(key, t, null);
          }
          return;
        }
        if (entry && t < entry.expiresAt + s.cache.staleWhileRevalidateS * 1000) {
          sum.staleHits++;
          series.staleHits[b]!++;
          cache.delete(key);
          cache.set(key, entry);
          complete(ev.i, t + s.cache.hitLatencyMs, true);
          if (!inflight) beginFetch(key, t, null);
          return;
        }

        sum.misses++;
        series.misses[b]!++;
        let ep = episodes.get(key);
        if (!ep) {
          ep = { key, start: t, end: null, requests: 0, fetches: 0, coalesced: 0, failed: 0 };
          episodes.set(key, ep);
        }
        ep.requests++;
        waitingClients++;
        waitingGauge.set(t, waitingClients);
        sim.schedule(s.client.timeoutMs, { type: "timeout", req: ev.i });

        const existing = inflightByKey.get(key);
        if (s.cache.coalescing && existing && existing.length > 0) {
          existing[0]!.waiters.push(ev.i);
          sum.coalesced++;
          series.coalesced[b]!++;
          ep.coalesced++;
          return;
        }
        beginFetch(key, t, ev.i);
        return;
      }

      case "fetch-done": {
        const f = ev.fetch;
        originActive--;
        sum.fetchesCompleted++;
        sum.fetchTimeTotal += t - f.start;
        // Hand the freed worker to the next queued fetch.
        while (originQueueLength() > 0 && originActive < s.origin.concurrency) {
          const next = originQueue[originQueueHead++]!;
          originActive++;
          next.start = t;
          next.ok = failureRng.next() >= s.origin.failureRate;
          sim.schedule(originLatency.sample(latencyRng), { type: "fetch-done", fetch: next });
        }
        if (originQueueHead > 1024 && originQueueHead * 2 > originQueue.length) {
          originQueue.splice(0, originQueueHead);
          originQueueHead = 0;
        }
        inFlightGauge.set(t, originActive);
        queueGauge.set(t, originQueueLength());

        const list = inflightByKey.get(f.key)!;
        list.splice(list.indexOf(f), 1);
        if (!list.length) {
          inflightByKey.delete(f.key);
          const open = openFetchInterval.get(f.key);
          if (open) {
            open[1] = t;
            tracked.get(f.key)!.fetches.push(open);
            openFetchInterval.delete(f.key);
          }
        }

        if (f.ok) {
          writeEntry(f.key, t);
          const ep = episodes.get(f.key);
          if (ep) {
            ep.end = t;
            finishedEpisodes.push(ep);
            episodes.delete(f.key);
          }
        } else {
          sum.failedFetches++;
          const ep = episodes.get(f.key);
          if (ep) ep.failed++;
          const b = bucket(t);
          if (lastLogBucket.failure !== b) {
            lastLogBucket.failure = b;
            addLog({ t, kind: "failure", key: f.key, text: `Origin fetch for key ${f.key} failed; ${f.waiters.length} waiting request(s) receive errors and nothing is cached.` });
          }
        }
        for (const w of f.waiters) {
          if (reqState[w] !== 0) continue;
          complete(w, t, f.ok);
          waitingClients--;
        }
        waitingGauge.set(t, waitingClients);
        return;
      }

      case "timeout": {
        if (reqState[ev.req] !== 0) return;
        reqState[ev.req] = 3;
        waitingClients--;
        waitingGauge.set(t, waitingClients);
        sum.timeouts++;
        const b = bucket(t);
        series.timeouts[b]!++;
        if (lastLogBucket.timeout !== b) {
          lastLogBucket.timeout = b;
          addLog({ t, kind: "timeout", key: traffic.keys[ev.req], text: `Request for key ${traffic.keys[ev.req]} timed out after ${s.client.timeoutMs} ms while waiting for the origin.` });
        }
        return;
      }

      case "expire": {
        const entry = cache.get(ev.key);
        if (!entry || entry.version !== ev.version) return;
        sum.expirations++;
        series.expirations[bucket(t)]!++;
        setKeyState(ev.key, t, s.cache.staleWhileRevalidateS > 0 ? "stale" : "expired");
        if (tracked.has(ev.key)) addLog({ t, kind: "expire", key: ev.key, text: `Key ${ev.key} expired (${(tracked.get(ev.key)!.share * 100).toFixed(1)}% of traffic).` });
        if (s.cache.staleWhileRevalidateS > 0) {
          const until = entry.expiresAt + s.cache.staleWhileRevalidateS * 1000;
          if (until <= endTime) sim.scheduleAt(until, { type: "expire", key: ev.key, version: -ev.version });
        }
        return;
      }
    }
  };

  // Second-stage expiry (end of the stale window) uses a negated version marker.
  const handleWithStale = (ev: Ev, s2: Simulator<Ev>) => {
    if (ev.type === "expire" && ev.version < 0) {
      const entry = cache.get(ev.key);
      if (entry && entry.version === -ev.version) setKeyState(ev.key, s2.now, "expired");
      return;
    }
    handle(ev, s2);
  };

  if (traffic.times.length) sim.scheduleAt(traffic.times[0]!, { type: "arrival", i: 0 });
  const stop = sim.run(handleWithStale, options.shouldAbort);
  const tEnd = Math.min(sim.now, endTime);

  for (const ep of episodes.values()) finishedEpisodes.push(ep);
  for (const [key, open] of openFetchInterval) {
    open[1] = tEnd;
    tracked.get(key)?.fetches.push(open);
  }

  inFlightGauge.finish(tEnd);
  queueGauge.finish(tEnd);
  waitingGauge.finish(tEnd);
  entriesGauge.finish(tEnd);
  series.originInFlightAvg = inFlightGauge.averages();
  series.originInFlightMax = inFlightGauge.maxima();
  series.originQueueMax = queueGauge.maxima();
  series.waitingClientsMax = waitingGauge.maxima();
  series.cacheEntries = entriesGauge.lastValues();
  for (const h of latencyByBucket) {
    series.p50.push(h.quantile(0.5));
    series.p95.push(h.quantile(0.95));
    series.p99.push(h.quantile(0.99));
  }

  const topEpisodes = finishedEpisodes
    .sort((a, b) => b.fetches - a.fetches || b.requests - a.requests || a.start - b.start)
    .slice(0, 8);
  for (const ep of topEpisodes.slice(0, 5)) {
    addLog({
      t: ep.start,
      kind: "episode",
      key: ep.key,
      text: `Refill of key ${ep.key}: ${ep.requests} request(s) missed over ${ep.end !== null ? Math.round(ep.end - ep.start) : "unfinished"} ms, starting ${ep.fetches} fetch(es)${ep.coalesced ? `; ${ep.coalesced} joined an existing fetch` : ""}.`,
    });
  }
  log.sort((a, b) => a.t - b.t);

  const pendingAtEnd = traffic.times.length ? countPending(reqState, sum.arrivals) : 0;
  const meanInFlight = inFlightGauge.overallAverage(tEnd);
  const throughputPerMs = tEnd > 0 ? sum.fetchesCompleted / tEnd : 0;
  const meanFetchMs = sum.fetchesCompleted ? sum.fetchTimeTotal / sum.fetchesCompleted : 0;

  const summary: CacheSummary = {
    arrivals: sum.arrivals,
    hits: sum.hits,
    staleHits: sum.staleHits,
    misses: sum.misses,
    coalesced: sum.coalesced,
    succeeded: sum.succeeded,
    errors: sum.errors,
    timeouts: sum.timeouts,
    pendingAtEnd,
    fetches: sum.fetches,
    backgroundFetches: sum.backgroundFetches,
    duplicateFetches: sum.duplicateFetches,
    rejectedFetches: sum.rejectedFetches,
    failedFetches: sum.failedFetches,
    expirations: sum.expirations,
    hitRatio: sum.arrivals ? (sum.hits + sum.staleHits) / sum.arrivals : 0,
    errorRate: sum.arrivals ? (sum.errors + sum.timeouts) / sum.arrivals : 0,
    latency: { p50: latencyAll.quantile(0.5), p95: latencyAll.quantile(0.95), p99: latencyAll.quantile(0.99), mean: latencyAll.mean(), max: latencyAll.max },
    peakOriginInFlight: sum.peakOriginInFlight,
    peakOriginQueue: sum.peakOriginQueue,
    peakKeyConcurrency: sum.peakKeyConcurrency,
    littlesLaw: { meanInFlight, throughputPerMs, meanFetchMs, predicted: throughputPerMs * meanFetchMs },
  };

  const ended = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    scenario: s,
    stop,
    eventsProcessed: sim.processed,
    wallMs: ended - started,
    series,
    summary,
    keys: [...tracked.values()],
    episodes: topEpisodes,
    log,
    logTruncated,
  };
}

function countPending(state: Uint8Array, arrived: number) {
  let n = 0;
  for (let i = 0; i < arrived; i++) if (state[i] === 0) n++;
  return n;
}
