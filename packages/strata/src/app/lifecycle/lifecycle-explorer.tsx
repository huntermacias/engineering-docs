"use client";

import { ArrowRight, ChevronLeft, ChevronRight, FlaskConical, GitCompareArrows, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Stage } from "../../content/facets";
import { cn } from "../../ui/cn";
import { Kbd, Tag } from "../../ui/primitives";

export interface LifecycleLane {
  key: string;
  entity: string;
  entityName: string;
  part?: string;
  label: string;
  kind?: string;
  icon?: string;
  url: string;
}

export interface LifecycleStep {
  index: number;
  lane: string;
  from?: string;
  kind: Stage["kind"];
  title: string;
  detail?: string;
  decision?: string;
  ms?: number;
  /** Milliseconds since the request arrived, at the end of this step. */
  at: number;
  data?: Stage["data"];
  cache?: { key: string; url?: string; before: string; after: string };
  provenance: { state: "designed" | "predicted" } | { state: "recorded"; run: { label: string; url: string; date: string; environment: string; synthetic: boolean; version?: string; experiment: string } };
  rules: { id: string; text: string }[];
}

export interface LifecycleSituation {
  id: string;
  label: string;
  when: string;
  group: string;
  status: number;
  error?: { code: string; url: string };
  latencyMs?: number;
  steps: LifecycleStep[];
  totalMs: number;
  cacheBefore?: string;
  cacheAfter?: string;
  queries: number;
  predicted: boolean;
  recorded: boolean;
  coverage: { level: number; max: number; label: string; headline: string };
  experiment?: { name: string; url: string; status: string; runs: number };
  failure?: { target: string; owner: string; designed?: string; mode?: string; state: string; headline: string; experiments: { name: string; url: string; status: string }[] };
}

interface Props {
  endpoint: { id: string; name: string; url: string };
  lanes: LifecycleLane[];
  situations: LifecycleSituation[];
  groups: { id: string; label: string }[];
}

const statusTone = (s: number) => (s >= 500 ? "text-danger" : s >= 400 ? "text-warn" : "text-ok");
const fmtMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 10_000 ? 0 : 2)} s` : ms >= 10 ? `${Math.round(ms)} ms` : `${Number(ms.toFixed(2))} ms`);

function readUrl() {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  return { situation: q.get("situation") ?? undefined, step: q.get("step") ? Number(q.get("step")) : undefined, compare: q.get("compare") ?? undefined };
}

export function LifecycleExplorer({ endpoint, lanes, situations, groups }: Props) {
  const byId = useMemo(() => new Map(situations.map((s) => [s.id, s])), [situations]);
  const [aId, setA] = useState(situations[0]!.id);
  const [bId, setB] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const u = readUrl();
    if (u.situation && byId.has(u.situation)) setA(u.situation);
    if (u.compare && byId.has(u.compare)) {
      setB(u.compare);
      setComparing(true);
    }
    if (u.step !== undefined && Number.isFinite(u.step)) setStep(Math.max(0, u.step - 1));
  }, [byId]);

  const a = byId.get(aId)!;
  const b = bId ? byId.get(bId) : undefined;
  const current = Math.min(step, a.steps.length - 1);

  useEffect(() => {
    const q = new URLSearchParams();
    q.set("situation", aId);
    if (comparing && bId) q.set("compare", bId);
    else if (current > 0) q.set("step", String(current + 1));
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  }, [aId, bId, comparing, current]);

  const go = useCallback((n: number) => setStep(Math.max(0, Math.min(a.steps.length - 1, n))), [a.steps.length]);

  useEffect(() => {
    if (!playing) return;
    if (current >= a.steps.length - 1) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => go(current + 1), 1100);
    return () => window.clearTimeout(t);
  }, [playing, current, a.steps.length, go]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-step="${current}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [current]);

  const pick = (id: string) => {
    if (comparing && id !== aId) setB(id);
    else {
      setA(id);
      setStep(0);
      setPlaying(false);
    }
  };

  const onKey = (ev: KeyboardEvent) => {
    const k = ev.key;
    if (k === "ArrowDown" || k === "ArrowRight" || k === "j") go(current + 1);
    else if (k === "ArrowUp" || k === "ArrowLeft" || k === "k") go(current - 1);
    else if (k === "Home") go(0);
    else if (k === "End") go(a.steps.length - 1);
    else return;
    ev.preventDefault();
  };

  return (
    <div className="mt-8">
      <SituationPicker situations={situations} groups={groups} aId={aId} bId={comparing ? bId : null} onPick={pick} />
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-subtle">
        <button
          type="button"
          onClick={() => {
            setComparing((c) => !c);
            if (!bId) setB(situations.find((s) => s.id !== aId)!.id);
          }}
          aria-pressed={comparing}
          className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-colors", comparing ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-muted hover:bg-hover hover:text-fg")}
        >
          <GitCompareArrows size={13} aria-hidden />
          {comparing ? "Stop comparing" : "Compare two situations"}
        </button>
        {comparing && <span>Select a situation above to set it as B.</span>}
        {!comparing && (
          <span className="hidden items-center gap-1 sm:inline-flex">
            Step with <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> or <Kbd>j</Kbd>
            <Kbd>k</Kbd> once the steps have focus
          </span>
        )}
      </div>

      {comparing && b ? (
        <Comparison a={a} b={b} lanes={lanes} onOpen={(sid, i) => { setComparing(false); setA(sid); setStep(i); }} />
      ) : (
        <>
          <Summary s={a} onJump={go} current={current} />
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_27rem]">
            <div className="min-w-0">
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-[0.9375rem] font-semibold">Steps</h2>
                <span className="text-xs text-subtle">
                  {a.steps.length} steps through {new Set(a.steps.map((s) => s.lane.split("/")[0])).size} components
                </span>
                <div className="ml-auto flex items-center gap-1">
                  <button type="button" onClick={() => go(current - 1)} disabled={current === 0} className="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg disabled:opacity-40" aria-label="Previous step">
                    <ChevronLeft size={15} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (current >= a.steps.length - 1) setStep(0);
                      setPlaying((p) => !p);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted hover:bg-hover hover:text-fg"
                    aria-label={playing ? "Pause" : "Play through the steps"}
                  >
                    {playing ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
                    {playing ? "Pause" : "Play"}
                  </button>
                  <button type="button" onClick={() => go(current + 1)} disabled={current === a.steps.length - 1} className="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg disabled:opacity-40" aria-label="Next step">
                    <ChevronRight size={15} aria-hidden />
                  </button>
                </div>
              </div>
              <Sequence lanes={lanes} steps={a.steps} current={current} onSelect={go} onKey={onKey} listRef={listRef} label={`Steps for ${a.label}`} />
            </div>
            <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
              <Inspector step={a.steps[current]!} n={current} total={a.steps.length} lanes={lanes} onPrev={() => go(current - 1)} onNext={() => go(current + 1)} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SituationPicker({ situations, groups, aId, bId, onPick }: { situations: LifecycleSituation[]; groups: Props["groups"]; aId: string; bId: string | null; onPick: (id: string) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-4 border-y border-line py-4 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Situations">
      {groups.map((g) => (
        <div key={g.id} className="min-w-0">
          <p className="mb-1.5 text-2xs font-medium text-subtle">{g.label}</p>
          <ul className="flex flex-col">
            {situations
              .filter((s) => s.group === g.id)
              .map((s) => {
                const isA = s.id === aId;
                const isB = s.id === bId;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onPick(s.id)}
                      aria-pressed={isA || isB}
                      className={cn(
                        "group flex w-full items-center gap-2 rounded-md border-l-2 py-1.5 pl-2.5 pr-2 text-left text-[0.8125rem] transition-colors",
                        isA ? "border-accent bg-accent-soft text-fg" : isB ? "border-fg bg-hover text-fg" : "border-transparent text-muted hover:bg-hover hover:text-fg",
                      )}
                    >
                      {(isA || isB) && bId && <span className="font-mono text-2xs font-semibold text-subtle">{isA ? "A" : "B"}</span>}
                      <span className="min-w-0 flex-1 truncate">{s.label}</span>
                      {s.predicted && <span className="size-[7px] shrink-0 rounded-full border border-dashed border-warn" title="Contains predicted steps" aria-label="Contains predicted steps" role="img" />}
                      {s.recorded && <span className="size-[7px] shrink-0 rounded-full bg-ok" title="Contains recorded steps" aria-label="Contains recorded steps" role="img" />}
                      <span className={cn("font-mono text-2xs tabular-nums", isA || isB ? "text-fg" : statusTone(s.status))}>{s.status}</span>
                      <span className="w-12 text-right font-mono text-2xs tabular-nums text-subtle">{fmtMs(s.totalMs)}</span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Summary({ s, onJump, current }: { s: LifecycleSituation; onJump: (n: number) => void; current: number }) {
  const total = s.steps.reduce((t, x) => t + (x.ms ?? 0), 0) || 1;
  return (
    <section aria-label="Situation summary" className="mt-6">
      <p className="max-w-[52rem] text-[1.0625rem] leading-relaxed text-fg">{s.when}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 text-[0.8125rem] sm:grid-cols-3 lg:grid-cols-5">
        <Fact label="Outcome">
          <span className={cn("font-mono font-medium", statusTone(s.status))}>{s.status}</span>
          {s.error && (
            <Link href={s.error.url} className="ml-2 font-mono text-xs text-muted underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
              {s.error.code}
            </Link>
          )}
        </Fact>
        <Fact label="Time inside Halden">{fmtMs(s.totalMs)}</Fact>
        <Fact label="Database queries">{s.queries === 0 ? "none" : s.queries}</Fact>
        <Fact label="Cache before → after">
          {s.cacheBefore ? (
            <span className="text-muted">
              <span className="text-fg">{s.cacheBefore.split(" · ")[0]}</span> → <span className="text-fg">{s.cacheAfter?.split(" · ")[0]}</span>
            </span>
          ) : (
            "not used"
          )}
        </Fact>
        <Fact label="Checked by tests">
          <span title={s.coverage.headline}>{s.coverage.label}</span>
        </Fact>
      </dl>
      <div className="mt-5">
        <p className="mb-1.5 text-2xs font-medium text-subtle">Where the time goes</p>
        <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-[3px]" role="group" aria-label="Time spent in each step">
          {s.steps.map((x, i) => {
            const w = ((x.ms ?? 0) / total) * 100;
            if (w < 0.6) return null;
            return (
              <button
                key={x.index}
                type="button"
                onClick={() => onJump(i)}
                style={{ width: `${w}%` }}
                className={cn("h-full min-w-[3px] transition-colors", i === current ? "bg-accent" : x.provenance.state === "predicted" ? "bg-[repeating-linear-gradient(135deg,var(--warn)_0_3px,transparent_3px_6px)]" : "bg-fg/70 hover:bg-fg")}
                aria-label={`Step ${i + 1}, ${x.title}: ${fmtMs(x.ms ?? 0)}`}
                title={`${x.title}: ${fmtMs(x.ms ?? 0)}`}
              />
            );
          })}
        </div>
        <p className="mt-1.5 text-2xs text-subtle">Typical times written by the owners unless a step says it was recorded. Steps under 1% of the total are not drawn.</p>
      </div>
      {(s.experiment || s.failure) && (
        <div className="mt-5 grid gap-4 border-l-2 border-line-strong pl-4 text-[0.8125rem] leading-relaxed">
          {s.experiment && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
              <FlaskConical size={14} className="text-subtle" aria-hidden />
              One request cannot show this. It is investigated in
              <Link href={s.experiment.url} className="font-medium text-fg underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--fg-muted)]">
                {s.experiment.name}
              </Link>
              <span className="text-subtle">
                ({s.experiment.status}, {s.experiment.runs} recorded run{s.experiment.runs === 1 ? "" : "s"})
              </span>
              <Link href={`${s.experiment.url}#model`} className="inline-flex items-center gap-1 text-xs text-subtle hover:text-fg">
                Open the model <ArrowRight size={11} aria-hidden />
              </Link>
            </p>
          )}
          {s.failure && (
            <div className="text-muted">
              <p>
                <span className="text-fg">Designed:</span> if {s.failure.target} fails, {s.failure.owner} {s.failure.mode === "fallback" ? "falls back" : s.failure.mode === "degrade" ? "degrades" : s.failure.mode === "fail" ? "fails" : s.failure.mode}. {s.failure.designed}
              </p>
              <p className="mt-1">
                <span className="text-fg">Evidence:</span> {s.failure.headline}
                {s.predicted && <span className="text-warn"> The steps below that differ from the design are predicted from the code, not observed.</span>}
              </p>
              {s.failure.experiments.length > 0 && (
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5">
                  <span className="text-fg">Investigation:</span>
                  {s.failure.experiments.map((x) => (
                    <Link key={x.url} href={x.url} className="underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                      {x.name} ({x.status})
                    </Link>
                  ))}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs text-subtle">{label}</dt>
      <dd className="mt-0.5 text-fg">{children}</dd>
    </div>
  );
}

function ProvenanceDot({ p, className }: { p: LifecycleStep["provenance"]; className?: string }) {
  const label = p.state === "recorded" ? "Recorded in a run" : p.state === "predicted" ? "Predicted, unchecked" : "Written down";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-block size-[9px] shrink-0 rounded-full border-[1.5px]",
        p.state === "recorded" ? "border-ok bg-ok" : p.state === "predicted" ? "border-dashed border-warn" : "border-muted",
        className,
      )}
    />
  );
}

function LaneHeader({ lanes }: { lanes: LifecycleLane[] }) {
  const groups: { entity: string; name: string; span: number }[] = [];
  for (const l of lanes) {
    const g = groups.at(-1);
    if (g && g.entity === l.entity) g.span++;
    else groups.push({ entity: l.entity, name: l.entityName, span: 1 });
  }
  return (
    <div aria-hidden className="hidden md:block">
      <div className="grid" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(0, 1fr))` }}>
        {groups.map((g) => (
          <div key={g.entity} style={{ gridColumn: `span ${g.span}` }} className="flex items-end justify-center border-b border-line-strong px-1 pb-1 text-center text-2xs font-medium leading-tight text-muted [text-wrap:balance]" title={g.name}>
            {g.name}
          </div>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(0, 1fr))` }}>
        {lanes.map((l) => (
          <div key={l.key} className="truncate px-0.5 pt-1 text-center font-mono text-[10px] text-subtle" title={l.label}>
            {l.part ?? "·"}
          </div>
        ))}
      </div>
    </div>
  );
}

function Track({ lanes, step, active }: { lanes: LifecycleLane[]; step: LifecycleStep; active: boolean }) {
  const n = lanes.length;
  const to = lanes.findIndex((l) => l.key === step.lane);
  const from = step.from ? lanes.findIndex((l) => l.key === step.from) : -1;
  const pct = (i: number) => ((i + 0.5) / n) * 100;
  const predicted = step.provenance.state === "predicted";
  const color = active ? "text-accent" : predicted ? "text-warn" : "text-fg/55";
  return (
    <div aria-hidden className={cn("relative hidden h-full min-h-9 md:block", color)}>
      {lanes.map((l, i) => (
        <span key={l.key} className="absolute inset-y-0 w-px bg-line" style={{ left: `${pct(i)}%` }} />
      ))}
      {from >= 0 && from !== to && (
        <span className="absolute top-1/2 h-0 -translate-y-1/2" style={{ left: `${Math.min(pct(from), pct(to))}%`, width: `${Math.abs(pct(to) - pct(from))}%` }}>
          <span className={cn("absolute inset-x-0 top-0 border-t-[1.5px] border-current", predicted && "border-dashed")} />
          <span className={cn("absolute top-0 size-0 -translate-y-1/2 border-y-[4px] border-y-transparent", to > from ? "right-[5px] border-l-[6px] border-l-current" : "left-[5px] border-r-[6px] border-r-current")} />
        </span>
      )}
      <span className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-current", active && "ring-2 ring-accent/30")} style={{ left: `${pct(to)}%` }} />
    </div>
  );
}

function Sequence({ lanes, steps, current, onSelect, onKey, listRef, label }: { lanes: LifecycleLane[]; steps: LifecycleStep[]; current: number; onSelect: (n: number) => void; onKey: (e: KeyboardEvent) => void; listRef: React.RefObject<HTMLDivElement | null>; label: string }) {
  const laneOf = (k: string) => lanes.find((l) => l.key === k);
  return (
    <div className="rounded-lg border border-line">
      <div className="hidden gap-x-4 border-b border-line px-3 pb-2 pt-3 md:grid md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <span className="hidden self-end text-2xs text-subtle md:block">Step</span>
        <LaneHeader lanes={lanes} />
      </div>
      <div
        ref={listRef}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={`lc-step-${current}`}
        onKeyDown={onKey}
        className="outline-none focus-visible:ring-2 focus-visible:ring-accent/40 rounded-b-lg"
      >
        {steps.map((s, i) => {
          const lane = laneOf(s.lane);
          const active = i === current;
          return (
            <div
              key={`${s.index}`}
              id={`lc-step-${i}`}
              data-step={i}
              role="option"
              aria-selected={active}
              onClick={() => onSelect(i)}
              className={cn(
                "grid cursor-pointer grid-cols-[minmax(0,1fr)] gap-x-4 border-b border-line px-3 py-1.5 transition-colors last:border-0 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]",
                active ? "bg-accent-soft" : "hover:bg-hover",
              )}
            >
              <div className="flex min-w-0 items-start gap-2 py-0.5">
                <span className="mt-[3px] w-5 shrink-0 text-right font-mono text-2xs tabular-nums text-subtle">{i + 1}</span>
                <ProvenanceDot p={s.provenance} className="mt-[5px]" />
                <span className="min-w-0">
                  <span className={cn("block truncate text-[0.8125rem]", active ? "font-medium text-fg" : "text-fg")}>{s.title}</span>
                  <span className="block truncate text-2xs text-subtle">
                    <span className="md:hidden">{lane?.part ? `${lane.entityName} › ${lane.part}` : lane?.entityName} · </span>
                    {s.decision ?? s.kind}
                    {s.ms !== undefined && <span className="tabular-nums"> · {fmtMs(s.ms)}</span>}
                  </span>
                </span>
              </div>
              <Track lanes={lanes} step={s} active={active} />
            </div>
          );
        })}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-2xs text-subtle">
        <span className="inline-flex items-center gap-1.5"><ProvenanceDot p={{ state: "designed" }} /> Written down by the owners</span>
        <span className="inline-flex items-center gap-1.5"><span role="img" aria-label="Recorded in a run" className="inline-block size-[9px] rounded-full border-[1.5px] border-ok bg-ok" /> Recorded in an experiment run</span>
        <span className="inline-flex items-center gap-1.5"><ProvenanceDot p={{ state: "predicted" }} /> Predicted, nobody has checked</span>
      </p>
    </div>
  );
}

function Inspector({ step: s, n, total, lanes, onPrev, onNext }: { step: LifecycleStep; n: number; total: number; lanes: LifecycleLane[]; onPrev: () => void; onNext: () => void }) {
  const lane = lanes.find((l) => l.key === s.lane)!;
  const from = s.from ? lanes.find((l) => l.key === s.from) : undefined;
  return (
    <article aria-live="polite" aria-label={`Step ${n + 1}: ${s.title}`} className="rounded-lg border border-line bg-raised">
      <header className="border-b border-line px-4 pb-3 pt-3.5">
        <p className="flex flex-wrap items-center gap-x-1.5 text-2xs text-subtle">
          <span className="font-mono tabular-nums">
            Step {n + 1} of {total}
          </span>
          <span aria-hidden>·</span>
          {from && (
            <>
              <span>{from.part ?? from.entityName}</span>
              <ArrowRight size={10} aria-hidden />
            </>
          )}
          <Link href={lane.url} className="text-muted underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
            {lane.entityName}
            {lane.part && ` › ${lane.label}`}
          </Link>
        </p>
        <h3 className="mt-1.5 text-[1.0625rem] font-semibold leading-snug tracking-[-0.01em]">{s.title}</h3>
        {s.decision && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-sm bg-inset px-2 py-1 text-xs text-fg">
            <span className="text-subtle">Decides</span> {s.decision}
          </p>
        )}
      </header>
      <div className="flex flex-col gap-4 px-4 py-3.5 text-[0.8125rem] leading-relaxed">
        <ProvenanceLine p={s.provenance} />
        {s.detail && <p className="text-muted">{s.detail}</p>}
        {s.ms !== undefined && (
          <p className="text-xs text-subtle">
            <span className="font-mono tabular-nums text-fg">{fmtMs(s.ms)}</span> in this step · <span className="font-mono tabular-nums">{fmtMs(s.at)}</span> since the request arrived
          </p>
        )}
        {s.cache && (
          <div>
            <p className="mb-1 text-2xs font-medium text-subtle">
              Cache key{" "}
              {s.cache.url ? (
                <Link href={s.cache.url} className="font-mono text-muted underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                  {s.cache.key}
                </Link>
              ) : (
                <code className="font-mono">{s.cache.key}</code>
              )}
            </p>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs">
              <span className="rounded-sm border border-line bg-inset px-2 py-1 text-muted">
                <span className="block text-2xs text-subtle">before</span>
                {s.cache.before}
              </span>
              <ArrowRight size={12} className="text-subtle" aria-hidden />
              <span className={cn("rounded-sm border px-2 py-1", s.cache.after !== "unchanged" && s.cache.after !== s.cache.before ? "border-accent/50 bg-accent-soft text-fg" : "border-line bg-inset text-muted")}>
                <span className="block text-2xs text-subtle">after</span>
                {s.cache.after}
              </span>
            </div>
          </div>
        )}
        {s.data && <DataPanel data={s.data} />}
        {s.rules.length > 0 && (
          <div>
            <p className="mb-1 text-2xs font-medium text-subtle">Rules applied</p>
            <ul className="flex flex-col gap-1 text-xs text-muted">
              {s.rules.map((r) => (
                <li key={r.id}>
                  <span className="mr-1.5 font-mono text-subtle">{r.id}</span>
                  {r.text}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <footer className="flex items-center justify-between border-t border-line px-2 py-1.5">
        <button type="button" onClick={onPrev} disabled={n === 0} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-fg disabled:opacity-40">
          <ChevronLeft size={13} aria-hidden /> Previous
        </button>
        <button type="button" onClick={onNext} disabled={n === total - 1} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted hover:bg-hover hover:text-fg disabled:opacity-40">
          Next <ChevronRight size={13} aria-hidden />
        </button>
      </footer>
    </article>
  );
}

function ProvenanceLine({ p }: { p: LifecycleStep["provenance"] }) {
  if (p.state === "recorded")
    return (
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
        <ProvenanceDot p={p} />
        Recorded in run{" "}
        <Link href={p.run.url} className="font-mono text-fg underline decoration-[var(--border-strong)] underline-offset-2">
          {p.run.label}
        </Link>
        of “{p.run.experiment}”, {p.run.environment}
        {p.run.version && <>, version {p.run.version}</>}.
        {p.run.synthetic && (
          <Tag tone="warn" title="Invented demonstration data, not a measurement">
            Synthetic record
          </Tag>
        )}
      </p>
    );
  if (p.state === "predicted")
    return (
      <p className="flex items-start gap-1.5 text-xs text-warn">
        <ProvenanceDot p={p} className="mt-[3px]" />
        Predicted from reading the code. Nobody has run this, so treat it as a hypothesis.
      </p>
    );
  return (
    <p className="flex items-center gap-1.5 text-xs text-subtle">
      <ProvenanceDot p={p} />
      Written down by the owners. Times are typical, not measured.
    </p>
  );
}

function DataPanel({ data }: { data: NonNullable<Stage["data"]> }) {
  const kindLabel: Record<string, string> = { http: "HTTP", sql: "SQL", rows: "Rows", object: "Java objects", json: "JSON", kv: "Cache value", code: "Code", text: "Message" };
  return (
    <div>
      <p className="mb-1 flex flex-wrap items-center gap-x-2 text-2xs font-medium text-subtle">
        <span>{data.label}</span>
        <span className="font-normal">{kindLabel[data.kind]}</span>
        {data.meta &&
          Object.entries(data.meta).map(([k, v]) => (
            <span key={k} className="font-mono font-normal">
              {k} <span className="text-muted">{v}</span>
            </span>
          ))}
      </p>
      {Array.isArray(data.value) ? (
        data.value.length ? (
          <div className="max-h-72 overflow-auto rounded-md border border-line bg-inset" tabIndex={0} role="region" aria-label={data.label}>
            <table className="w-full border-collapse font-mono text-[11px]">
              <thead>
                <tr>
                  {Object.keys(data.value[0]!).map((k) => (
                    <th key={k} scope="col" className="border-b border-line px-2 py-1 text-left font-medium text-subtle">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.value.map((row, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    {Object.values(row).map((v, j) => (
                      <td key={j} className={cn("whitespace-nowrap px-2 py-1", v === null ? "text-subtle" : "text-fg")}>
                        {v === null ? "NULL" : String(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-line-strong px-3 py-2 font-mono text-xs text-subtle">0 rows</p>
        )
      ) : (
        <pre tabIndex={0} className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-inset px-3 py-2 font-mono text-[11px] leading-relaxed text-fg [overflow-wrap:anywhere]">
          {data.kind === "http" ? (
            <>
              <span className="font-semibold">{data.value.split("\n")[0]}</span>
              {"\n"}
              {data.value.split("\n").slice(1).join("\n")}
            </>
          ) : (
            data.value
          )}
        </pre>
      )}
    </div>
  );
}

function Comparison({ a, b, lanes, onOpen }: { a: LifecycleSituation; b: LifecycleSituation; lanes: LifecycleLane[]; onOpen: (situation: string, step: number) => void }) {
  const indices = [...new Set([...a.steps.map((s) => s.index), ...b.steps.map((s) => s.index)])].sort((x, y) => x - y);
  const firstDiff = indices.find((i) => !a.steps.some((s) => s.index === i) || !b.steps.some((s) => s.index === i));
  const laneName = (k: string) => {
    const l = lanes.find((x) => x.key === k);
    return l ? (l.part ? `${l.entityName} › ${l.part}` : l.entityName) : k;
  };
  const rows: { label: string; a: ReactNode; b: ReactNode; same: boolean }[] = [
    { label: "Outcome", a: <span className={statusTone(a.status)}>{a.status}{a.error ? ` ${a.error.code}` : ""}</span>, b: <span className={statusTone(b.status)}>{b.status}{b.error ? ` ${b.error.code}` : ""}</span>, same: a.status === b.status },
    { label: "Time inside Halden", a: fmtMs(a.totalMs), b: fmtMs(b.totalMs), same: a.totalMs === b.totalMs },
    { label: "Database queries", a: a.queries, b: b.queries, same: a.queries === b.queries },
    { label: "Cache after", a: a.cacheAfter ?? "not used", b: b.cacheAfter ?? "not used", same: a.cacheAfter === b.cacheAfter },
    { label: "Steps", a: a.steps.length, b: b.steps.length, same: a.steps.length === b.steps.length },
    { label: "Predicted steps", a: a.steps.filter((s) => s.provenance.state === "predicted").length, b: b.steps.filter((s) => s.provenance.state === "predicted").length, same: a.predicted === b.predicted },
  ];
  const where = firstDiff !== undefined ? (a.steps.find((s) => s.index === firstDiff) ?? b.steps.find((s) => s.index === firstDiff)) : undefined;
  return (
    <section aria-label={`${a.label} compared with ${b.label}`} className="mt-6">
      <p className="max-w-[52rem] text-[1.0625rem] leading-relaxed text-fg">
        {where ? (
          <>
            The paths split at <span className="font-medium">{where.title}</span> in {laneName(where.lane)}
            {where.decision ? <span className="text-muted"> ({where.decision})</span> : null}.
          </>
        ) : (
          "These situations take the same path."
        )}
      </p>
      <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Differences">
        <table className="w-full min-w-[32rem] border-collapse text-[0.8125rem]">
          <thead>
            <tr className="border-b border-line-strong text-left text-2xs text-subtle">
              <th scope="col" className="py-1.5 pr-4 font-medium" />
              <th scope="col" className="py-1.5 pr-4 font-medium"><span className="font-mono">A</span> {a.label}</th>
              <th scope="col" className="py-1.5 font-medium"><span className="font-mono">B</span> {b.label}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b border-line">
                <th scope="row" className="py-1.5 pr-4 text-left font-normal text-subtle">{r.label}</th>
                <td className={cn("py-1.5 pr-4 font-mono text-xs", r.same ? "text-muted" : "text-fg")}>{r.a}</td>
                <td className={cn("py-1.5 font-mono text-xs", r.same ? "text-muted" : "text-fg")}>{r.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="mb-2 mt-8 text-[0.9375rem] font-semibold">Step by step</h2>
      <ol className="rounded-lg border border-line">
        {indices.map((i) => {
          const sa = a.steps.findIndex((s) => s.index === i);
          const sb = b.steps.findIndex((s) => s.index === i);
          const both = sa >= 0 && sb >= 0;
          const cell = (sit: LifecycleSituation, idx: number) =>
            idx >= 0 ? (
              <button type="button" onClick={() => onOpen(sit.id, idx)} className="flex w-full min-w-0 items-start gap-2 rounded-sm px-1 py-0.5 text-left hover:bg-hover">
                <ProvenanceDot p={sit.steps[idx]!.provenance} className="mt-[5px]" />
                <span className="min-w-0">
                  <span className="block truncate text-[0.8125rem] text-fg">{sit.steps[idx]!.title}</span>
                  <span className="block truncate text-2xs text-subtle">
                    {laneName(sit.steps[idx]!.lane)}
                    {sit.steps[idx]!.ms !== undefined && ` · ${fmtMs(sit.steps[idx]!.ms!)}`}
                  </span>
                </span>
              </button>
            ) : (
              <span className="block px-1 py-0.5 text-2xs text-subtle">not on this path</span>
            );
          return (
            <li key={i} className={cn("grid grid-cols-2 gap-3 border-b border-line px-2 py-1 last:border-0", !both && "bg-[color-mix(in_oklch,var(--accent-base)_6%,transparent)]")}>
              {cell(a, sa)}
              {cell(b, sb)}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-2xs text-subtle">Highlighted rows happen on one path only. Select a step to open it.</p>
    </section>
  );
}
