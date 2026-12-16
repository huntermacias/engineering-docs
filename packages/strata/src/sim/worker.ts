/// <reference lib="webworker" />
import { cacheScenarioSchema, generateTraffic, runCacheScenario, type CacheResult } from "./models/cache";

export interface WorkerRequest {
  id: number;
  scenarios: unknown[];
}

export type WorkerResponse =
  | { id: number; ok: true; results: CacheResult[] }
  | { id: number; ok: false; error: string };

/**
 * Runs simulations off the main thread. When several scenarios are given they
 * share the first scenario's traffic trace, so they are compared under
 * identical arrivals.
 */
self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, scenarios } = e.data;
  try {
    const parsed = scenarios.map((s) => cacheScenarioSchema.parse(s));
    const traffic = generateTraffic(parsed[0]!);
    const results = parsed.map((s) => runCacheScenario(s, { traffic }));
    (self as unknown as Worker).postMessage({ id, ok: true, results } satisfies WorkerResponse);
  } catch (error) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: (error as Error).message } satisfies WorkerResponse);
  }
};
