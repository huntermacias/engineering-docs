"use client";

import { ChevronLeft, ChevronRight, Link2, Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../ui/cn";
import type { JourneySpec, JourneyStep } from "./journey-spec";
import { emitTopologyHighlight } from "./topology-view";

const ROW = 34;
const HEAD = 44;
const PAD_X = 12;

function fmtMs(ms: number) {
  if (ms >= 1000) return `${(ms / 1000).toFixed(ms >= 10_000 ? 0 : 2)} s`;
  if (ms >= 10) return `${Math.round(ms)} ms`;
  return `${ms.toFixed(1).replace(/\.0$/, "")} ms`;
}

const provenanceLabel = { observed: "Observed timings", modeled: "Modeled timings", illustrative: "Illustrative timings" } as const;

export function JourneyView({ spec, linkTo }: { spec: JourneySpec; linkTo?: string }) {
  const [scenarioId, setScenarioId] = useState(spec.scenarios[0]!.id);
  const scenario = spec.scenarios.find((s) => s.id === scenarioId) ?? spec.scenarios[0]!;
  const steps = scenario.steps;
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => entry && setWidth(Math.max(320, Math.floor(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setActive(0);
    setPlaying(false);
  }, [scenarioId]);

  useEffect(() => {
    if (!playing) return;
    if (active >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setActive((a) => a + 1), 1300);
    return () => clearTimeout(t);
  }, [playing, active, steps.length]);

  const step = steps[active]!;
  useEffect(() => {
    if (!linkTo || !interacted) return;
    emitTopologyHighlight({
      linkId: linkTo,
      nodes: step.from === step.to ? [step.from] : [step.from, step.to],
      edges: step.from === step.to ? [] : [[step.from, step.to]],
      label: `${active + 1}. ${step.label}`,
    });
  }, [linkTo, interacted, step, active]);

  useEffect(() => () => {
    if (linkTo) emitTopologyHighlight({ linkId: linkTo, clear: true });
  }, [linkTo]);

  const go = useCallback(
    (i: number) => {
      setInteracted(true);
      setActive(Math.max(0, Math.min(steps.length - 1, i)));
    },
    [steps.length],
  );

  const offsets = useMemo(() => {
    let acc = 0;
    return steps.map((s) => {
      const start = acc;
      acc += s.durationMs ?? 0;
      return start;
    });
  }, [steps]);
  const total = steps.reduce((a, s) => a + (s.durationMs ?? 0), 0);
  const hasTimings = steps.some((s) => s.durationMs !== undefined);

  const lanes = spec.participants;
  const laneW = (width - PAD_X * 2) / lanes.length;
  const laneX = (id: string) => PAD_X + laneW * lanes.findIndex((p) => p.id === id) + laneW / 2;
  const height = HEAD + steps.length * ROW + 14;

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      go(active + 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      go(active - 1);
    } else if (e.key === "Home") go(0);
    else if (e.key === "End") go(steps.length - 1);
  };

  const tool = "inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent";

  return (
    <figure data-component="journey" className="not-prose overflow-hidden rounded-lg border border-line bg-bg" aria-label={spec.title}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-2 py-1.5">
        <span className="mr-auto truncate px-1.5 text-xs font-medium text-fg">{spec.title}</span>
        {spec.scenarios.length > 1 && (
          <div role="tablist" aria-label="Scenario" className="flex h-7 items-center rounded-md border border-line p-0.5">
            {spec.scenarios.map((s) => (
              <button
                key={s.id}
                role="tab"
                aria-selected={s.id === scenarioId}
                onClick={() => {
                  setInteracted(true);
                  setScenarioId(s.id);
                }}
                className={cn("h-6 rounded-sm px-2 text-xs font-medium text-subtle transition-colors hover:text-fg", s.id === scenarioId && "bg-active text-fg")}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center">
          <button type="button" className={tool} onClick={() => go(active - 1)} disabled={active === 0} aria-label="Previous step">
            <ChevronLeft size={15} />
          </button>
          <span className="min-w-[4.5rem] text-center font-mono text-2xs tabular-nums text-subtle" aria-live="polite">
            {active + 1} / {steps.length}
          </span>
          <button type="button" className={tool} onClick={() => go(active + 1)} disabled={active === steps.length - 1} aria-label="Next step">
            <ChevronRight size={15} />
          </button>
          <button
            type="button"
            className={tool}
            onClick={() => {
              setInteracted(true);
              if (active >= steps.length - 1) setActive(0);
              setPlaying((p) => !p);
            }}
            aria-label={playing ? "Pause" : "Play through steps"}
          >
            {playing ? <Pause size={14} /> : active >= steps.length - 1 ? <RotateCcw size={13} /> : <Play size={14} />}
          </button>
        </div>
      </div>

      {scenario.summary && <p className="border-b border-line px-3.5 py-2 text-[0.8125rem] text-muted">{scenario.summary}</p>}

      <div ref={wrapRef} role="group" tabIndex={0} onKeyDown={onKey} className="relative outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-inset" aria-label="Sequence diagram. Use arrow keys to move between steps.">
        <svg width={width} height={height} role="img" aria-hidden className="block select-none">
          {lanes.map((p) => {
            const x = laneX(p.id);
            const involved = step.from === p.id || step.to === p.id;
            return (
              <g key={p.id}>
                <line x1={x} x2={x} y1={HEAD - 6} y2={height - 6} stroke="var(--border)" strokeDasharray="2 3" />
                <text x={x} y={20} textAnchor="middle" fontSize={11.5} fontWeight={500} fill={involved ? "var(--fg)" : "var(--fg-muted)"} style={{ transition: "fill 150ms" }}>
                  {truncate(p.label, Math.floor(laneW / 6.6))}
                </text>
                {p.kind && (
                  <text x={x} y={33} textAnchor="middle" fontSize={10} fill="var(--fg-subtle)">
                    {p.kind}
                  </text>
                )}
              </g>
            );
          })}
          {steps.map((s, i) => (
            <StepArrow key={i} step={s} index={i} y={HEAD + i * ROW + ROW / 2 + 4} x1={laneX(s.from)} x2={laneX(s.to)} state={i === active ? "active" : i < active ? "past" : "future"} laneW={laneW} onSelect={() => go(i)} />
          ))}
        </svg>
      </div>

      <div className="grid gap-x-6 gap-y-3 border-t border-line px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p className="text-[0.875rem] font-medium text-fg">
            <span className="mr-2 font-mono text-xs text-subtle">{String(active + 1).padStart(2, "0")}</span>
            {step.label}
          </p>
          <p className="mt-0.5 text-xs text-subtle">
            {lanes.find((p) => p.id === step.from)?.label}
            {step.from !== step.to && (
              <>
                {" "}
                → {lanes.find((p) => p.id === step.to)?.label}
              </>
            )}
            {step.kind !== "request" && <span className="ml-1.5">· {step.kind}</span>}
          </p>
          {step.code && <code className="mt-2 inline-block rounded-sm border border-line bg-inset px-1.5 py-0.5 font-mono text-[0.75rem] text-fg">{step.code}</code>}
          {step.detail && <p className="mt-2 max-w-[44rem] text-[0.8125rem] leading-relaxed text-muted">{step.detail}</p>}
        </div>
        {hasTimings && (
          <dl className="flex gap-5 text-right sm:flex-col sm:gap-1">
            <div>
              <dt className="text-2xs text-subtle">Step</dt>
              <dd className="font-mono text-[0.8125rem] tabular-nums text-fg">{step.durationMs !== undefined ? fmtMs(step.durationMs) : "—"}</dd>
            </div>
            <div>
              <dt className="text-2xs text-subtle">Elapsed</dt>
              <dd className="font-mono text-[0.8125rem] tabular-nums text-muted">{fmtMs(offsets[active]! + (step.durationMs ?? 0))}</dd>
            </div>
          </dl>
        )}
      </div>

      {hasTimings && total > 0 && (
        <div className="border-t border-line px-4 pb-3 pt-2.5">
          <div className="mb-1.5 flex items-center justify-between text-2xs text-subtle">
            <span>
              Time per step · {provenanceLabel[spec.timings]}
              {spec.timingsNote && <span className="ml-1">({spec.timingsNote})</span>}
            </span>
            <span className="font-mono tabular-nums">{fmtMs(total)} total</span>
          </div>
          <div className="relative flex h-5 overflow-hidden rounded-sm bg-inset" role="list" aria-label="Waterfall">
            {steps.map((s, i) => {
              const w = ((s.durationMs ?? 0) / total) * 100;
              if (w <= 0) return null;
              return (
                <button
                  key={i}
                  role="listitem"
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Step ${i + 1}: ${s.label}, ${fmtMs(s.durationMs ?? 0)}`}
                  title={`${i + 1}. ${s.label} · ${fmtMs(s.durationMs ?? 0)}`}
                  className={cn(
                    "h-full border-r border-bg transition-colors last:border-r-0",
                    i === active ? "bg-accent" : i < active ? "bg-[color-mix(in_oklch,var(--fg)_32%,transparent)]" : "bg-[color-mix(in_oklch,var(--fg)_12%,transparent)] hover:bg-[color-mix(in_oklch,var(--fg)_22%,transparent)]",
                  )}
                  style={{ width: `${w}%`, minWidth: 2 }}
                />
              );
            })}
          </div>
        </div>
      )}
      {linkTo && (
        <figcaption className="flex items-center gap-1.5 border-t border-line px-4 py-2 text-2xs text-subtle">
          <Link2 size={11} aria-hidden /> Stepping through this journey highlights each hop in the linked topology diagram.
        </figcaption>
      )}
      <ol className="sr-only">
        {steps.map((s, i) => (
          <li key={i}>
            {lanes.find((p) => p.id === s.from)?.label} to {lanes.find((p) => p.id === s.to)?.label}: {s.label}
            {s.durationMs !== undefined ? `, ${fmtMs(s.durationMs)}` : ""}
          </li>
        ))}
      </ol>
    </figure>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s;
}

function StepArrow({ step, index, y, x1, x2, state, laneW, onSelect }: { step: JourneyStep; index: number; y: number; x1: number; x2: number; state: "active" | "past" | "future"; laneW: number; onSelect: () => void }) {
  const color = state === "active" ? "var(--accent)" : state === "past" ? "var(--fg-muted)" : "var(--border-strong)";
  const textColor = state === "active" ? "var(--fg)" : state === "past" ? "var(--fg-muted)" : "var(--fg-subtle)";
  const dashed = step.kind === "response" || step.kind === "async";
  const self = x1 === x2;
  const dir = x2 >= x1 ? 1 : -1;
  const head = 5;
  const labelMax = Math.max(8, Math.floor((self ? laneW * 0.9 : Math.abs(x2 - x1) - 16) / 6.2));
  return (
    <g onClick={onSelect} className="cursor-pointer" style={{ transition: "opacity 150ms" }}>
      <rect x={Math.min(x1, x2) - 10} y={y - ROW / 2 - 2} width={Math.abs(x2 - x1) + (self ? 60 : 20)} height={ROW} fill={state === "active" ? "color-mix(in oklch, var(--accent-base) 7%, transparent)" : "transparent"} rx={4} />
      {self ? (
        <>
          <path d={`M ${x1} ${y - 6} h 22 v 12 h -18`} fill="none" stroke={color} strokeWidth={state === "active" ? 1.75 : 1.25} />
          <path d={`M ${x1 + 4} ${y + 6} l ${head} ${-head * 0.7} v ${head * 1.4} z`} fill={color} />
          <text x={x1 + 28} y={y + 3.5} fontSize={11} fill={textColor}>
            {truncate(step.label, labelMax)}
          </text>
        </>
      ) : (
        <>
          <line x1={x1} x2={x2 - dir * (head + 1)} y1={y} y2={y} stroke={color} strokeWidth={state === "active" ? 1.75 : 1.25} strokeDasharray={dashed ? "4 3" : undefined} />
          {step.kind === "async" ? (
            <path d={`M ${x2 - dir * head * 1.6} ${y - head} L ${x2} ${y} L ${x2 - dir * head * 1.6} ${y + head}`} fill="none" stroke={color} strokeWidth={1.25} />
          ) : (
            <path d={`M ${x2} ${y} l ${-dir * head * 1.6} ${-head} v ${head * 2} z`} fill={color} />
          )}
          <text x={(x1 + x2) / 2} y={y - 6} textAnchor="middle" fontSize={11} fill={textColor}>
            {truncate(step.label, labelMax)}
          </text>
        </>
      )}
      <text x={6} y={y + 3.5} fontSize={9.5} fill="var(--fg-subtle)" fontFamily="var(--font-mono)">
        {index + 1}
      </text>
    </g>
  );
}
