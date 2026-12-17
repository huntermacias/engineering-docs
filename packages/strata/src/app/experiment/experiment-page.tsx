import fs from "node:fs";
import path from "node:path";
import { ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { CodeBlock } from "../../components/code/code-block";
import type { Entity } from "../../content/catalog";
import type { Source } from "../../content/source";
import type { StampedeParams } from "../../sim/models/stampede";
import { cn } from "../../ui/cn";
import { Tag } from "../../ui/primitives";
import type { Block } from "../entity/block";
import { EntityChip } from "../entity/chip";
import { ClaimView } from "../entity/claims";
import { DossierHeader } from "../entity/dossier";
import { type Lens, LensRail } from "../entity/lens-rail";
import { EditLink, Eyebrow, formatDate, preview, Section, Snippet } from "../entity/parts";
import { OpenOnHash } from "./open-on-hash";
import { type RecordedRun, StampedeLab } from "./stampede-lab";

export const experimentStatusLabel = { planned: "Planned", active: "In progress", concluded: "Concluded" } as const;

type Run = Entity["runs"][number];

/** Maps a run's conditions onto the stampede model's parameters, where the names line up. */
function stampedeParams(run: Run): Partial<StampedeParams> {
  const c = run.conditions;
  const p: Partial<StampedeParams> = {};
  if (typeof c.vus === "number") p.requests = c.vus;
  if (typeof run.results.requests === "number") p.requests = run.results.requests;
  if (c.pattern === "sequential" || c.pattern === "burst") p.pattern = c.pattern;
  if (typeof c.delay_ms === "number") p.delayMs = c.delay_ms;
  if (typeof c.replicas === "number") p.replicas = c.replicas;
  if (typeof c.strategy === "string") p.strategy = c.strategy as StampedeParams["strategy"];
  return p;
}

function readScript(source: Source, rel: string) {
  try {
    return fs.readFileSync(path.join(source.project.root, rel), "utf8");
  } catch {
    return undefined;
  }
}

export function ExperimentPage({ source, entity: e }: { source: Source; entity: Entity }) {
  const x = e.experiment!;
  const blocks: Block[] = [];
  const claims = x.tests.map((ref) => source.knowledge.claim(ref)).filter((c) => !!c);
  blocks.push({ id: "question", label: "Question", render: (i) => <QuestionSection source={source} e={e} index={i} /> });
  blocks.push({ id: "runs", label: "Runs", meta: String(e.runs.length), render: (i) => <RunsSection source={source} e={e} index={i} /> });
  if (x.simulation) blocks.push({ id: "model", label: "Model", render: (i) => <ModelSection source={source} e={e} index={i} /> });
  blocks.push({ id: "method", label: "Method", render: (i) => <MethodSection source={source} e={e} index={i} /> });
  if (x.establishes.length || x.doesNotEstablish.length || x.limitations.length || x.interpretation) blocks.push({ id: "findings", label: "Findings", render: (i) => <FindingsSection source={source} e={e} index={i} /> });
  if (x.followUps.length) blocks.push({ id: "next", label: "Next questions", meta: String(x.followUps.length), render: (i) => <NextSection source={source} e={e} index={i} /> });
  const lenses: Lens[] = blocks.map((b) => ({ id: b.id, label: b.label, meta: b.meta, gaps: 0 }));
  const last = e.runs.at(-1);
  const synthetic = e.runs.filter((r) => r.synthetic).length;

  return (
    <div className="mx-auto w-full max-w-[84rem] px-4 pb-28 pt-8 md:px-6">
      <DossierHeader ctx={{ source, entity: e, gaps: [], now: source.asOf }} />
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted">
        <span className={cn("font-medium", x.status === "concluded" ? "text-fg" : x.status === "active" ? "text-accent-text" : "text-subtle")}>{experimentStatusLabel[x.status]}</span>
        <span className="text-subtle">{x.kind} experiment</span>
        <span>
          {e.runs.length ? `${e.runs.length} recorded run${e.runs.length === 1 ? "" : "s"}, last on ${formatDate(last!.date)}` : "No runs recorded yet"}
        </span>
        {claims.length > 0 && <span>tests {claims.length} claim{claims.length === 1 ? "" : "s"}</span>}
        {synthetic > 0 && (
          <Tag tone="warn" title="Invented demonstration data, not measurements">
            {synthetic === e.runs.length ? "All runs are synthetic records" : `${synthetic} synthetic run${synthetic === 1 ? "" : "s"}`}
          </Tag>
        )}
      </p>
      <OpenOnHash />
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-12 lg:grid-cols-[11.5rem_minmax(0,1fr)]">
        <aside className="sticky top-14 z-10 -mx-4 mb-4 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur lg:top-24 lg:mx-0 lg:mb-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <LensRail lenses={lenses} />
        </aside>
        <div className="min-w-0">
          {blocks.map((b, i) => (
            <Fragment key={b.id}>{b.render(i + 1)}</Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

type SectionProps = { source: Source; e: Entity; index: number };

function QuestionSection({ source, e, index }: SectionProps) {
  const x = e.experiment!;
  const claims = x.tests.map((ref) => source.knowledge.claim(ref)).filter((c) => !!c);
  return (
    <Section id="question" index={index} title="Question" actions={<EditLink source={source} file={e.file} line={e.lines.experiment} />}>
      <p className="max-w-[46rem] text-[1.25rem] font-medium leading-[1.45] tracking-[-0.01em] text-fg">{x.question}</p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2">
        <div>
          <Eyebrow>Hypothesis</Eyebrow>
          <p className="text-[0.875rem] leading-relaxed text-muted">{x.hypothesis}</p>
        </div>
        <div>
          <Eyebrow>Why it matters</Eyebrow>
          <p className="text-[0.875rem] leading-relaxed text-muted">{x.why}</p>
        </div>
      </div>
      {claims.length > 0 && (
        <div className="mt-8">
          <Eyebrow>Claims under test</Eyebrow>
          {claims.map((c) => {
            const expect = x.expect.find((p) => p.claim === c.ref);
            return (
              <ClaimView key={c.ref} source={source} status={c} anchor={false} showEntity exclude={e.id} expect={expect?.text} />
            );
          })}
        </div>
      )}
      {x.involves.length > 0 && (
        <p className="mt-6 flex flex-wrap items-center gap-1.5 text-xs text-subtle">
          Involves
          {x.involves.map((id) => {
            const ent = source.catalog.entities.get(id);
            return ent ? <EntityChip key={id} entity={preview(ent)} /> : null;
          })}
        </p>
      )}
    </Section>
  );
}

function RunsSection({ source, e, index }: SectionProps) {
  const x = e.experiment!;
  if (!e.runs.length)
    return (
      <Section id="runs" index={index} title="Runs">
        <p className="max-w-[46rem] text-[0.875rem] leading-relaxed text-muted">
          Nobody has recorded a run yet. Run it as described under Method, then record the result with <code className="font-mono text-xs">strata record {e.id}</code> and open a pull request. The claims it tests stay as they are until then.
        </p>
      </Section>
    );
  const headline = x.measures.find((m) => m.id !== "requests");
  const hasRequests = x.measures.some((m) => m.id === "requests");
  // Conditions that differ between runs are the ones worth showing in the row.
  const varied = x.variables.filter((v) => new Set(e.runs.map((r) => String(r.conditions[v.id] ?? "—"))).size > 1);
  const measureLabel = new Map(x.measures.map((m) => [m.id, m]));
  const variableLabel = new Map(x.variables.map((v) => [v.id, v]));
  const maxRatio = Math.max(1, ...e.runs.map((r) => Number(r.results[headline?.id ?? ""] ?? 0)));
  return (
    <Section id="runs" index={index} title="Runs" lead="Each run is an append-only file in the repository. Newer runs never overwrite older ones; a claim's history is the list below.">
      <ol className="flex flex-col">
        {[...e.runs].reverse().map((run) => {
          const value = headline ? run.results[headline.id] : undefined;
          const denom = hasRequests ? Number(run.results.requests) : maxRatio;
          return (
            <li key={run.id} className="border-b border-line last:border-0">
              <details id={`run-${run.id}`} className="group scroll-mt-28 target:bg-accent-soft">
                <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1.5 py-3 hover:bg-hover md:grid-cols-[7rem_minmax(0,1fr)_13rem] [&::-webkit-details-marker]:hidden">
                  <span className="flex items-baseline gap-2 md:flex-col md:gap-0.5">
                    <time dateTime={run.date} className="font-mono text-xs text-fg">
                      {formatDate(run.date)}
                    </time>
                    <span className="text-2xs text-subtle">
                      {run.environment.kind}
                      {run.subject.version && ` · ${run.subject.version}`}
                    </span>
                    {run.synthetic && (
                      <Tag tone="warn" className="h-4 md:mt-1 md:self-start" title="Invented demonstration data, not a measurement">
                        synthetic
                      </Tag>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem]">
                      {varied.map((v) => (
                        <span key={v.id} className="text-muted">
                          <span className="text-subtle">{v.label} </span>
                          <span className="font-mono text-xs text-fg">
                            {String(run.conditions[v.id] ?? "—")}
                            {v.unit && run.conditions[v.id] !== undefined ? ` ${v.unit}` : ""}
                          </span>
                        </span>
                      ))}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                      {run.outcome.map((o) => (
                        <span key={o.claim} className={cn(o.verdict === "supports" ? "text-ok" : o.verdict === "contradicts" ? "text-danger" : "text-warn")}>
                          {o.verdict === "supports" ? "Supports" : o.verdict === "contradicts" ? "Contradicts" : "Inconclusive on"} <span className="text-muted">{o.claim.split("#")[1]}</span>
                        </span>
                      ))}
                    </span>
                  </span>
                  {headline && typeof value === "number" && (
                    <span className="flex flex-col justify-center gap-1">
                      <span className="flex items-baseline justify-between text-xs">
                        <span className="text-subtle">{headline.label}</span>
                        <span className="font-mono tabular-nums text-fg">
                          {value}
                          {hasRequests && <span className="text-subtle"> / {String(run.results.requests)}</span>}
                        </span>
                      </span>
                      <span className="block h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]" aria-hidden>
                        <span className="block h-full rounded-full bg-fg/70" style={{ width: `${Math.max(1.5, Math.min(100, (value / (denom || 1)) * 100))}%` }} />
                      </span>
                    </span>
                  )}
                </summary>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-6 pb-5 pt-1 md:grid-cols-2 md:pl-[8.25rem]">
                  <div className="text-[0.8125rem] leading-relaxed">
                    <Eyebrow>Outcome</Eyebrow>
                    <ul className="flex flex-col gap-2">
                      {run.outcome.map((o) => (
                        <li key={o.claim} className="text-muted">
                          <span className={cn("font-medium", o.verdict === "supports" ? "text-ok" : o.verdict === "contradicts" ? "text-danger" : "text-warn")}>{o.verdict}</span> <span className="font-mono text-2xs text-subtle">{o.claim}</span>
                          {o.note && <span className="mt-0.5 block">{o.note}</span>}
                        </li>
                      ))}
                    </ul>
                    {run.notes && (
                      <>
                        <Eyebrow className="mt-4">Notes</Eyebrow>
                        <p className="text-muted">{run.notes}</p>
                      </>
                    )}
                  </div>
                  <div>
                    <Eyebrow>Results</Eyebrow>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                      {Object.entries(run.results).map(([k, v]) => (
                        <div key={k} className="flex items-baseline justify-between gap-2 border-b border-line pb-1">
                          <dt className="text-subtle">{measureLabel.get(k)?.label ?? k}</dt>
                          <dd className="font-mono tabular-nums text-fg">
                            {String(v)}
                            {measureLabel.get(k)?.unit && <span className="text-subtle"> {measureLabel.get(k)!.unit}</span>}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <Eyebrow className="mt-4">Conditions</Eyebrow>
                    <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                      {Object.entries(run.conditions).map(([k, v]) => (
                        <span key={k}>
                          <span className="text-subtle">{variableLabel.get(k)?.label ?? k}</span> <span className="font-mono text-fg">{String(v)}</span>
                        </span>
                      ))}
                    </p>
                    <p className="mt-4 text-xs leading-relaxed text-subtle">
                      {run.environment.description && <>{run.environment.description}. </>}
                      Run by {run.by}
                      {run.tool && (
                        <>
                          {" "}
                          with {run.tool.name}
                          {run.tool.version && ` ${run.tool.version}`}
                        </>
                      )}
                      {run.subject.commit && (
                        <>
                          {" "}
                          against commit <code className="font-mono">{run.subject.commit}</code>
                        </>
                      )}
                      .
                    </p>
                    <p className="mt-2">
                      <EditLink source={source} file={run.file} label={run.file.replace(/^content\//, "")} />
                    </p>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

function ModelSection({ e, index }: SectionProps) {
  const x = e.experiment!;
  const defaults: Partial<StampedeParams> = {};
  for (const [k, v] of Object.entries(x.simulation!.defaults)) {
    (defaults as Record<string, unknown>)[k] = v === "true" ? true : v === "false" ? false : v;
  }
  const runs: RecordedRun[] = e.runs.map((r) => ({
    id: r.id,
    date: r.date,
    environment: r.environment.kind,
    synthetic: r.synthetic,
    params: stampedeParams(r),
    conditions: Object.entries(r.conditions)
      .map(([k, v]) => {
        const variable = x.variables.find((y) => y.id === k);
        return `${variable?.label ?? k} ${v}${variable?.unit ? ` ${variable.unit}` : ""}`;
      })
      .join(", "),
    queries: typeof r.results.db_queries === "number" ? r.results.db_queries : undefined,
    requests: typeof r.results.requests === "number" ? r.results.requests : undefined,
  }));
  return (
    <Section id="model" index={index} title="Model" lead="Play with the mechanism the experiment probes. Change one thing at a time and watch which requests reach the database, and why.">
      <StampedeLab defaults={defaults} runs={runs} />
    </Section>
  );
}

async function MethodSection({ source, e, index }: SectionProps) {
  const x = e.experiment!;
  return (
    <Section id="method" index={index} title="Method" lead="Enough to repeat the experiment and get a comparable result.">
      {(x.prerequisites.length > 0 || x.setup) && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2">
          {x.prerequisites.length > 0 && (
            <div>
              <Eyebrow>Before you start</Eyebrow>
              <ul className="flex flex-col gap-1.5 text-[0.8125rem] leading-relaxed text-muted">
                {x.prerequisites.map((p) => (
                  <li key={p} className="flex gap-2.5">
                    <span className="mt-[0.6rem] h-px w-2.5 shrink-0 bg-fg/50" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {x.setup && (
            <div>
              <Eyebrow>Environment</Eyebrow>
              <p className="text-[0.8125rem] leading-relaxed text-muted">{x.setup}</p>
            </div>
          )}
        </div>
      )}
      {x.reproduce.length > 0 && (
        <div className="mt-8">
          <Eyebrow>Reproduce</Eyebrow>
          <ol className="flex flex-col gap-3">
            {x.reproduce.map((s, i) => (
              <li key={s.label} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2">
                <span className="pt-0.5 font-mono text-xs tabular-nums text-subtle">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-[0.8125rem] text-fg">{s.label}</p>
                  {s.command && <Snippet code={s.command} language="shell" className="mt-1.5" />}
                  {s.note && <p className="mt-1 text-xs text-subtle">{s.note}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
      {(x.variables.length > 0 || x.measures.length > 0) && (
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2">
          <div>
            <Eyebrow>Varied</Eyebrow>
            <dl className="text-[0.8125rem]">
              {x.variables.map((v) => (
                <div key={v.id} className="border-b border-line py-2 last:border-0">
                  <dt className="flex items-baseline gap-2 text-fg">
                    {v.label}
                    <code className="font-mono text-2xs text-subtle">{v.id}</code>
                  </dt>
                  {v.values && <dd className="mt-0.5 font-mono text-xs text-muted">{v.values.map((y) => `${y}${v.unit ? ` ${v.unit}` : ""}`).join(" · ")}</dd>}
                  {v.note && <dd className="mt-0.5 text-xs text-subtle">{v.note}</dd>}
                </div>
              ))}
            </dl>
            {x.controlled.length > 0 && (
              <>
                <Eyebrow className="mt-6">Held constant</Eyebrow>
                <ul className="flex flex-col gap-1.5 text-[0.8125rem] leading-relaxed text-muted">
                  {x.controlled.map((c) => (
                    <li key={c} className="flex gap-2.5">
                      <span className="mt-[0.6rem] h-px w-2.5 shrink-0 bg-line-strong" aria-hidden />
                      {c}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div>
            <Eyebrow>Measured</Eyebrow>
            <dl className="text-[0.8125rem]">
              {x.measures.map((m) => (
                <div key={m.id} className="border-b border-line py-2 last:border-0">
                  <dt className="flex items-baseline gap-2 text-fg">
                    {m.label}
                    <code className="font-mono text-2xs text-subtle">{m.id}</code>
                  </dt>
                  <dd className="mt-0.5 text-xs text-muted">{m.how}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      {x.code.length > 0 && (
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-5">
          <Eyebrow className="mb-0">Code</Eyebrow>
          {await Promise.all(
            x.code.map(async (c) => (
              <div key={c.label}>
                <p className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-[0.8125rem] text-fg">
                  {c.label}
                  {c.file && <code className="font-mono text-2xs text-subtle [overflow-wrap:anywhere]">{c.file}</code>}
                </p>
                <CodeBlock code={c.code.trimEnd()} lang={c.code.trimStart().startsWith("-") || c.code.includes("\n+") ? "diff" : c.language} />
              </div>
            )),
          )}
        </div>
      )}
      {x.scripts.length > 0 && (
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-5">
          <Eyebrow className="mb-0">Scripts in the repository</Eyebrow>
          {await Promise.all(
            x.scripts.map(async (s) => {
              const text = readScript(source, s.path);
              return (
                <div key={s.path}>
                  <p className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-[0.8125rem] text-fg">
                    {s.label}
                    <code className="font-mono text-2xs text-subtle [overflow-wrap:anywhere]">{s.path}</code>
                    <span className="ml-auto">
                      <EditLink source={source} file={s.path} label="Open" />
                    </span>
                  </p>
                  {text ? <CodeBlock code={text.trimEnd()} lang={s.language} /> : <p className="text-xs text-warn">The file is missing from the repository.</p>}
                </div>
              );
            }),
          )}
        </div>
      )}
    </Section>
  );
}

function Listed({ items, icon, tone }: { items: string[]; icon: ReactNode; tone: string }) {
  return (
    <ul className="flex flex-col gap-2 text-[0.8125rem] leading-relaxed text-muted">
      {items.map((t) => (
        <li key={t} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2">
          <span className={cn("mt-[0.2rem]", tone)} aria-hidden>
            {icon}
          </span>
          {t}
        </li>
      ))}
    </ul>
  );
}

function FindingsSection({ e, index }: SectionProps) {
  const x = e.experiment!;
  return (
    <Section id="findings" index={index} title="Findings">
      {x.interpretation && <p className="max-w-[46rem] text-[1rem] leading-[1.65] text-fg">{x.interpretation}</p>}
      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2", x.interpretation && "mt-7")}>
        {x.establishes.length > 0 && (
          <div>
            <Eyebrow>What the runs establish</Eyebrow>
            <Listed items={x.establishes} icon={<Check size={13} />} tone="text-ok" />
          </div>
        )}
        {x.doesNotEstablish.length > 0 && (
          <div>
            <Eyebrow>What they do not establish</Eyebrow>
            <Listed items={x.doesNotEstablish} icon={<X size={13} />} tone="text-danger" />
          </div>
        )}
      </div>
      {x.limitations.length > 0 && (
        <div className="mt-8">
          <Eyebrow>Limitations</Eyebrow>
          <ul className="flex flex-col gap-1.5 text-[0.8125rem] leading-relaxed text-muted">
            {x.limitations.map((l) => (
              <li key={l} className="flex gap-2.5">
                <span className="mt-[0.6rem] h-px w-2.5 shrink-0 bg-line-strong" aria-hidden />
                {l}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function NextSection({ source, e, index }: SectionProps) {
  const x = e.experiment!;
  return (
    <Section id="next" index={index} title="Next questions" lead="What the answer raised. Each can become an experiment of its own.">
      <ul>
        {x.followUps.map((f) => {
          const exp = f.experiment ? source.catalog.entities.get(f.experiment) : undefined;
          return (
            <li key={f.question} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1 border-b border-line py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_16rem]">
              <p className="text-[0.875rem] leading-relaxed text-fg">{f.question}</p>
              {exp ? (
                <Link href={exp.url} className="group flex items-center gap-1.5 text-xs text-muted hover:text-fg">
                  <span className="truncate underline decoration-[var(--border-strong)] underline-offset-2">{exp.name}</span>
                  <span className="shrink-0 text-subtle">({experimentStatusLabel[exp.experiment!.status].toLowerCase()})</span>
                  <ArrowRight size={11} className="shrink-0" aria-hidden />
                </Link>
              ) : (
                <span className="text-xs text-subtle">No experiment yet</span>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
