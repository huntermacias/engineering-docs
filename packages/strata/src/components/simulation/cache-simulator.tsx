"use client";

import { ChevronDown, CircleAlert, CircleCheck, Copy, Download, FlaskConical, GitCompareArrows, Loader2, Pause, Play, RotateCcw, SkipForward, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cacheModelInfo, cacheScenarioSchema, type CacheResult, type CacheScenario } from "../../sim/models/cache";
import { cn } from "../../ui/cn";
import type { ChartTheme } from "../../viz/echart";
import { formatValue } from "../../viz/format";
import { NumberParam, ParamGroup, SelectParam, ToggleParam } from "./controls";
import { KeyLanes } from "./key-lanes";
import { Panel, perSecond, type SeriesDef } from "./panels";
import { useSimulationRunner } from "./use-runner";

export interface Preset {
  id: string;
  label: string;
  description?: string;
  scenario: CacheScenario;
}

type Path = (string | number)[];

function setIn<T>(obj: T, path: Path, value: unknown): T {
  if (!path.length) return value as T;
  const [head, ...rest] = path;
  const copy: Record<string | number, unknown> = Array.isArray(obj) ? ([...obj] as never) : { ...(obj as object) };
  copy[head!] = setIn((obj as Record<string | number, unknown>)[head!], rest, value);
  return copy as T;
}

function getIn(obj: unknown, path: Path): unknown {
  return path.reduce<unknown>((o, k) => (o as Record<string | number, unknown> | undefined)?.[k], obj);
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCsv(results: CacheResult[], labels: string[]) {
  const cols = ["arrivals", "hits", "staleHits", "misses", "coalesced", "fetches", "duplicateFetches", "expirations", "succeeded", "errors", "timeouts", "rejected", "originInFlightAvg", "originInFlightMax", "originQueueMax", "cacheEntries", "p50", "p95", "p99"] as const;
  const header = ["run", "t_seconds", ...cols].join(",");
  const lines = results.flatMap((r, ri) => r.series.t.map((t, i) => [labels[ri], t, ...cols.map((c) => r.series[c][i] ?? "")].join(",")));
  return [`# Modeled output of the "${cacheModelInfo.name}" simulation. Not production measurements.`, header, ...lines].join("\n");
}

const speeds = [1, 2, 4, 8] as const;

export function CacheSimulator({ initial, presets = [], title, compareWith }: { initial: CacheScenario; presets?: Preset[]; title?: string; compareWith?: CacheScenario }) {
  const [scenario, setScenario] = useState<CacheScenario>(initial);
  const [baseline, setBaseline] = useState<CacheScenario | null>(compareWith ?? null);
  const [presetId, setPresetId] = useState<string>(presets.find((p) => JSON.stringify(p.scenario) === JSON.stringify(initial))?.id ?? "custom");
  const { state, run, last } = useSimulationRunner();
  const [cursor, setCursor] = useState(Number.POSITIVE_INFINITY);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof speeds)[number]>(2);
  const [showModel, setShowModel] = useState(false);
  const [copied, setCopied] = useState(false);
  const group = useRef(`sim-${Math.random().toString(36).slice(2)}`).current;

  const validation = useMemo(() => cacheScenarioSchema.safeParse(scenario), [scenario]);
  const issues = validation.success ? [] : validation.error.issues;
  const issueAt = (path: Path) => issues.find((i) => i.path.join(".") === path.join("."))?.message;

  useEffect(() => {
    if (!validation.success) return;
    const t = setTimeout(() => run(baseline ? [cacheScenarioSchema.parse(baseline), validation.data] : [validation.data]), 300);
    return () => clearTimeout(t);
  }, [validation, baseline, run]);

  const results = state.status === "done" ? state.results : last;
  const primary = results?.[results.length - 1];
  const n = primary?.series.t.length ?? 0;
  const cur = Math.min(cursor, Math.max(0, n - 1));

  useEffect(() => {
    if (!playing || !n) return;
    if (cur >= n - 1) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setCursor(Math.min(n - 1, cur + speed)), 90);
    return () => clearTimeout(id);
  }, [playing, cur, n, speed]);

  const update = (path: Path, value: unknown) => {
    setPresetId("custom");
    setScenario((s) => setIn(s, path, value));
  };
  const changed = (path: Path) => baseline !== null && getIn(baseline, path) !== getIn(scenario, path);

  const loadPreset = (id: string) => {
    const p = presets.find((x) => x.id === id);
    if (!p) return;
    setPresetId(id);
    setScenario(p.scenario);
    setCursor(Number.POSITIVE_INFINITY);
  };

  const comparing = baseline !== null && results?.length === 2;
  const labels = comparing ? ["Baseline", "Variant"] : ["Run"];
  const bucketS = primary ? primary.series.bucketMs / 1000 : 1;
  const cursorMs = primary ? (cur + 1) * primary.series.bucketMs : 0;
  const durationMs = scenario.durationS * 1000;

  const v = (i: number) => `var(--viz-${i})`;
  const c = (i: number) => (t: ChartTheme) => t.series[i - 1]!;

  const panels = useMemo(() => {
    if (!results || !primary) return null;
    const t = primary.series.t;
    if (comparing) {
      const [a, b] = results as [CacheResult, CacheResult];
      const pair = (name: string, fa: (r: CacheResult) => (number | null)[]): SeriesDef[] => [
        { name: `Baseline`, values: fa(a), color: c(1), cssColor: v(1) },
        { name: `Variant`, values: fa(b), color: c(2), cssColor: v(2), dashed: true },
      ];
      return [
        { title: "Origin fetches started", description: "per second", series: pair("fetches", (r) => perSecond(r, r.series.fetches)), unit: "/s" },
        { title: "Origin fetches in flight", description: "peak per interval", series: pair("inflight", (r) => r.series.originInFlightMax), thresholds: [{ value: scenario.origin.concurrency, label: `limit ${scenario.origin.concurrency}`, tone: "warn" as const }] },
        { title: "Client latency, p99", description: "successful requests, log scale", series: pair("p99", (r) => r.series.p99), unit: "ms", log: true, thresholds: [{ value: scenario.client.timeoutMs, label: "client timeout", tone: "danger" as const }] },
        { title: "Failed requests", description: "errors and timeouts per second", series: pair("err", (r) => perSecond(r, r.series.errors.map((e, i) => e + r.series.timeouts[i]!))), unit: "/s" },
      ];
    }
    const r = primary;
    return [
      {
        title: "Requests by outcome",
        description: "per second, stacked",
        series: [
          { name: "Hit", values: perSecond(r, r.series.hits), color: c(1), cssColor: v(1), area: true, stack: "o" },
          { name: "Stale hit", values: perSecond(r, r.series.staleHits), color: c(3), cssColor: v(3), area: true, stack: "o" },
          { name: "Miss", values: perSecond(r, r.series.misses), color: c(2), cssColor: v(2), area: true, stack: "o" },
        ] as SeriesDef[],
        unit: "/s",
      },
      {
        title: "Origin fetches started",
        description: "per second",
        series: [
          { name: "All fetches", values: perSecond(r, r.series.fetches), color: c(1), cssColor: v(1) },
          { name: "Duplicate fetches", values: perSecond(r, r.series.duplicateFetches), color: c(2), cssColor: v(2) },
        ] as SeriesDef[],
        unit: "/s",
      },
      {
        title: "Origin concurrency",
        description: "peak per interval",
        series: [
          { name: "In flight", values: r.series.originInFlightMax, color: c(1), cssColor: v(1) },
          { name: "Queued", values: r.series.originQueueMax, color: c(2), cssColor: v(2) },
        ] as SeriesDef[],
        thresholds: [{ value: scenario.origin.concurrency, label: `concurrency limit ${scenario.origin.concurrency}`, tone: "warn" as const }],
      },
      {
        title: "Client latency",
        description: "successful requests, log scale",
        series: [
          { name: "p50", values: r.series.p50, color: c(1), cssColor: v(1) },
          { name: "p95", values: r.series.p95, color: c(3), cssColor: v(3) },
          { name: "p99", values: r.series.p99, color: c(2), cssColor: v(2) },
        ] as SeriesDef[],
        unit: "ms",
        log: true,
        thresholds: [{ value: scenario.client.timeoutMs, label: "client timeout", tone: "danger" as const }],
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, comparing]);

  const running = state.status === "running";

  return (
    <figure data-component="simulator" className="not-prose overflow-hidden rounded-lg border border-line bg-bg" data-wide aria-label={title ?? cacheModelInfo.name}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <FlaskConical size={14} className="text-subtle" aria-hidden />
        <span className="text-xs font-medium text-fg">{title ?? cacheModelInfo.name}</span>
        <span className="text-2xs text-subtle">Discrete-event model · modeled results</span>
        <div className="ml-auto flex items-center gap-1">
          {presets.length > 0 && (
            <select
              value={presetId}
              onChange={(e) => loadPreset(e.target.value)}
              aria-label="Scenario preset"
              className="h-7 max-w-[14rem] rounded-md border border-line bg-inset px-1.5 text-xs text-fg outline-none focus:border-line-strong"
            >
              {presetId === "custom" && <option value="custom">Custom scenario</option>}
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setBaseline(baseline ? null : scenario)}
            aria-pressed={baseline !== null}
            className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors", baseline ? "bg-accent-soft text-accent-text" : "text-muted hover:bg-hover hover:text-fg")}
            title="Freeze the current configuration as a baseline and compare your changes against it on identical traffic"
          >
            {baseline ? <X size={13} aria-hidden /> : <GitCompareArrows size={13} aria-hidden />}
            {baseline ? "End comparison" : "Compare"}
          </button>
        </div>
      </div>

      {presets.find((p) => p.id === presetId)?.description && (
        <p className="border-b border-line px-3.5 py-2 text-[0.8125rem] text-muted">{presets.find((p) => p.id === presetId)!.description}</p>
      )}
      {baseline && (
        <p className="border-b border-line bg-accent-soft px-3.5 py-2 text-xs text-muted">
          Comparing against a frozen baseline. Both runs use the same seed and the <strong className="font-medium text-fg">identical request trace</strong>; changed parameters are shown in bold.
        </p>
      )}

      <div className="grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
        {/* Controls */}
        <div className="border-b border-line md:border-b-0 md:border-r">
          <ParamGroup title="Traffic">
            <NumberParam label="Request rate" unit="/s" value={scenario.traffic.ratePerS} min={1} max={5000} log onChange={(x) => update(["traffic", "ratePerS"], x)} changed={changed(["traffic", "ratePerS"])} error={issueAt(["traffic", "ratePerS"])} help="Mean arrivals per second (Poisson)." />
            <NumberParam label="Distinct keys" value={scenario.traffic.keys} min={1} max={100000} log onChange={(x) => update(["traffic", "keys"], Math.round(x))} changed={changed(["traffic", "keys"])} />
            <NumberParam label="Zipf exponent" value={scenario.traffic.zipfExponent} min={0} max={2.5} step={0.05} onChange={(x) => update(["traffic", "zipfExponent"], x)} changed={changed(["traffic", "zipfExponent"])} help="Key popularity skew. 0 is uniform; around 1 a few keys receive most traffic." />
          </ParamGroup>
          <ParamGroup title="Cache">
            <NumberParam label="TTL" unit="s" value={scenario.cache.ttlS} min={0.1} max={3600} log step={0.1} onChange={(x) => update(["cache", "ttlS"], x)} changed={changed(["cache", "ttlS"])} />
            <NumberParam label="TTL jitter" unit="%" value={scenario.cache.ttlJitterPct} min={0} max={50} onChange={(x) => update(["cache", "ttlJitterPct"], x)} changed={changed(["cache", "ttlJitterPct"])} help="Each write gets TTL × (1 ± jitter), spreading expirations over time." />
            <NumberParam label="Capacity" unit="keys" value={scenario.cache.capacity} min={1} max={1000000} log onChange={(x) => update(["cache", "capacity"], Math.round(x))} changed={changed(["cache", "capacity"])} />
            <ToggleParam label="Request coalescing" value={scenario.cache.coalescing} onChange={(x) => update(["cache", "coalescing"], x)} changed={changed(["cache", "coalescing"])} help="Misses for a key that is already being fetched wait for that fetch instead of starting another." />
            <NumberParam label="Stale-while-revalidate" unit="s" value={scenario.cache.staleWhileRevalidateS} min={0} max={600} onChange={(x) => update(["cache", "staleWhileRevalidateS"], x)} changed={changed(["cache", "staleWhileRevalidateS"])} help="After expiry, keep serving the old value for this long while one background fetch refreshes it." />
            <NumberParam label="Refresh ahead" unit="%" value={scenario.cache.refreshAheadPct} min={0} max={90} onChange={(x) => update(["cache", "refreshAheadPct"], x)} changed={changed(["cache", "refreshAheadPct"])} help="A hit in the final N% of an entry's TTL triggers a background refresh." />
          </ParamGroup>
          <ParamGroup title="Origin">
            <NumberParam label="Latency, median" unit="ms" value={scenario.origin.latencyMedianMs} min={0.1} max={10000} log step={0.1} onChange={(x) => update(["origin", "latencyMedianMs"], x)} changed={changed(["origin", "latencyMedianMs"])} />
            <NumberParam label="Latency, p99" unit="ms" value={scenario.origin.latencyP99Ms} min={0.1} max={30000} log step={0.1} onChange={(x) => update(["origin", "latencyP99Ms"], x)} changed={changed(["origin", "latencyP99Ms"])} error={issueAt(["origin", "latencyP99Ms"])} />
            <NumberParam label="Concurrency limit" value={scenario.origin.concurrency} min={1} max={10000} log onChange={(x) => update(["origin", "concurrency"], Math.round(x))} changed={changed(["origin", "concurrency"])} help="Fetches the origin serves at once, for example a connection pool size." />
            <NumberParam label="Queue limit" value={scenario.origin.queueLimit} min={0} max={100000} onChange={(x) => update(["origin", "queueLimit"], Math.round(x))} changed={changed(["origin", "queueLimit"])} help="Fetches that may wait for a free slot. Beyond this they are rejected." />
            <NumberParam label="Failure rate" unit="%" value={Math.round(scenario.origin.failureRate * 1000) / 10} min={0} max={100} step={0.1} onChange={(x) => update(["origin", "failureRate"], x / 100)} changed={changed(["origin", "failureRate"])} />
          </ParamGroup>
          <ParamGroup title="Run">
            <NumberParam label="Client timeout" unit="ms" value={scenario.client.timeoutMs} min={1} max={60000} log onChange={(x) => update(["client", "timeoutMs"], Math.round(x))} changed={changed(["client", "timeoutMs"])} />
            <NumberParam label="Duration" unit="s" value={scenario.durationS} min={5} max={900} log onChange={(x) => update(["durationS"], Math.round(x))} changed={changed(["durationS"])} />
            <SelectParam
              label="Initial cache"
              value={scenario.initialState}
              onChange={(x) => update(["initialState"], x)}
              changed={changed(["initialState"])}
              options={[
                { value: "warm-synchronized", label: "Warm, written together" },
                { value: "warm-staggered", label: "Warm, staggered" },
                { value: "cold", label: "Cold (empty)" },
              ]}
              help="Written together: every key was cached at t=0, as after a deploy or cache flush, so all expire at once without jitter."
            />
            <div className="flex items-center gap-1.5">
              <label className="text-xs text-muted" htmlFor={`${group}-seed`}>
                Random seed
              </label>
              <input
                id={`${group}-seed`}
                value={String(scenario.seed)}
                onChange={(e) => update(["seed"], /^-?\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value || 1)}
                className="ml-auto h-6 w-20 rounded-sm border border-line bg-inset px-1.5 text-right font-mono text-[11px] text-fg outline-none focus:border-line-strong"
              />
            </div>
          </ParamGroup>
          <div className="flex flex-wrap gap-1 border-t border-line px-3 py-2.5">
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-fg"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(JSON.stringify(scenario, null, 2));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                } catch {
                  /* clipboard unavailable */
                }
              }}
            >
              <Copy size={12} aria-hidden /> {copied ? "Copied" : "Copy scenario"}
            </button>
            <button type="button" className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-fg" onClick={() => download("scenario.json", JSON.stringify(scenario, null, 2), "application/json")}>
              <Download size={12} aria-hidden /> Scenario
            </button>
            {results && (
              <button type="button" className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-fg" onClick={() => download("simulation-results.csv", toCsv(results, labels), "text/csv")}>
                <Download size={12} aria-hidden /> Results CSV
              </button>
            )}
          </div>
        </div>

        {/* Results */}
        <div className="min-w-0">
          {issues.length > 0 && (
            <div role="alert" className="flex gap-2 border-b border-line bg-[color-mix(in_oklch,var(--danger)_7%,transparent)] px-3.5 py-2 text-xs text-danger">
              <CircleAlert size={14} className="mt-px shrink-0" aria-hidden />
              <span>{issues.map((i) => i.message).join(" ")} The last valid results are shown.</span>
            </div>
          )}
          {state.status === "error" && (
            <div role="alert" className="flex gap-2 border-b border-line px-3.5 py-2 text-xs text-danger">
              <CircleAlert size={14} className="mt-px shrink-0" aria-hidden />
              {state.message}
            </div>
          )}
          {!primary ? (
            <div className="flex h-72 items-center justify-center gap-2 text-[0.8125rem] text-subtle">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Running simulation…
            </div>
          ) : (
            <div className={cn("transition-opacity", running && "opacity-60")} aria-busy={running}>
              <Summary results={results!} comparing={comparing} scenario={scenario} />
              <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (cur >= n - 1) setCursor(0);
                    setPlaying((p) => !p);
                  }}
                  className="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
                  aria-label={playing ? "Pause playback" : "Play back the run over simulated time"}
                >
                  {playing ? <Pause size={14} /> : <Play size={14} />}
                </button>
                <button type="button" onClick={() => setCursor((x) => Math.min(n - 1, Math.min(x, n - 1) + 1))} className="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg" aria-label="Step forward one interval">
                  <SkipForward size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setCursor(0);
                  }}
                  className="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
                  aria-label="Reset playback to the start"
                >
                  <RotateCcw size={13} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, n - 1)}
                  value={cur}
                  onChange={(e) => {
                    setPlaying(false);
                    setCursor(Number(e.target.value));
                  }}
                  aria-label="Simulated time"
                  aria-valuetext={`${((cur + 1) * bucketS).toFixed(1)} seconds`}
                  className="strata-range min-w-0 flex-1"
                />
                <span className="w-24 text-right font-mono text-2xs tabular-nums text-muted">
                  {((cur + 1) * bucketS).toFixed(1)}s / {scenario.durationS}s
                </span>
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value) as (typeof speeds)[number])} aria-label="Playback speed" className="h-6 rounded-sm border border-line bg-inset px-1 text-2xs text-fg">
                  {speeds.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-5 px-3 py-4">
                {panels?.map((p) => (
                  <Panel key={p.title} group={group} t={primary.series.t} cursor={cur} {...p} />
                ))}
                {comparing ? (
                  <>
                    <KeyLanes keys={results![0]!.keys} durationMs={durationMs} cursorMs={cursorMs} title="Baseline: cache state of the hottest keys" />
                    <KeyLanes keys={results![1]!.keys} durationMs={durationMs} cursorMs={cursorMs} title="Variant: cache state of the hottest keys" />
                  </>
                ) : (
                  <KeyLanes keys={primary.keys} durationMs={durationMs} cursorMs={cursorMs} />
                )}
              </div>
              <Explanation result={primary} baseline={comparing ? results![0] : undefined} cursorMs={cursorMs} onSeek={(t) => setCursor(Math.max(0, Math.floor(t / primary.series.bucketMs)))} />
            </div>
          )}
        </div>
      </div>

      {/* Model card */}
      <div className="border-t border-line">
        <button type="button" onClick={() => setShowModel((s) => !s)} aria-expanded={showModel} className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-fg hover:bg-inset">
          <ChevronDown size={13} className={cn("text-subtle transition-transform", !showModel && "-rotate-90")} aria-hidden />
          Model, assumptions and checks
          {primary && <InvariantBadge result={primary} />}
        </button>
        {showModel && primary && <ModelCard result={primary} />}
      </div>
      <figcaption className="border-t border-line px-3.5 py-2 text-2xs text-subtle">
        Modeled results from a simplified simulation, not production measurements.
        {primary && ` Seed ${String(primary.scenario.seed)} · ${primary.eventsProcessed.toLocaleString("en-US")} events · ${Math.round(primary.wallMs)} ms in a background worker.`}
      </figcaption>
    </figure>
  );
}

function pct(x: number) {
  return `${(x * 100).toFixed(x >= 0.995 || x < 0.01 ? 2 : 1)}%`;
}

function Summary({ results, comparing, scenario }: { results: CacheResult[]; comparing: boolean; scenario: CacheScenario }) {
  const r = results[results.length - 1]!;
  const a = comparing ? results[0] : undefined;
  const items: { label: string; get: (x: CacheResult) => number | null; fmt: (v: number | null) => string; hint?: string }[] = [
    { label: "Hit ratio", get: (x) => x.summary.hitRatio, fmt: (v) => (v === null ? "—" : pct(v)), hint: "Hits and stale hits over all requests" },
    { label: "Origin fetches", get: (x) => x.summary.fetches, fmt: (v) => (v ?? 0).toLocaleString("en-US") },
    { label: "Duplicate fetches", get: (x) => x.summary.duplicateFetches, fmt: (v) => (v ?? 0).toLocaleString("en-US"), hint: "Fetches started while another fetch for the same key was in flight" },
    { label: "p99 latency", get: (x) => x.summary.latency.p99, fmt: (v) => formatValue(v, "ms") },
    { label: "Failed requests", get: (x) => x.summary.errorRate, fmt: (v) => (v === null ? "—" : pct(v)), hint: "Errors and timeouts over all requests" },
    { label: "Peak origin queue", get: (x) => x.summary.peakOriginQueue, fmt: (v) => `${v ?? 0} / ${scenario.origin.queueLimit}` },
  ];
  return (
    <dl className="grid grid-cols-2 gap-px border-b border-line bg-[var(--border)] sm:grid-cols-3 xl:grid-cols-6">
      {items.map((it) => {
        const val = it.get(r);
        const base = a ? it.get(a) : null;
        const delta = a && base !== null && val !== null && base !== 0 ? (val - base) / Math.abs(base) : null;
        return (
          <div key={it.label} className="bg-bg px-3.5 py-2.5" title={it.hint}>
            <dt className="text-2xs text-subtle">{it.label}</dt>
            <dd className="mt-0.5 font-mono text-[0.9375rem] tabular-nums text-fg">{it.fmt(val)}</dd>
            {a && (
              <dd className="font-mono text-2xs tabular-nums text-subtle">
                was {it.fmt(base)}
                {delta !== null && Math.abs(delta) >= 0.005 && ` · ${delta > 0 ? "+" : "−"}${Math.abs(delta * 100).toFixed(Math.abs(delta) < 0.1 ? 1 : 0)}%`}
              </dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}

/** Factual statements derived from the run, to explain why the charts look the way they do. */
function insights(r: CacheResult, baseline?: CacheResult): string[] {
  const s = r.summary;
  const out: string[] = [];
  const maxExp = Math.max(...r.series.expirations);
  if (maxExp > 0) {
    const i = r.series.expirations.indexOf(maxExp);
    out.push(
      `The largest expiry wave: ${maxExp.toLocaleString("en-US")} entries expired in the interval starting at ${r.series.t[i]}s${r.scenario.initialState === "warm-synchronized" && r.scenario.cache.ttlJitterPct === 0 && i <= Math.ceil((r.scenario.cache.ttlS * 1000) / r.series.bucketMs) ? ", because every key was written at the same moment with the same TTL" : ""}.`,
    );
  }
  const worst = r.episodes[0];
  if (s.duplicateFetches > 0 && worst) {
    out.push(
      `${s.duplicateFetches.toLocaleString("en-US")} fetches duplicated work already in flight. The worst refill was key ${worst.key}: ${worst.requests} requests missed${worst.end !== null ? ` during ${Math.round(worst.end - worst.start)} ms` : ""} and started ${worst.fetches} fetches for the same value.`,
    );
  } else if (r.scenario.cache.coalescing && s.coalesced > 0) {
    out.push(`Coalescing attached ${s.coalesced.toLocaleString("en-US")} misses to fetches already in flight, so no key was ever fetched twice at once.`);
  }
  if (s.staleHits > 0) out.push(`${s.staleHits.toLocaleString("en-US")} requests were served a stale value instead of waiting for a refill.`);
  if (s.rejectedFetches > 0) {
    out.push(`The origin queue reached its limit of ${r.scenario.origin.queueLimit}; ${s.rejectedFetches.toLocaleString("en-US")} fetches were rejected and their waiting requests failed.`);
  }
  if (s.timeouts > 0) out.push(`${s.timeouts.toLocaleString("en-US")} requests gave up after ${r.scenario.client.timeoutMs} ms. Their fetches kept running and still occupied origin capacity.`);
  if (baseline) {
    const b = baseline.summary;
    if (b.fetches > 0) out.push(`Against the baseline, origin fetches changed from ${b.fetches.toLocaleString("en-US")} to ${s.fetches.toLocaleString("en-US")} and peak in-flight fetches from ${b.peakOriginInFlight} to ${s.peakOriginInFlight}, on the identical request trace.`);
  }
  if (!out.length) out.push("The cache absorbed this traffic without notable refill contention.");
  return out;
}

function Explanation({ result, baseline, cursorMs, onSeek }: { result: CacheResult; baseline?: CacheResult; cursorMs: number; onSeek: (t: number) => void }) {
  const entries = result.log.filter((e) => e.t <= cursorMs);
  return (
    <div className="grid border-t border-line lg:grid-cols-2">
      <section className="px-3.5 py-3 lg:border-r lg:border-line">
        <h4 className="mb-2 text-xs font-medium text-fg">What happened</h4>
        <ul className="flex flex-col gap-1.5 text-[0.8125rem] leading-relaxed text-muted">
          {insights(result, baseline).map((s) => (
            <li key={s} className="flex gap-2">
              <span aria-hidden className="mt-[0.6rem] size-1 shrink-0 rounded-full bg-[var(--fg-subtle)]" />
              {s}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex min-h-0 flex-col border-t border-line px-3.5 py-3 lg:border-t-0">
        <h4 className="mb-2 flex items-baseline justify-between text-xs font-medium text-fg">
          Event log
          <span className="font-normal text-subtle">
            {entries.length} of {result.log.length}
            {result.logTruncated ? "+" : ""} up to cursor
          </span>
        </h4>
        <ol tabIndex={0} className="max-h-48 overflow-y-auto font-mono text-[11px] leading-5" aria-label="Simulation events">
          {entries.length === 0 && <li className="font-sans text-xs text-subtle">No notable events yet.</li>}
          {entries.map((e, i) => (
            <li key={i}>
              <button type="button" onClick={() => onSeek(e.t)} className="flex w-full gap-2 rounded-sm px-1 text-left hover:bg-hover">
                <span className="w-14 shrink-0 text-right tabular-nums text-subtle">{(e.t / 1000).toFixed(2)}s</span>
                <span className={cn("w-14 shrink-0", e.kind === "reject" || e.kind === "failure" || e.kind === "timeout" ? "text-danger" : "text-subtle")}>{e.kind}</span>
                <span className="min-w-0 flex-1 font-sans text-xs text-muted">{e.text}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function checkInvariants(r: CacheResult) {
  const s = r.summary;
  const L = s.littlesLaw;
  const littleOk = L.meanInFlight < 0.05 || Math.abs(L.meanInFlight - L.predicted) / L.meanInFlight < 0.05;
  return [
    { label: "Each request classified once", detail: `${s.hits + s.staleHits + s.misses} = ${s.arrivals}`, ok: s.hits + s.staleHits + s.misses === s.arrivals },
    { label: "Each request ends once", detail: `${s.succeeded} + ${s.errors} + ${s.timeouts} + ${s.pendingAtEnd} pending = ${s.arrivals}`, ok: s.succeeded + s.errors + s.timeouts + s.pendingAtEnd === s.arrivals },
    { label: "Origin limits respected", detail: `peak ${s.peakOriginInFlight} ≤ ${r.scenario.origin.concurrency} in flight, ${s.peakOriginQueue} ≤ ${r.scenario.origin.queueLimit} queued`, ok: s.peakOriginInFlight <= r.scenario.origin.concurrency && s.peakOriginQueue <= r.scenario.origin.queueLimit },
    ...(r.scenario.cache.coalescing ? [{ label: "No duplicate fetches with coalescing", detail: `${s.duplicateFetches} duplicates`, ok: s.duplicateFetches === 0 }] : []),
    { label: "Little's Law at the origin", detail: `L = ${L.meanInFlight.toFixed(2)}, λW = ${L.predicted.toFixed(2)}`, ok: littleOk },
    { label: "Ran to completion", detail: r.stop, ok: r.stop === "completed" },
  ];
}

function InvariantBadge({ result }: { result: CacheResult }) {
  const checks = checkInvariants(result);
  const failed = checks.filter((c) => !c.ok).length;
  return (
    <span className={cn("ml-auto inline-flex items-center gap-1 text-2xs font-normal", failed ? "text-danger" : "text-subtle")}>
      {failed ? <CircleAlert size={12} aria-hidden /> : <CircleCheck size={12} aria-hidden />}
      {failed ? `${failed} check${failed > 1 ? "s" : ""} failed` : `${checks.length} invariant checks passed`}
    </span>
  );
}

function ModelCard({ result }: { result: CacheResult }) {
  const checks = checkInvariants(result);
  return (
    <div className="grid gap-6 px-3.5 pb-4 pt-1 text-[0.8125rem] leading-relaxed lg:grid-cols-3">
      <div>
        <h5 className="mb-1.5 text-xs font-medium text-fg">Assumptions</h5>
        <p className="mb-2 text-muted">{cacheModelInfo.approach}</p>
        <ul className="flex list-disc flex-col gap-1 pl-4 text-muted marker:text-subtle">
          {cacheModelInfo.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
      <div>
        <h5 className="mb-1.5 text-xs font-medium text-fg">Limitations</h5>
        <ul className="flex list-disc flex-col gap-1 pl-4 text-muted marker:text-subtle">
          {cacheModelInfo.limitations.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
      <div>
        <h5 className="mb-1.5 text-xs font-medium text-fg">Checks on this run</h5>
        <ul className="flex flex-col gap-1.5">
          {checks.map((c) => (
            <li key={c.label} className="flex gap-2">
              {c.ok ? <CircleCheck size={13} className="mt-[3px] shrink-0 text-ok" aria-label="Passed" /> : <CircleAlert size={13} className="mt-[3px] shrink-0 text-danger" aria-label="Failed" />}
              <span>
                <span className="text-fg">{c.label}</span>
                <span className="block font-mono text-[11px] text-subtle">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-subtle">Determinism (same seed, same result) and analytical cases are verified by the automated test suite.</p>
      </div>
    </div>
  );
}
