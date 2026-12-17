"use client";

import { ArrowRight, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";
import { EntityChip, type EntityPreview } from "../entity/chip";

export type ImpactStateLite = "down" | "degraded" | "delayed" | "contained";
type EvidenceState = "assumed" | "unknown" | "disputed" | "designed" | "observed" | "verified";

export interface ImpactStep {
  id: string;
  state: ImpactStateLite;
  reason: string;
  path: string[];
  assumed: boolean;
  /** How this step reacts to the one before it: a failure mode, "relies" for capabilities, "origin" for the failed component. */
  mode: string;
  timeoutMs?: number;
  retries?: number;
  evidence?: { state: EvidenceState; headline: string };
  disputed?: { designed: string; observed: string; method: string; on: string; by: string; note: string };
}

export interface ImpactScenario {
  nodes: ImpactStep[];
  errors: string[];
  alerts: { title: string; url: string; severity?: string; runbook?: { title: string; url: string } }[];
}

export interface ImpactExplorerProps {
  candidates: { id: string; group: string }[];
  scenarios: Record<string, ImpactScenario>;
  previews: Record<string, EntityPreview>;
  capabilities: string[];
  customerFacing: string[];
  initial: string;
}

const tone: Record<ImpactStateLite | "ok", { text: string; dot: string; label: string; stroke: string }> = {
  ok: { text: "text-subtle", dot: "bg-ok", label: "Keeps working", stroke: "var(--border-strong)" },
  down: { text: "text-danger", dot: "bg-danger", label: "Down", stroke: "var(--danger)" },
  degraded: { text: "text-warn", dot: "bg-warn", label: "Degraded", stroke: "var(--warn)" },
  delayed: { text: "text-accent-text", dot: "bg-accent", label: "Delayed", stroke: "var(--accent)" },
  contained: { text: "text-muted", dot: "bg-line-strong", label: "Contained", stroke: "var(--border-strong)" },
};

/** What a step does when the thing before it fails, as a verb phrase. */
const MODE: Record<string, string> = {
  fail: "fails with it",
  fallback: "falls back",
  degrade: "degrades",
  isolate: "isolates it",
  queue: "queues work",
  assumed: "fails (assumed)",
  relies: "relies on it",
};
const BASE: Record<string, string> = { fail: "fail", fallback: "fall back", degrade: "degrade", isolate: "isolate the failure", queue: "queue work", ignore: "carry on" };
const SHORT: Record<string, string> = { fail: "fails", fallback: "falls back", degrade: "degrades", isolate: "isolates", queue: "queues", assumed: "assumed", relies: "" };

const EVIDENCE: Record<EvidenceState, { label: string; ring: string; glyph?: string }> = {
  verified: { label: "Verified", ring: "bg-ok border-ok" },
  observed: { label: "Observed", ring: "border-accent bg-[linear-gradient(90deg,var(--accent)_50%,transparent_50%)]" },
  designed: { label: "Designed", ring: "border-muted" },
  assumed: { label: "Assumed", ring: "border-dashed border-danger" },
  unknown: { label: "Unknown", ring: "border-warn text-warn", glyph: "?" },
  disputed: { label: "Disputed", ring: "border-danger text-danger", glyph: "!" },
};

function EvidenceDot({ state }: { state: EvidenceState }) {
  const s = EVIDENCE[state];
  return (
    <span className={cn("inline-grid size-[9px] shrink-0 place-items-center rounded-full border-[1.5px] text-[7px] font-bold leading-none", s.ring)} aria-hidden>
      {s.glyph}
    </span>
  );
}

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function ImpactExplorer({ candidates, scenarios, previews, capabilities, customerFacing, initial }: ImpactExplorerProps) {
  const [failed, setFailed] = useState(initial);
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("failed");
    if (q && scenarios[q]) setFailed(q);
  }, [scenarios]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.set("failed", failed);
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
    setActive(null);
  }, [failed]);

  const sc = scenarios[failed]!;
  const name = (id: string) => previews[id]?.name ?? id;
  const byId = useMemo(() => new Map(sc.nodes.map((n) => [n.id, n])), [sc]);

  const groups = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const c of candidates) {
      if (filter && !previews[c.id]!.name.toLowerCase().includes(filter.toLowerCase()) && !c.id.includes(filter.toLowerCase())) continue;
      m.set(c.group, [...(m.get(c.group) ?? []), c.id]);
    }
    return [...m.entries()];
  }, [candidates, filter, previews]);

  // The story: steps in the order the failure reaches them, capabilities last.
  const steps = useMemo(
    () =>
      sc.nodes
        .filter((n) => n.id !== failed)
        .sort((a, b) => Number(capabilities.includes(a.id)) - Number(capabilities.includes(b.id)) || a.path.length - b.path.length || name(a.id).localeCompare(name(b.id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sc, failed, capabilities],
  );

  const verdict = useMemo(() => {
    const capState = (s: ImpactStateLite) => capabilities.filter((id) => byId.get(id)?.state === s).map(name);
    const down = capState("down");
    const degraded = capState("degraded");
    const delayed = capState("delayed");
    const fine = capabilities.filter((id) => !byId.has(id) || byId.get(id)!.state === "contained").map(name);
    const parts: string[] = [];
    if (down.length) parts.push(`${list(down)} ${down.length === 1 ? "goes" : "go"} down`);
    if (degraded.length) parts.push(`${list(degraded)} ${degraded.length === 1 ? "degrades" : "degrade"}`);
    if (delayed.length) parts.push(`${list(delayed)} ${delayed.length === 1 ? "is" : "are"} delayed`);
    const head = parts.length ? `${parts.join(", ")}.` : "No capability is affected.";
    const tail = parts.length && fine.length ? ` ${list(fine)} ${fine.length === 1 ? "keeps" : "keep"} working.` : "";
    const assumed = steps.filter((s) => s.assumed).length;
    const disputed = steps.filter((s) => s.disputed).length;
    const confirmed = steps.filter((s) => s.evidence && (s.evidence.state === "verified" || s.evidence.state === "observed")).length;
    const checked = steps.filter((s) => s.evidence).length;
    return { head, tail, assumed, disputed, confirmed, checked, worst: down.length ? "down" : degraded.length ? "degraded" : delayed.length ? "delayed" : "ok" };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId, capabilities, steps]);

  // Each capability is explained by the step that reaches it.
  const capCause = (id: string) => {
    const n = byId.get(id);
    return n && n.path.length > 1 ? n.path[n.path.length - 2] : undefined;
  };

  const activePath = active ? new Set(byId.get(active)?.path ?? []) : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]" data-component="impact">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <label className="flex h-8 items-center gap-2 rounded-md border border-line bg-raised px-2.5 text-[0.8125rem] focus-within:border-line-strong">
          <Search size={13} className="text-subtle" aria-hidden />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a component" aria-label="Find a component" className="w-full bg-transparent outline-none placeholder:text-subtle" />
        </label>
        <div className="mt-4 max-h-[36vh] overflow-y-auto pr-1 lg:max-h-[64vh]" role="radiogroup" aria-label="Component that fails">
          {groups.map(([group, ids]) => (
            <div key={group} className="mb-4">
              <div className="mb-1 px-2 text-2xs font-medium text-subtle">{group}</div>
              {ids.map((id) => {
                const p = previews[id]!;
                const hit = scenarios[id]!.nodes.filter((n) => capabilities.includes(n.id) && (n.state === "down" || n.state === "degraded"));
                const worst = hit.some((n) => n.state === "down") ? "down" : hit.length ? "degraded" : null;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={failed === id}
                    onClick={() => setFailed(id)}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8125rem] transition-colors", failed === id ? "bg-hover text-fg" : "text-muted hover:bg-hover hover:text-fg")}
                  >
                    <Icon name={p.icon} size={13} className="shrink-0 text-subtle" />
                    <span className="truncate">{p.name}</span>
                    {worst && (
                      <span className={cn("ml-auto inline-flex items-center gap-1 font-mono text-2xs", worst === "down" ? "text-danger" : "text-warn")} title={`${hit.length} ${hit.length === 1 ? "capability" : "capabilities"} ${worst === "down" ? "down or degraded" : "degraded"}`}>
                        <span className={cn("size-1.5 rounded-full", tone[worst].dot)} aria-hidden />
                        {hit.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[1.375rem] font-semibold tracking-[-0.015em]">
            If <span className="text-danger">{name(failed)}</span> fails
          </h2>
          <Link href={previews[failed]!.url} className="inline-flex items-center gap-1 text-xs text-subtle hover:text-fg">
            Open dossier <ArrowRight size={12} aria-hidden />
          </Link>
        </div>

        <p className="mt-3 max-w-[46rem] text-[1.0625rem] leading-relaxed text-fg" data-testid="impact-verdict" aria-live="polite">
          <span className={cn("font-medium", tone[verdict.worst as ImpactStateLite | "ok"].text, verdict.worst === "ok" && "text-fg")}>{verdict.head}</span>
          <span className="text-muted">{verdict.tail}</span>
        </p>
        <p className="mt-1.5 max-w-[46rem] text-[0.8125rem] leading-relaxed text-muted">
          {steps.length === 0
            ? "Nothing depends on it in a way that was recorded."
            : [
                `The prediction takes ${steps.length} ${steps.length === 1 ? "step" : "steps"}`,
                verdict.checked ? `; ${verdict.confirmed} of ${verdict.checked} failure behaviours ${verdict.confirmed === 1 ? "has" : "have"} been seen or tested` : "",
                ".",
              ].join("")}
          {verdict.disputed > 0 && <span className="text-danger"> {verdict.disputed === 1 ? "One step behaves" : `${verdict.disputed} steps behave`} differently from its design, and the prediction uses what was seen.</span>}
          {verdict.assumed > 0 && <span className="text-warn"> {verdict.assumed === 1 ? "One step is" : `${verdict.assumed} steps are`} assumed, because nobody recorded the behaviour.</span>}
        </p>

        <ol className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-[var(--border)] sm:grid-cols-2 xl:grid-cols-4" aria-label="Capabilities">
          {capabilities.map((id) => {
            const n = byId.get(id);
            const t = tone[n?.state ?? "ok"];
            const cause = capCause(id);
            return (
              <li key={id} className={cn("bg-bg px-3.5 py-3 transition-colors", n && "cursor-default", active === id && "bg-hover")} onMouseEnter={() => n && setActive(id)} onMouseLeave={() => setActive(null)}>
                <Link href={previews[id]!.url} className="text-[0.8125rem] font-medium text-fg hover:underline" onFocus={() => n && setActive(id)} onBlur={() => setActive(null)}>
                  {name(id)}
                </Link>
                <div className={cn("mt-1 flex items-center gap-1.5 text-xs font-medium", t.text)}>
                  <span className={cn("size-1.5 rounded-full", t.dot)} aria-hidden />
                  {t.label}
                </div>
                {cause && <div className="mt-1 truncate text-2xs text-subtle">through {name(cause)}</div>}
              </li>
            );
          })}
        </ol>

        {steps.length > 0 && <PropagationMap failed={failed} sc={sc} previews={previews} capabilities={capabilities} activePath={activePath} active={active} onActive={setActive} />}

        {steps.length > 0 && (
          <section className="mt-8" aria-labelledby="h-steps">
            <h3 id="h-steps" className="mb-1 text-xs font-medium text-subtle">
              How it spreads
            </h3>
            <ol>
              {steps.map((s, i) => (
                <Step key={s.id} index={i + 1} step={s} from={s.path.at(-2)!} previews={previews} customer={customerFacing.includes(s.id)} active={active === s.id} onActive={setActive} />
              ))}
            </ol>
          </section>
        )}

        <div className="mt-9 grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2">
          <div>
            <h3 className="mb-2.5 text-xs font-medium text-subtle">Errors callers see</h3>
            {sc.errors.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {sc.errors.map((id) => (
                  <li key={id}>
                    <EntityChip entity={previews[id]!} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-subtle">None recorded.</p>
            )}
          </div>
          <div>
            <h3 className="mb-2.5 text-xs font-medium text-subtle">Alerts likely to fire, and their runbooks</h3>
            {sc.alerts.length ? (
              <ul className="flex flex-col gap-2">
                {sc.alerts.map((a) => (
                  <li key={a.url} className="text-xs leading-relaxed">
                    <Link href={a.url} className="text-fg hover:underline">
                      {a.title}
                    </Link>
                    <span className="text-subtle"> · {a.severity === "page" ? "pages" : a.severity}</span>
                    <br />
                    {a.runbook ? (
                      <Link href={a.runbook.url} className="text-muted hover:text-fg">
                        → {a.runbook.title}
                      </Link>
                    ) : (
                      <span className="text-warn">→ no runbook</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-warn">No alert would fire. This failure could go unnoticed.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Step({ index, step: s, from, previews, customer, active, onActive }: { index: number; step: ImpactStep; from: string; previews: Record<string, EntityPreview>; customer: boolean; active: boolean; onActive: (id: string | null) => void }) {
  const t = tone[s.state];
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active && ref.current && !ref.current.matches(":hover") && !ref.current.contains(document.activeElement)) ref.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);
  const timing = [s.timeoutMs !== undefined && `${s.timeoutMs} ms timeout`, s.retries && `${s.retries} ${s.retries === 1 ? "retry" : "retries"}`].filter(Boolean).join(", ");
  return (
    <li
      ref={ref}
      id={`step-${s.id}`}
      className={cn("-mx-3 grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 rounded-md border-b border-line px-3 py-3 transition-colors last:border-0 md:grid-cols-[1.5rem_6rem_minmax(0,1fr)]", active && "bg-hover")}
      onMouseEnter={() => onActive(s.id)}
      onMouseLeave={() => onActive(null)}
      onFocusCapture={() => onActive(s.id)}
      onBlurCapture={() => onActive(null)}
    >
      <span className="flex h-6 items-center self-start font-mono text-2xs tabular-nums text-subtle">{index}</span>
      <span className={cn("col-start-2 flex h-6 items-center gap-2 self-start text-xs font-medium md:col-start-auto", t.text)}>
        <span className={cn("size-1.5 rounded-full", t.dot)} aria-hidden />
        {t.label}
      </span>
      <div className="col-start-2 min-w-0 md:col-start-auto">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <EntityChip entity={previews[s.id]!} />
          {customer && <span className="text-2xs text-subtle">customer-facing</span>}
        </div>
        <p className="mt-1.5 text-xs text-subtle">
          {s.mode === "relies" ? (
            <>Relies on {previews[from]?.name ?? from}</>
          ) : (
            <>
              When {previews[from]?.name ?? from} fails, it <span className={cn("font-medium", s.disputed ? "text-danger" : s.assumed ? "text-warn" : "text-muted")}>{MODE[s.mode] ?? s.mode}</span>
              {timing && <span> · {timing}</span>}
            </>
          )}
          {s.evidence && (
            <span className="ml-2 inline-flex items-center gap-1.5 align-[-1px]" title={s.evidence.headline}>
              <EvidenceDot state={s.evidence.state} />
              <span className={cn(s.evidence.state === "disputed" && "text-danger", (s.evidence.state === "assumed" || s.evidence.state === "unknown") && "text-warn")}>{EVIDENCE[s.evidence.state].label}</span>
            </span>
          )}
        </p>
        {s.disputed ? (
          <div className="mt-2 border-l-2 border-danger pl-3 text-[0.8125rem] leading-relaxed">
            <p className="text-fg">
              Designed to {BASE[s.disputed.designed] ?? s.disputed.designed}; a {s.disputed.method} on {s.disputed.on} saw it {BASE[s.disputed.observed] ?? s.disputed.observed}.
            </p>
            <p className="mt-0.5 text-muted">{s.disputed.note}</p>
          </div>
        ) : s.mode === "relies" ? null : (
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{s.reason}</p>
        )}
      </div>
    </li>
  );
}

// ── The reduced graph ─────────────────────────────────────────────────────
// Only what the failure reaches, laid out left to right in the order it
// spreads, with business capabilities always in the last column.

const NW = 172;
const NH = 42;
const GX = 76;
const GY = 12;

function PropagationMap({
  failed,
  sc,
  previews,
  capabilities,
  activePath,
  active,
  onActive,
}: {
  failed: string;
  sc: ImpactScenario;
  previews: Record<string, EntityPreview>;
  capabilities: string[];
  activePath: Set<string> | null;
  active: string | null;
  onActive: (id: string | null) => void;
}) {
  const layout = useMemo(() => {
    const nodes = sc.nodes;
    const isCap = (id: string) => capabilities.includes(id);
    const maxDepth = Math.max(0, ...nodes.filter((n) => !isCap(n.id)).map((n) => n.path.length - 1));
    const col = (n: ImpactStep) => (isCap(n.id) ? maxDepth + 1 : n.path.length - 1);
    const cols: ImpactStep[][] = [];
    for (const n of nodes) (cols[col(n)] ??= []).push(n);
    const pos = new Map<string, { x: number; y: number; row: number }>();
    const rank = { down: 0, degraded: 1, delayed: 2, contained: 3 } as const;
    cols.forEach((list, c) => {
      list.sort((a, b) => {
        const pa = pos.get(a.path.at(-2) ?? "")?.row ?? 0;
        const pb = pos.get(b.path.at(-2) ?? "")?.row ?? 0;
        return pa - pb || rank[a.state] - rank[b.state] || (previews[a.id]?.name ?? a.id).localeCompare(previews[b.id]?.name ?? b.id);
      });
      list.forEach((n, row) => pos.set(n.id, { x: c * (NW + GX), y: row * (NH + GY), row }));
    });
    const rows = Math.max(...cols.map((l) => l?.length ?? 0));
    // Centre each column vertically.
    cols.forEach((list) => {
      const offset = ((rows - list.length) * (NH + GY)) / 2;
      for (const n of list) pos.get(n.id)!.y += offset;
    });
    const width = cols.length * (NW + GX) - GX;
    const height = rows * (NH + GY) - GY;
    const edges = nodes.filter((n) => n.path.length > 1).map((n) => ({ from: n.path.at(-2)!, to: n.id, step: n }));
    return { pos, width, height, edges };
  }, [sc, capabilities, previews]);

  const pad = 4;
  const label = (n: ImpactStep) => (n.disputed ? `! ${SHORT[n.mode]}` : (SHORT[n.mode] ?? n.mode));

  return (
    <figure className="mt-8">
      <div className="overflow-x-auto rounded-lg border border-line bg-inset px-4 py-5 focus-visible:outline-2 focus-visible:outline-[var(--ring)]" tabIndex={0} role="group" aria-label="Propagation graph">
        <svg
          width={layout.width + pad * 2}
          height={layout.height + pad * 2}
          viewBox={`${-pad} ${-pad} ${layout.width + pad * 2} ${layout.height + pad * 2}`}
          className="mx-auto block"
          role="img"
          aria-label={`How a failure of ${previews[failed]?.name} spreads: ${sc.nodes.length - 1} affected components and capabilities. The steps below describe the same graph.`}
        >
          <defs>
            {(Object.keys(tone) as (keyof typeof tone)[]).map((k) => (
              <marker key={k} id={`impact-arrow-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M0 0 L8 4 L0 8 z" fill={tone[k].stroke} />
              </marker>
            ))}
          </defs>
          {layout.edges.map(({ from, to, step }) => {
            const a = layout.pos.get(from)!;
            const b = layout.pos.get(to)!;
            const x1 = a.x + NW;
            const y1 = a.y + NH / 2;
            const x2 = b.x - 2;
            const y2 = b.y + NH / 2;
            const mx = (x1 + x2) / 2;
            const on = !activePath || (activePath.has(from) && activePath.has(to));
            const text = label(step);
            const dash = step.assumed ? "4 4" : step.mode === "relies" ? "1 3" : undefined;
            return (
              <g key={`${from}-${to}`} opacity={on ? 1 : 0.18} className="transition-opacity duration-150">
                <path d={`M${x1} ${y1} C${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`} fill="none" stroke={tone[step.state].stroke} strokeWidth={step.disputed ? 2 : 1.5} strokeDasharray={dash} markerEnd={`url(#impact-arrow-${step.state})`} />
                {text && (
                  <text x={x2 - 8} y={y2 - 6} textAnchor="end" className={cn("font-mono text-[9.5px]", step.disputed ? "fill-danger" : step.assumed ? "fill-warn" : "fill-subtle")} paintOrder="stroke" stroke="var(--bg-inset)" strokeWidth={4} strokeLinejoin="round">
                    {text}
                  </text>
                )}
              </g>
            );
          })}
          {[...layout.pos.entries()].map(([id, p]) => {
            const n = sc.nodes.find((x) => x.id === id)!;
            const isRoot = id === failed;
            const isCap = capabilities.includes(id);
            const on = !activePath || activePath.has(id);
            const t = tone[n.state];
            const nm = previews[id]?.name ?? id;
            return (
              <g
                key={id}
                transform={`translate(${p.x} ${p.y})`}
                opacity={on ? 1 : 0.35}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => !isRoot && onActive(id)}
                onMouseLeave={() => onActive(null)}
                onClick={() => {
                  if (isRoot) return;
                  onActive(id);
                  document.getElementById(`step-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
                }}
              >
                <rect width={NW} height={NH} rx={isCap ? NH / 2 : 6} fill="var(--bg-raised)" stroke={isRoot ? "var(--danger)" : active === id ? "var(--fg-muted)" : "var(--border-strong)"} strokeWidth={isRoot || active === id ? 1.5 : 1} />
                {isRoot && <rect width={NW} height={NH} rx={6} fill="var(--danger)" opacity={0.08} />}
                <circle cx={14} cy={NH / 2} r={3.5} fill={t.stroke} />
                <text x={26} y={17} className="fill-fg text-[11.5px] font-medium">
                  {nm.length > 22 ? `${nm.slice(0, 21)}…` : nm}
                </text>
                <text x={26} y={31} className={cn("text-[10px]", isRoot ? "fill-danger" : "fill-subtle")}>
                  {isRoot ? "fails" : isCap ? `capability · ${t.label.toLowerCase()}` : t.label.toLowerCase()}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-subtle">
        <span>Left to right in the order the failure spreads; capabilities on the right.</span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="22" height="6" aria-hidden>
            <line x1="0" y1="3" x2="22" y2="3" stroke="var(--fg-subtle)" strokeWidth="1.5" strokeDasharray="4 4" />
          </svg>
          assumed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="22" height="6" aria-hidden>
            <line x1="0" y1="3" x2="22" y2="3" stroke="var(--danger)" strokeWidth="2" />
          </svg>
          <span className="text-danger">red label</span>: behaves differently from its design
        </span>
      </figcaption>
    </figure>
  );
}
