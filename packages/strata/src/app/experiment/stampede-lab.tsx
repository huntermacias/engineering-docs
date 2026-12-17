"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NumberParam, ParamGroup, SelectParam, ToggleParam } from "../../components/simulation/controls";
import { clampStampede, simulateStampede, STAMPEDE_DEFAULTS, STAMPEDE_STRATEGIES, STRATEGY_NOTES, type SegmentKind, type StampedeParams, type StampedeResult, type StampedeStrategy } from "../../sim/models/stampede";
import { cn } from "../../ui/cn";

export interface RecordedRun {
  id: string;
  date: string;
  environment: string;
  synthetic: boolean;
  /** Model parameters these run conditions correspond to. */
  params: Partial<StampedeParams>;
  conditions: string;
  /** Recorded database queries. */
  queries?: number;
  requests?: number;
}

const fmt = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);

/** Segment groups drawn in the waterfall. Five groups, each with a distinct treatment, always with a legend. */
const GROUPS: { id: string; label: string; kinds: SegmentKind[]; className: string }[] = [
  { id: "cache", label: "Cache read or write", kinds: ["read", "write", "respond"], className: "fill-[var(--fg-subtle)]" },
  { id: "wait", label: "Waiting for another request's load", kinds: ["wait-flight", "wait-lock", "poll"], className: "fill-[color-mix(in_oklch,var(--accent-base)_38%,transparent)]" },
  { id: "pool", label: "Waiting for a database connection", kinds: ["wait-pool"], className: "fill-warn" },
  { id: "delay", label: "Artificial delay", kinds: ["delay"], className: "fill-[var(--border-strong)]" },
  { id: "query", label: "Database query", kinds: ["query"], className: "fill-accent" },
];
const groupOf = (k: SegmentKind) => GROUPS.find((g) => g.kinds.includes(k))!;

export function StampedeLab({ defaults, runs }: { defaults: Partial<StampedeParams>; runs: RecordedRun[] }) {
  const initial = useMemo(() => clampStampede({ ...STAMPEDE_DEFAULTS, ...defaults }), [defaults]);
  const [p, setP] = useState<StampedeParams>(initial);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const over: Partial<StampedeParams> = {};
    if (q.get("strategy")) over.strategy = q.get("strategy") as StampedeStrategy;
    if (q.get("replicas")) over.replicas = Number(q.get("replicas"));
    if (Object.keys(over).length) setP((x) => clampStampede({ ...x, ...over }));
  }, []);
  const set = <K extends keyof StampedeParams>(k: K, v: StampedeParams[K]) => setP((x) => clampStampede({ ...x, [k]: v }));
  const result = useMemo(() => simulateStampede(p), [p]);
  const comparison = useMemo(() => STAMPEDE_STRATEGIES.map((s) => ({ strategy: s, r: simulateStampede({ ...p, strategy: s }) })), [p]);
  const modelled = useMemo(() => runs.map((run) => ({ run, r: run.queries !== undefined ? simulateStampede({ ...p, ...run.params }) : undefined })), [runs, p]);
  const changed = (k: keyof StampedeParams) => p[k] !== initial[k];
  const note = STRATEGY_NOTES[p.strategy];

  return (
    <div>
      <div className="mb-5 flex items-start gap-3 rounded-md border border-dashed border-line-strong px-4 py-3 text-[0.8125rem] leading-relaxed text-muted" role="note">
        <span className="mt-0.5 shrink-0 rounded-sm bg-inset px-1.5 py-0.5 font-mono text-2xs font-medium text-fg">MODEL</span>
        <p>
          <span className="font-medium text-fg">Illustrative, not evidence.</span> This model follows each request through a cache-aside read with round-number timings. It shows how the mechanism behaves under the assumptions you set. It never counts as a run, and nothing here changes what the catalog says about Halden.
        </p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
        <div className="self-start rounded-lg border border-line bg-raised">
          <ParamGroup title="Miss handling">
            <SelectParam label="Strategy" value={p.strategy} options={STAMPEDE_STRATEGIES.map((s) => ({ value: s, label: STRATEGY_NOTES[s].label }))} onChange={(v) => set("strategy", v)} changed={changed("strategy")} />
            <SelectParam label="Cache before" value={p.cacheState} options={[{ value: "cold", label: "Empty" }, { value: "expired", label: "Just expired" }, { value: "warm", label: "Present" }]} onChange={(v) => set("cacheState", v)} changed={changed("cacheState")} help="Just expired keeps a stale copy readable, which only stale-while-revalidate uses." />
          </ParamGroup>
          <ParamGroup title="Traffic">
            <NumberParam label="Requests" value={p.requests} onChange={(v) => set("requests", v)} min={1} max={500} changed={changed("requests")} />
            <SelectParam label="Arrival" value={p.pattern} options={[{ value: "burst", label: "All at once" }, { value: "sequential", label: "One after another" }]} onChange={(v) => set("pattern", v)} changed={changed("pattern")} />
            <NumberParam label="Arrival spread" unit="ms" value={p.spreadMs} onChange={(v) => set("spreadMs", v)} min={0} max={2000} changed={changed("spreadMs")} help="How long it takes the whole burst to arrive." />
            <NumberParam label="Instances" value={p.replicas} onChange={(v) => set("replicas", v)} min={1} max={12} changed={changed("replicas")} help="Requests are spread round-robin. Each instance has its own memory, locks and connection pool." />
          </ParamGroup>
          <ParamGroup title="Load">
            <NumberParam label="Delay before query" unit="ms" value={p.delayMs} onChange={(v) => set("delayMs", v)} min={0} max={5000} log={false} step={10} changed={changed("delayMs")} />
            <ToggleParam label="Delay holds a connection" value={p.delayHoldsConnection} onChange={(v) => set("delayHoldsConnection", v)} changed={changed("delayHoldsConnection")} help="Off: the delay is a sleep before the query, as in the experiment. On: the query itself is slow and holds a connection the whole time." />
            <NumberParam label="Pool size" value={p.poolSize} onChange={(v) => set("poolSize", v)} min={1} max={50} changed={changed("poolSize")} />
            <NumberParam label="Pool timeout" unit="ms" value={p.poolTimeoutMs} onChange={(v) => set("poolTimeoutMs", v)} min={100} max={10000} step={100} changed={changed("poolTimeoutMs")} />
          </ParamGroup>
          <div className="border-t border-line px-3.5 py-2.5">
            <button type="button" onClick={() => setP(initial)} className="inline-flex items-center gap-1.5 text-xs text-subtle hover:text-fg">
              <RotateCcw size={12} aria-hidden /> Reset to the experiment's conditions
            </button>
          </div>
        </div>

        <div className="min-w-0">
          <Headline r={result} />
          <p className="mt-3 max-w-[46rem] text-[0.8125rem] leading-relaxed text-muted">
            <span className="font-medium text-fg">{note.label}.</span> {note.does} <span className="text-subtle">It does not {note.doesNot.charAt(0).toLowerCase() + note.doesNot.slice(1)}</span>
          </p>
          <Waterfall r={result} />
        </div>
      </div>

      <h3 className="mb-2 mt-10 text-[0.9375rem] font-semibold">Every strategy under these conditions</h3>
      <p className="mb-3 max-w-[46rem] text-[0.8125rem] leading-relaxed text-muted">The same traffic and load with each way of handling a miss. Select a row to draw it above.</p>
      <div className="overflow-x-auto rounded-lg border border-line" tabIndex={0} role="region" aria-label="Strategy comparison">
        <table className="w-full min-w-[44rem] border-collapse text-[0.8125rem]">
          <thead>
            <tr className="border-b border-line text-left text-2xs text-subtle">
              <th scope="col" className="px-3 py-2 font-medium">Strategy</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">Queries</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">p95</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">Errors</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">Stale answers</th>
              <th scope="col" className="px-3 py-2 font-medium">What it does not do</th>
            </tr>
          </thead>
          <tbody>
            {comparison.map(({ strategy, r }) => {
              const active = strategy === p.strategy;
              return (
                <tr key={strategy} className={cn("cursor-pointer border-b border-line last:border-0", active ? "bg-accent-soft" : "hover:bg-hover")} onClick={() => set("strategy", strategy)}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <button type="button" className={cn("text-left", active ? "font-medium text-fg" : "text-fg")} aria-pressed={active} onClick={() => set("strategy", strategy)}>
                      {STRATEGY_NOTES[strategy].label}
                    </button>
                  </th>
                  <td className="px-3 py-2 text-right font-mono text-xs tabular-nums">{r.queries + r.backgroundQueries}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs tabular-nums">{fmt(r.p95)}</td>
                  <td className={cn("px-3 py-2 text-right font-mono text-xs tabular-nums", r.errors ? "text-danger" : "text-subtle")}>{r.errors}</td>
                  <td className={cn("px-3 py-2 text-right font-mono text-xs tabular-nums", r.stale ? "text-warn" : "text-subtle")}>{r.stale}</td>
                  <td className="px-3 py-2 text-xs leading-relaxed text-muted">{STRATEGY_NOTES[strategy].doesNot}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {modelled.some((m) => m.r) && (
        <>
          <h3 className="mb-2 mt-10 text-[0.9375rem] font-semibold">Recorded runs beside the model</h3>
          <p className="mb-3 max-w-[46rem] text-[0.8125rem] leading-relaxed text-muted">
            Each run's conditions fed into the model, with the other settings as set above. Agreement does not make the model evidence. A difference means the model leaves something out, or the run measured something the model does not have.
          </p>
          <div className="overflow-x-auto rounded-lg border border-line" tabIndex={0} role="region" aria-label="Recorded runs compared with the model">
            <table className="w-full min-w-[40rem] border-collapse text-[0.8125rem]">
              <thead>
                <tr className="border-b border-line text-left text-2xs text-subtle">
                  <th scope="col" className="px-3 py-2 font-medium">Run</th>
                  <th scope="col" className="px-3 py-2 font-medium">Conditions</th>
                  <th scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">Recorded queries</th>
                  <th scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">Model</th>
                  <th scope="col" className="px-3 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {modelled
                  .filter((m) => m.r)
                  .map(({ run, r }) => {
                    const model = r!.queries + r!.backgroundQueries;
                    const diff = model - run.queries!;
                    return (
                      <tr key={run.id} className="border-b border-line last:border-0">
                        <th scope="row" className="px-3 py-2 text-left font-normal">
                          <a href={`#run-${run.id}`} className="font-mono text-xs text-fg underline decoration-[var(--border-strong)] underline-offset-2">
                            {run.id}
                          </a>
                          <span className="ml-1.5 text-2xs text-subtle">{run.environment}{run.synthetic ? " · synthetic" : ""}</span>
                        </th>
                        <td className="px-3 py-2 text-xs text-muted">{run.conditions}</td>
                        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums text-fg">{run.queries}</td>
                        <td className="px-3 py-2 text-right font-mono text-xs tabular-nums">
                          {model}
                          <span className={cn("ml-1.5 text-2xs", Math.abs(diff) <= Math.max(1, run.queries! * 0.1) ? "text-subtle" : "text-warn")}>{diff === 0 ? "same" : `${diff > 0 ? "+" : ""}${diff}`}</span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => setP((x) => clampStampede({ ...x, ...run.params }))} className="whitespace-nowrap text-xs text-subtle underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                            Load these conditions
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Headline({ r }: { r: StampedeResult }) {
  const total = r.queries + r.backgroundQueries;
  return (
    <div aria-live="polite">
      <p className="text-[1.375rem] font-semibold leading-tight tracking-[-0.02em] text-fg">
        <span className="tabular-nums">{total}</span> database quer{total === 1 ? "y" : "ies"} for <span className="tabular-nums">{r.params.requests}</span> request{r.params.requests === 1 ? "" : "s"}
        {r.params.replicas > 1 && <span className="text-muted"> on {r.params.replicas} instances</span>}
      </p>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[0.8125rem]">
        {[
          ["Hits", r.hits],
          ["Waited for a load", r.waited],
          ["Served stale", r.stale],
          ["Errors", r.errors],
          ["Median", fmt(r.p50)],
          ["p95", fmt(r.p95)],
          ["Peak connections", r.peakConnections],
        ].map(([k, v]) => (
          <div key={k as string}>
            <dt className="text-2xs text-subtle">{k}</dt>
            <dd className={cn("font-mono tabular-nums", k === "Errors" && Number(v) > 0 ? "text-danger" : "text-fg")}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Waterfall({ r }: { r: StampedeResult }) {
  const rows = r.requests.length > 120 ? r.requests.filter((_, i) => i % Math.ceil(r.requests.length / 120) === 0) : r.requests;
  const rowH = rows.length > 60 ? 3 : rows.length > 30 ? 5 : 8;
  const gap = rows.length > 60 ? 1 : 2;
  const end = Math.max(r.duration, 1);
  const W = 1000;
  const H = rows.length * (rowH + gap);
  const x = (t: number) => (t / end) * W;
  const ticks = niceTicks(end);
  return (
    <figure className="mt-6">
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-subtle">
        <span className="font-medium text-muted">Every request, arrival to response{rows.length < r.requests.length ? ` (every ${Math.ceil(r.requests.length / 120)}th shown)` : ""}</span>
        {GROUPS.map((g) => (
          <span key={g.id} className="inline-flex items-center gap-1.5">
            <svg width="10" height="8" aria-hidden>
              <rect width="10" height="8" rx="1.5" className={g.className} />
            </svg>
            {g.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <svg width="8" height="8" aria-hidden>
            <circle cx="4" cy="4" r="3" className="fill-danger" />
          </svg>
          Error
        </span>
      </figcaption>
      <div className="rounded-lg border border-line bg-inset px-3 pb-2 pt-3">
        <svg viewBox={`0 0 ${W} ${H + 18}`} className="block h-auto w-full" preserveAspectRatio="none" role="img" aria-label={`${r.requests.length} requests over ${fmt(end)}. ${r.queries} queried the database, ${r.waited} waited for another request's load, ${r.hits} were cache hits, ${r.errors} failed.`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={0} y2={H} className="stroke-[var(--border)]" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {rows.map((req, i) => {
            const y = i * (rowH + gap);
            return (
              <g key={req.id}>
                {req.segments.map((s, j) => {
                  const w = Math.max(x(s.end) - x(s.start), s.kind === "query" ? 2 : 0.6);
                  return <rect key={j} x={x(s.start)} y={y} width={w} height={rowH} rx={Math.min(1.5, rowH / 2)} className={groupOf(s.kind).className} />;
                })}
                {req.outcome === "error" && <rect x={x(req.end) - 3} y={y} width={4} height={rowH} className="fill-danger" />}
              </g>
            );
          })}
        </svg>
        <div className="relative mt-1 h-4 font-mono text-[10px] text-subtle" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: `${(t / end) * 100}%` }}>
              {fmt(t)}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

function niceTicks(end: number) {
  const raw = end / 5;
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-6)));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? pow * 10;
  const out: number[] = [];
  for (let t = 0; t <= end * 0.98; t += step) out.push(t);
  return out;
}
