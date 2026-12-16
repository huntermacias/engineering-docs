"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cacheScenarioSchema, generateTraffic, runCacheScenario, type CacheResult, type CacheScenario } from "../../sim/models/cache";
import type { WorkerRequest, WorkerResponse } from "../../sim/worker";

/** Wall-clock limit for a single run. The worker is terminated beyond it. */
const RUN_TIMEOUT_MS = 20_000;

export type RunState =
  | { status: "idle" }
  | { status: "running"; startedAt: number }
  | { status: "done"; results: CacheResult[] }
  | { status: "error"; message: string };

/**
 * Runs scenarios in a dedicated worker. Starting a new run cancels the
 * previous one by terminating its worker, so a slow configuration can never
 * block the page or pile up work.
 */
export function useSimulationRunner() {
  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idRef = useRef(0);
  const [state, setState] = useState<RunState>({ status: "idle" });
  const [last, setLast] = useState<CacheResult[] | null>(null);

  const stop = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  useEffect(() => stop, [stop]);

  const run = useCallback(
    (scenarios: CacheScenario[]) => {
      stop();
      const id = ++idRef.current;
      setState({ status: "running", startedAt: Date.now() });
      if (typeof Worker === "undefined") {
        // Fallback for environments without workers: run synchronously.
        try {
          const parsed = scenarios.map((s) => cacheScenarioSchema.parse(s));
          const traffic = generateTraffic(parsed[0]!);
          const results = parsed.map((s) => runCacheScenario(s, { traffic }));
          setLast(results);
          setState({ status: "done", results });
        } catch (e) {
          setState({ status: "error", message: (e as Error).message });
        }
        return;
      }
      const worker = new Worker(new URL("../../sim/worker.ts", import.meta.url), { type: "module" });
      workerRef.current = worker;
      timerRef.current = setTimeout(() => {
        if (idRef.current !== id) return;
        stop();
        setState({ status: "error", message: `The simulation did not finish within ${RUN_TIMEOUT_MS / 1000} s and was stopped. Reduce the request rate or duration.` });
      }, RUN_TIMEOUT_MS);
      worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
        if (e.data.id !== idRef.current) return;
        stop();
        if (e.data.ok) {
          setLast(e.data.results);
          setState({ status: "done", results: e.data.results });
        } else setState({ status: "error", message: e.data.error });
      };
      worker.onerror = (e) => {
        if (idRef.current !== id) return;
        stop();
        setState({ status: "error", message: e.message || "The simulation worker failed." });
      };
      worker.postMessage({ id, scenarios } satisfies WorkerRequest);
    },
    [stop],
  );

  return { state, run, last };
}
