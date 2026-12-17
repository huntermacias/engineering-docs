import { Simulator } from "../engine";
import { createRng } from "../rng";

/**
 * Concurrent misses on one cache key. A small, per-request discrete-event
 * model: every request is followed from arrival to response so the race that
 * produces duplicate loads can be drawn, not just counted.
 *
 * This is an illustration of a mechanism. Its timings are round numbers, not
 * measurements, and nothing it produces counts as evidence about a real system.
 */

export const STAMPEDE_STRATEGIES = ["none", "ttl-jitter", "local-lock", "double-checked", "single-flight", "distributed-lock", "stale-while-revalidate", "refresh-ahead"] as const;
export type StampedeStrategy = (typeof STAMPEDE_STRATEGIES)[number];

export interface StampedeParams {
  requests: number;
  /** burst: all requests arrive within spreadMs. sequential: each starts after the previous finished. */
  pattern: "burst" | "sequential";
  spreadMs: number;
  replicas: number;
  /** Artificial delay before each query (the experiment's Thread.sleep). */
  delayMs: number;
  /** Time the query itself holds a connection. */
  queryMs: number;
  /** True when the delay happens while holding a connection, as a genuinely slow query would. */
  delayHoldsConnection: boolean;
  /** Connections per instance. */
  poolSize: number;
  /** How long a request waits for a connection before failing. */
  poolTimeoutMs: number;
  strategy: StampedeStrategy;
  /** cold: no entry. expired: the entry just expired, but a stale copy is still readable (only stale-while-revalidate uses it). warm: present. */
  cacheState: "cold" | "expired" | "warm";
  lockTtlMs: number;
  lockPollMs: number;
  seed: number;
}

export const STAMPEDE_DEFAULTS: StampedeParams = {
  requests: 100,
  pattern: "burst",
  spreadMs: 20,
  replicas: 1,
  delayMs: 500,
  queryMs: 4,
  delayHoldsConnection: false,
  poolSize: 10,
  poolTimeoutMs: 3000,
  strategy: "none",
  cacheState: "cold",
  lockTtlMs: 1000,
  lockPollMs: 50,
  seed: 7,
};

export const STAMPEDE_LIMITS = { requests: [1, 500], spreadMs: [0, 2000], replicas: [1, 12], delayMs: [0, 5000], poolSize: [1, 50] } as const;

/** Fixed costs, in ms. Round numbers on purpose. */
const COST = { network: 0.8, read: 0.6, deserialize: 0.3, serialize: 0.4, write: 0.6, respond: 0.4, lock: 0.6 };

export type SegmentKind = "read" | "wait-lock" | "wait-flight" | "wait-pool" | "delay" | "query" | "write" | "poll" | "respond";
export type Outcome = "hit" | "loaded" | "waited" | "stale" | "error";

export interface RequestTrace {
  id: number;
  replica: number;
  arrival: number;
  end: number;
  outcome: Outcome;
  segments: { kind: SegmentKind; start: number; end: number }[];
  /** This request ran a database query (directly or in the background on its behalf). */
  queried: boolean;
}

export interface StampedeResult {
  params: StampedeParams;
  requests: RequestTrace[];
  queries: number;
  /** Queries started by background refreshes rather than by a waiting request. */
  backgroundQueries: number;
  cacheWrites: number;
  hits: number;
  stale: number;
  waited: number;
  loaded: number;
  errors: number;
  p50: number;
  p95: number;
  max: number;
  /** Most connections in use at once, across instances. */
  peakConnections: number;
  /** Longest wait for a connection. */
  maxPoolWait: number;
  /** When the cache first held a fresh value. */
  firstWrite: number | null;
  /** Each query, for drawing: [start, end, replica]. */
  queryIntervals: [number, number, number][];
  duration: number;
}

type Ev = () => void;

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i]!;
}

export function clampStampede(p: Partial<StampedeParams>): StampedeParams {
  const s = { ...STAMPEDE_DEFAULTS, ...p };
  const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));
  s.requests = clamp(s.requests, STAMPEDE_LIMITS.requests);
  s.spreadMs = clamp(s.spreadMs, STAMPEDE_LIMITS.spreadMs);
  s.replicas = clamp(s.replicas, STAMPEDE_LIMITS.replicas);
  s.delayMs = clamp(s.delayMs, STAMPEDE_LIMITS.delayMs);
  s.poolSize = clamp(s.poolSize, STAMPEDE_LIMITS.poolSize);
  if (!STAMPEDE_STRATEGIES.includes(s.strategy)) s.strategy = "none";
  return s;
}

export function simulateStampede(input: Partial<StampedeParams> = {}): StampedeResult {
  const p = clampStampede(input);
  const rng = createRng(p.seed).fork("stampede");
  const sim = new Simulator<Ev>({ maxEvents: 2_000_000, endTime: 600_000 });
  const at = (delay: number, fn: Ev) => sim.schedule(Math.max(0, delay), fn);
  const jitter = (ms: number, pct = 0.1) => ms * (1 - pct + 2 * pct * rng.next());

  // Shared cache: one key.
  const cache = { fresh: p.cacheState === "warm" || (p.cacheState === "expired" && p.strategy === "refresh-ahead"), staleCopy: p.cacheState === "expired" };
  let firstWrite: number | null = cache.fresh ? 0 : null;
  let cacheWrites = 0;
  let queries = 0;
  let backgroundQueries = 0;
  const queryIntervals: [number, number, number][] = [];
  let connectionsInUse = 0;
  let peakConnections = 0;
  let maxPoolWait = 0;

  // Per instance.
  const replicas = Array.from({ length: p.replicas }, () => ({
    poolFree: p.poolSize,
    poolQueue: [] as { since: number; grant: () => void; timeout: () => void; done: boolean }[],
    mutexHeld: false,
    mutexQueue: [] as (() => void)[],
    flight: null as null | { waiters: ((ok: boolean) => void)[] },
    refreshing: false,
  }));
  // Distributed lock in the shared cache.
  let lockUntil = -1;

  const traces: RequestTrace[] = [];

  function acquireConnection(r: number, trace: RequestTrace | null, then: (ok: boolean) => void) {
    const rep = replicas[r]!;
    const start = sim.now;
    const grant = () => {
      rep.poolFree--;
      connectionsInUse++;
      peakConnections = Math.max(peakConnections, connectionsInUse);
      const waited = sim.now - start;
      maxPoolWait = Math.max(maxPoolWait, waited);
      if (trace && waited > 0) trace.segments.push({ kind: "wait-pool", start, end: sim.now });
      then(true);
    };
    if (rep.poolFree > 0) return grant();
    const entry = { since: start, done: false, grant: () => grant(), timeout: () => {} };
    entry.timeout = () => {
      if (entry.done) return;
      entry.done = true;
      rep.poolQueue.splice(rep.poolQueue.indexOf(entry), 1);
      maxPoolWait = Math.max(maxPoolWait, sim.now - start);
      if (trace) trace.segments.push({ kind: "wait-pool", start, end: sim.now });
      then(false);
    };
    rep.poolQueue.push(entry);
    at(p.poolTimeoutMs, entry.timeout);
  }

  function releaseConnection(r: number) {
    const rep = replicas[r]!;
    rep.poolFree++;
    connectionsInUse--;
    const next = rep.poolQueue.find((e) => !e.done);
    if (next) {
      next.done = true;
      rep.poolQueue.splice(rep.poolQueue.indexOf(next), 1);
      next.grant();
    }
  }

  /** Repository load + cache write. Calls done(ok) after the SET. */
  function load(r: number, trace: RequestTrace | null, done: (ok: boolean) => void) {
    queries++;
    if (!trace) backgroundQueries++;
    if (trace) trace.queried = true;
    const runQuery = (holdMs: number) =>
      acquireConnection(r, trace, (ok) => {
        if (!ok) return done(false);
        const qs = sim.now;
        at(holdMs, () => {
          releaseConnection(r);
          queryIntervals.push([qs, sim.now, r]);
          if (trace) trace.segments.push({ kind: "query", start: qs, end: sim.now });
          const ws = sim.now;
          at(COST.serialize + COST.write, () => {
            cache.fresh = true;
            cache.staleCopy = true;
            cacheWrites++;
            firstWrite ??= sim.now;
            if (trace) trace.segments.push({ kind: "write", start: ws, end: sim.now });
            done(true);
          });
        });
      });
    if (p.delayHoldsConnection) return runQuery(p.delayMs + jitter(p.queryMs));
    if (p.delayMs > 0) {
      const ds = sim.now;
      at(p.delayMs, () => {
        if (trace) trace.segments.push({ kind: "delay", start: ds, end: sim.now });
        runQuery(jitter(p.queryMs));
      });
    } else runQuery(jitter(p.queryMs));
  }

  function finish(trace: RequestTrace, outcome: Outcome, then?: () => void) {
    const rs = sim.now;
    at(COST.respond + COST.network / 2, () => {
      trace.segments.push({ kind: "respond", start: rs, end: sim.now });
      trace.outcome = outcome;
      trace.end = sim.now;
      then?.();
    });
  }

  function read(trace: RequestTrace, then: (fresh: boolean, stale: boolean) => void) {
    const s = sim.now;
    at(jitter(COST.read), () => {
      trace.segments.push({ kind: "read", start: s, end: sim.now });
      then(cache.fresh, cache.staleCopy);
    });
  }

  function lockMutex(r: number, trace: RequestTrace, then: () => void) {
    const rep = replicas[r]!;
    if (!rep.mutexHeld) {
      rep.mutexHeld = true;
      return then();
    }
    const s = sim.now;
    rep.mutexQueue.push(() => {
      trace.segments.push({ kind: "wait-lock", start: s, end: sim.now });
      then();
    });
  }
  function unlockMutex(r: number) {
    const rep = replicas[r]!;
    const next = rep.mutexQueue.shift();
    if (next) at(0, next);
    else rep.mutexHeld = false;
  }

  function handle(trace: RequestTrace, onDone: () => void) {
    const r = trace.replica;
    const rep = replicas[r]!;
    const strategy = p.strategy;
    const hit = () => at(COST.deserialize, () => finish(trace, "hit", onDone));

    if (strategy === "local-lock") {
      // synchronized findAll(): every call, hit or miss, takes the instance's lock.
      return lockMutex(r, trace, () =>
        read(trace, (fresh) => {
          if (fresh) return at(COST.deserialize, () => (unlockMutex(r), finish(trace, trace.segments.some((x) => x.kind === "wait-lock") ? "waited" : "hit", onDone)));
          load(r, trace, (ok) => {
            unlockMutex(r);
            finish(trace, ok ? "loaded" : "error", onDone);
          });
        }),
      );
    }

    read(trace, (fresh, stale) => {
      if (fresh) return hit();
      if (strategy === "stale-while-revalidate" && stale) {
        if (!rep.refreshing) {
          rep.refreshing = true;
          load(r, null, () => (rep.refreshing = false));
        }
        return at(COST.deserialize, () => finish(trace, "stale", onDone));
      }
      if (strategy === "double-checked") {
        return lockMutex(r, trace, () =>
          read(trace, (again) => {
            if (again) return at(COST.deserialize, () => (unlockMutex(r), finish(trace, "waited", onDone)));
            load(r, trace, (ok) => {
              unlockMutex(r);
              finish(trace, ok ? "loaded" : "error", onDone);
            });
          }),
        );
      }
      if (strategy === "single-flight" || (strategy === "stale-while-revalidate" && !stale)) {
        if (rep.flight) {
          const s = sim.now;
          rep.flight.waiters.push((ok) => {
            trace.segments.push({ kind: "wait-flight", start: s, end: sim.now });
            finish(trace, ok ? "waited" : "error", onDone);
          });
          return;
        }
        const flight = { waiters: [] as ((ok: boolean) => void)[] };
        rep.flight = flight;
        return load(r, trace, (ok) => {
          rep.flight = null;
          for (const w of flight.waiters) w(ok);
          finish(trace, ok ? "loaded" : "error", onDone);
        });
      }
      if (strategy === "distributed-lock") {
        const attempt = () => {
          const ls = sim.now;
          at(COST.lock, () => {
            trace.segments.push({ kind: "poll", start: ls, end: sim.now });
            if (sim.now >= lockUntil) {
              // SET lock NX PX lockTtl succeeded.
              lockUntil = sim.now + p.lockTtlMs;
              load(r, trace, (ok) => {
                lockUntil = -1;
                finish(trace, ok ? "loaded" : "error", onDone);
              });
              return;
            }
            const ws = sim.now;
            at(p.lockPollMs, () => {
              trace.segments.push({ kind: "wait-lock", start: ws, end: sim.now });
              read(trace, (f) => (f ? at(COST.deserialize, () => finish(trace, "waited", onDone)) : attempt()));
            });
          });
        };
        return attempt();
      }
      // none, ttl-jitter, refresh-ahead on a cold key: every miss loads.
      load(r, trace, (ok) => finish(trace, ok ? "loaded" : "error", onDone));
    });
  }

  const start = (i: number, t: number) => {
    const trace: RequestTrace = { id: i, replica: i % p.replicas, arrival: t, end: t, outcome: "hit", segments: [], queried: false };
    traces.push(trace);
    at(t - sim.now, () => at(COST.network / 2, () => handle(trace, () => {
      if (p.pattern === "sequential" && i + 1 < p.requests) start(i + 1, sim.now + 0.5);
    })));
  };

  if (p.pattern === "sequential") start(0, 0);
  else {
    const arrivals = Array.from({ length: p.requests }, () => rng.next() * p.spreadMs).sort((a, b) => a - b);
    arrivals.forEach((t, i) => start(i, t));
  }
  sim.run((fn) => fn());

  const lat = traces.map((t) => t.end - t.arrival).sort((a, b) => a - b);
  const count = (o: Outcome) => traces.filter((t) => t.outcome === o).length;
  return {
    params: p,
    requests: traces.sort((a, b) => a.arrival - b.arrival || a.id - b.id),
    queries,
    backgroundQueries,
    cacheWrites,
    hits: count("hit"),
    stale: count("stale"),
    waited: count("waited"),
    loaded: count("loaded"),
    errors: count("error"),
    p50: quantile(lat, 0.5),
    p95: quantile(lat, 0.95),
    max: lat.at(-1) ?? 0,
    peakConnections,
    maxPoolWait,
    firstWrite,
    queryIntervals,
    duration: Math.max(0, ...traces.map((t) => t.end)),
  };
}

/** One line per strategy: what it changes, and what it does not. Shown beside the simulation. */
export const STRATEGY_NOTES: Record<StampedeStrategy, { label: string; does: string; doesNot: string }> = {
  none: { label: "No coordination", does: "Every miss loads and writes the key.", doesNot: "Anything about duplicates: every request that misses during the load queries the database." },
  "ttl-jitter": { label: "TTL jitter", does: "Spreads expiry across many keys written at the same moment.", doesNot: "Help a single popular key: one key still expires once, and every request in that window misses." },
  "local-lock": { label: "JVM-local lock", does: "Serializes the whole method per instance, so one request loads and the rest find the entry.", doesNot: "Coordinate across instances, and it makes every hit wait behind the lock too." },
  "double-checked": { label: "Double-checked lookup", does: "Locks only on a miss, then reads the cache again before loading. Hits stay lock-free.", doesNot: "Coordinate across instances: each instance still loads once." },
  "single-flight": { label: "Per-key single flight", does: "Concurrent misses for the same key in one instance share one load and its result.", doesNot: "Coordinate across instances: one load per instance for a cold key." },
  "distributed-lock": { label: "Distributed lock", does: "One instance in the fleet loads; the others poll the cache until it appears.", doesNot: "Come for free: waiting requests pay the polling interval, and a lock that expires before the load finishes lets a second loader in." },
  "stale-while-revalidate": { label: "Stale-while-revalidate", does: "Serves the expired copy at once while one background refresh per instance reloads it.", doesNot: "Help a truly cold key, where there is no copy to serve. Readers see data up to one refresh old." },
  "refresh-ahead": { label: "Refresh ahead", does: "Reloads the key before it expires, so readers never see it expire.", doesNot: "Help a cold start after a deploy or flush, and it costs a load per instance per TTL whether or not anyone reads." },
};
