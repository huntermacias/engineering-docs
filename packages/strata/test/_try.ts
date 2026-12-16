import { cacheScenarioSchema, runCacheScenario } from "../src/sim/index";
const base = cacheScenarioSchema.parse({ model: "cache-expiration", seed: 7, durationS: 120, initialState: "warm-synchronized",
  traffic: { ratePerS: 800, keys: 2000, distribution: "zipf", zipfExponent: 1.05 },
  cache: { capacity: 5000, ttlS: 30, coalescing: false },
  origin: { latencyMedianMs: 40, latencyP99Ms: 180, concurrency: 32, queueLimit: 200 },
  client: { timeoutMs: 1000 } });
for (const c of [false, true]) {
  const r = runCacheScenario({ ...base, cache: { ...base.cache, coalescing: c } });
  console.log(c, r.stop, r.eventsProcessed, Math.round(r.wallMs)+'ms', JSON.stringify({...r.summary}).slice(0,900));
}
