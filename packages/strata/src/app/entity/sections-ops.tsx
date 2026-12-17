import { BellRing, FileSearch, Gauge, LayoutDashboard, Search, Waypoints, Wrench } from "lucide-react";
import Link from "next/link";
import type { ResolvedRef } from "../../content/graph";
import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";
import type { Block } from "./block";
import { EntityChip } from "./chip";
import type { DossierContext } from "./dossier";
import { CoverageMeter, SourceLine, StateDot, StateLabel } from "./evidence";
import { daysAgo, EditLink, Eyebrow, formatDate, Ledger, LevelMeter, preview, Section, Snippet } from "./parts";

const signalIcon = { dashboard: LayoutDashboard, logs: FileSearch, trace: Waypoints, metric: Gauge, alert: BellRing, query: Search, tool: Wrench } as const;

export function RefChip({ source, r }: { source: Source; r: ResolvedRef }) {
  if (r.kind === "entity") return <EntityChip entity={preview(r.entity)} />;
  const icon = ({ doc: "file", test: "checklist", signal: "activity", part: "code", key: "layers", claim: "target", run: "flask" } as Record<string, string>)[r.kind] ?? "route";
  return (
    <Link href={r.url} className="inline-flex max-w-full items-center gap-1.5 rounded-[5px] border border-line bg-raised px-1.5 py-0.5 align-middle text-[0.78rem] leading-5 text-fg transition-colors hover:border-line-strong hover:bg-hover">
      <Icon name={icon} size={12} className="shrink-0 text-subtle" />
      <span className="truncate">{r.label}</span>
    </Link>
  );
}

export function OperateSection({ source, entity: e }: DossierContext): Block | null {
  const own = e.signals;
  const diagnosing = e.error ? source.graph.signalsFor(e.id).filter((s) => s.owner.id !== e.id) : [];
  if (!own.length && !diagnosing.length) return null;
  const alerts = own.filter((s) => s.kind === "alert");
  const views = own.filter((s) => s.kind !== "alert");
  return {
    id: "operate",
    label: "Operate",
    meta: String(own.length + diagnosing.length),
    render: (index) => (
      <Section
        id="operate"
        index={index}
        title={e.error ? "Diagnose" : "Operate"}
        lead={e.error ? "Where to look when callers report this error." : "Where to look first, and what pages whom."}
        actions={<EditLink source={source} file={e.file} line={e.lines.signals} />}
      >
        <SourceLine section={source.knowledge.section(e, "signals")} />
        {alerts.length > 0 && (
          <div className="mb-9">
            <Eyebrow>Alerts</Eyebrow>
            <ul>
              {alerts.map((s) => {
                const external = s.runbook && /^https?:\/\//.test(s.runbook) ? s.runbook : undefined;
                const rb = s.runbook && !external ? source.graph.resolve(s.runbook.startsWith("doc:") ? s.runbook : `doc:${s.runbook}`) : external ? { url: external, label: new URL(external).hostname } : undefined;
                return (
                  <li key={s.id} id={`signal-${s.id}`} className="grid grid-cols-[minmax(0,1fr)] scroll-mt-28 gap-x-6 gap-y-1.5 border-b border-line py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_16rem]">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2.5">
                        <span className={cn("font-mono text-2xs font-medium uppercase tracking-wide", s.severity === "page" ? "text-danger" : "text-subtle")}>{s.severity === "page" ? "Pages" : s.severity}</span>
                        <span className="text-[0.875rem] font-medium text-fg">{s.title}</span>
                      </div>
                      {s.condition && <p className="mt-0.5 font-mono text-xs text-muted">{s.condition.startsWith("holds for ") ? `fires when the query ${s.condition}` : s.condition}</p>}
                      {s.description && <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{s.description}</p>}
                      {s.query && <Snippet code={s.query} language={s.language} className="mt-2" />}
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="text-subtle">Runbook</span>
                      {rb ? (
                        <Link href={rb.url} className="text-fg underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--fg-muted)]">
                          {rb.label}
                        </Link>
                      ) : (
                        <span className="text-warn">None. Whoever is paged starts from nothing.</span>
                      )}
                      {s.diagnoses.length > 0 && (
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="text-subtle">Diagnoses</span>
                          {s.diagnoses.map((d) => {
                            const r = source.graph.resolve(d);
                            return r ? <RefChip key={d} source={source} r={r} /> : null;
                          })}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {views.length > 0 && (
          <div className="mb-9">
            <Eyebrow>Dashboards, logs, metrics and traces</Eyebrow>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-8 md:grid-cols-2">
              {views.map((s) => {
                const I = signalIcon[s.kind];
                return (
                  <li key={s.id} id={`signal-${s.id}`} className="scroll-mt-28 border-b border-line py-3">
                    <div className="flex items-center gap-2">
                      <I size={14} className="shrink-0 text-subtle" aria-hidden />
                      <span className="text-[0.8125rem] font-medium text-fg">{s.title}</span>
                      <span className="ml-auto text-2xs capitalize text-subtle">{s.kind}</span>
                    </div>
                    {s.where && <p className="mt-1 text-xs text-muted">{s.where}</p>}
                    {s.description && <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{s.description}</p>}
                    {s.query && <Snippet code={s.query} language={s.language} className="mt-2" />}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {diagnosing.length > 0 && (
          <div>
            <Eyebrow>Signals that diagnose this error</Eyebrow>
            <ul>
              {diagnosing.map(({ signal: s, owner }) => (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1.5 border-b border-line py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_12rem]">
                  <div className="min-w-0">
                    <Link href={`${owner.url}#signal-${s.id}`} className="text-[0.8125rem] font-medium text-fg hover:underline">
                      {s.title}
                    </Link>
                    {s.description && <p className="mt-0.5 text-[0.8125rem] text-muted">{s.description}</p>}
                    {s.query && <Snippet code={s.query} language={s.language} className="mt-2" />}
                  </div>
                  <div className="text-xs text-subtle">
                    <span className="capitalize">{s.kind}</span> on <EntityChip entity={preview(owner)} plain />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    ),
  };
}

export function DevelopSection({ source, entity: e }: DossierContext): Block | null {
  const d = e.develop;
  if (!d) return null;
  const envs = d.environments;
  return {
    id: "develop",
    label: "Develop",
    render: (index) => (
      <Section id="develop" index={index} title="Develop" lead="Run it, test it, debug it and know how it is configured in each environment." actions={<EditLink source={source} file={e.file} line={e.lines.develop} />}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-9 lg:grid-cols-2">
          {d.run.length > 0 && (
            <div>
              <Eyebrow>Run</Eyebrow>
              <ul className="flex flex-col gap-4">
                {d.run.map((c) => (
                  <li key={c.command}>
                    <div className="mb-1.5 text-[0.8125rem] text-fg">{c.label}</div>
                    <Snippet code={c.command} />
                    {c.note && <p className="mt-1.5 text-xs leading-relaxed text-muted">{c.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {d.test.length > 0 && (
            <div>
              <Eyebrow>Test</Eyebrow>
              <ul className="flex flex-col gap-4">
                {d.test.map((c) => (
                  <li key={c.command}>
                    <div className="mb-1.5 text-[0.8125rem] text-fg">{c.label}</div>
                    <Snippet code={c.command} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {d.debug.length > 0 && (
          <div className="mt-9">
            <Eyebrow>Debugging recipes</Eyebrow>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 lg:grid-cols-3">
              {d.debug.map((r) => (
                <li key={r.title}>
                  <div className="text-[0.8125rem] font-medium text-fg">{r.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{r.text}</p>
                  {r.command && <Snippet code={r.command} className="mt-2" />}
                </li>
              ))}
            </ul>
          </div>
        )}
        {d.config.length > 0 && (
          <div className="mt-9">
            <Eyebrow>Configuration by environment</Eyebrow>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[46rem] text-[0.8125rem]">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-subtle">
                    <th className="px-3 py-2 font-medium">Key</th>
                    {envs.map((env) => (
                      <th key={env} className="px-3 py-2 font-medium capitalize">
                        {env}
                      </th>
                    ))}
                    <th className="px-3 py-2 font-medium">Affects</th>
                  </tr>
                </thead>
                <tbody>
                  {d.config.map((c) => {
                    const values = envs.map((env) => c.env[env] ?? c.default);
                    const varies = new Set(values).size > 1;
                    return (
                      <tr key={c.key} className="border-b border-line align-top last:border-0">
                        <td className="px-3 py-2.5">
                          <code className="font-mono text-xs text-fg">{c.key}</code>
                          <p className="mt-0.5 max-w-[22rem] text-xs leading-relaxed text-muted">{c.description}</p>
                        </td>
                        {values.map((v, i) => (
                          <td key={envs[i]} className={cn("whitespace-nowrap px-3 py-2.5 font-mono text-xs", c.secret ? "italic text-subtle" : varies && v !== c.default ? "text-accent-text" : "text-muted")}>
                            {v ?? "—"}
                          </td>
                        ))}
                        <td className="px-3 py-2.5">
                          <span className="flex flex-wrap gap-1">
                            {c.affects.map((a) => {
                              const r = source.graph.resolve(a);
                              return r ? <RefChip key={a} source={source} r={r} /> : null;
                            })}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-subtle">Values that differ from the default are highlighted. Secrets show where they come from, never their value.</p>
          </div>
        )}
      </Section>
    ),
  };
}

const statusTone: Record<string, string> = { passing: "bg-ok", flaky: "bg-warn", failing: "bg-danger", planned: "bg-line-strong" };

export function VerifySection({ source, entity: e }: DossierContext): Block | null {
  const v = e.verification;
  const endpoints = e.interface ? [e] : e.incoming.filter((r) => r.type === "servedBy").map((r) => source.catalog.entities.get(r.source)!).filter((x) => x.interface);
  const coveringOthers = e.error || e.interface ? source.graph.testsCovering(e.id) : [];
  if (!v && !endpoints.length && !coveringOthers.length) return null;
  const tests = v?.tests ?? [];
  return {
    id: "verify",
    label: "Verify",
    meta: tests.length ? String(tests.length) : undefined,
    render: (index) => (
      <Section id="verify" index={index} title="Verify" lead={tests.length ? "What is tested, how often, and what is not." : undefined} actions={v ? <EditLink source={source} file={e.file} line={e.lines.verification} /> : undefined}>
        {tests.length > 0 && (
          <div className="mb-9">
            <Eyebrow>Tests</Eyebrow>
            <SourceLine section={source.knowledge.section(e, "verification.tests")} />
            <ul>
              {tests.map((t) => {
                const ev = source.knowledge.testEvidence(t, e);
                return (
                <li key={t.id} id={`test-${t.id}`} className="grid grid-cols-[minmax(0,1fr)] scroll-mt-28 gap-x-6 gap-y-1.5 border-b border-line py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={cn("size-1.5 shrink-0 rounded-full", statusTone[t.status])} aria-hidden />
                      <span className="text-[0.8125rem] font-medium text-fg">{t.name}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 pl-3.5 text-xs text-subtle">
                      <span className="capitalize">{t.kind}</span>
                      <span className={cn("capitalize", t.status === "flaky" && "text-warn", t.status === "failing" && "text-danger")}>{t.status}</span>
                      {t.runs && <span>runs {t.runs.replace("-", " ")}</span>}
                      {t.location && <code className="font-mono [overflow-wrap:anywhere]">{t.location}</code>}
                    </div>
                    <p className="mt-1 pl-3.5 text-xs">
                      <StateLabel state={ev.current ? "verified" : ev.observed ? "observed" : "declared"}>
                        <span className={cn(ev.current ? "text-muted" : "text-warn")}>
                          {ev.summary}
                          {t.lastRun?.runs ? ` · ${t.lastRun.failures ? `${t.lastRun.failures} of ${t.lastRun.runs} recent runs failed` : `${t.lastRun.runs} recent runs, all passed`}` : ""}
                          {ev.observed && !ev.fresh && ev.passing ? `, older than ${source.knowledge.maxAgeDays} days: no longer counts as evidence` : ""}
                        </span>
                      </StateLabel>
                    </p>
                    {(t.asserts.length > 0 || t.injects.length > 0) && (
                      <p className="mt-1 pl-3.5 text-xs text-subtle">
                        {t.asserts.length > 0 && (
                          <>
                            Asserts <span className="font-mono text-muted">{t.asserts.join(", ")}</span>
                          </>
                        )}
                        {t.injects.length > 0 && (
                          <>
                            {t.asserts.length > 0 && " · "}Injects a real <span className="text-muted">{t.injects.join(", ")}</span> failure
                          </>
                        )}
                      </p>
                    )}
                    {t.note && <p className="mt-1 pl-3.5 text-xs leading-relaxed text-muted">{t.note}</p>}
                  </div>
                  <div className="flex flex-wrap content-start items-center gap-1">
                    <span className="mr-1 text-xs text-subtle">Covers</span>
                    {t.covers.map((c) => {
                      const r = source.graph.resolve(c);
                      return r ? <RefChip key={c} source={source} r={r} /> : null;
                    })}
                  </div>
                </li>
                );
              })}
            </ul>
          </div>
        )}
        {endpoints.map((ep) => (
          <div key={ep.id} className="mb-9">
            <Eyebrow>
              Scenario coverage · <Link href={ep.url} className="text-fg hover:underline">{ep.name}</Link>
            </Eyebrow>
            <ul className="rounded-lg border border-line">
              {ep.interface!.scenarios.map((s) => {
                const c = source.knowledge.coverage(ep, s);
                return (
                  <li key={s.id} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 border-b border-line px-3 py-2 last:border-0 md:grid-cols-[3rem_14rem_minmax(0,1fr)]">
                    <span className="flex items-center gap-2">
                      <CoverageMeter coverage={c} />
                    </span>
                    <Link href={`${ep.url}?scenario=${s.id}#interface`} className="text-[0.8125rem] text-fg hover:underline">
                      <span className={cn("mr-1.5 font-mono text-2xs tabular-nums", s.status >= 500 ? "text-danger" : s.status >= 400 ? "text-warn" : "text-ok")}>{s.status}</span>
                      {s.label}
                    </Link>
                    <span className={cn("col-span-2 text-xs leading-relaxed md:col-span-1", c.level <= 1 ? "text-warn" : "text-muted")}>{c.headline}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {coveringOthers.length > 0 && !tests.length && (
          <div className="mb-9">
            <Eyebrow>Tested by</Eyebrow>
            <ul className="flex flex-col gap-1.5">
              {coveringOthers.map(({ test, owner }) => (
                <li key={test.id} className="flex items-center gap-2 text-[0.8125rem]">
                  <span className={cn("size-1.5 rounded-full", statusTone[test.status])} aria-hidden />
                  <Link href={`${owner.url}#test-${test.id}`} className="text-fg hover:underline">
                    {test.name}
                  </Link>
                  <span className="text-xs text-subtle">
                    {test.kind} · {owner.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {v && (v.gaps.length > 0 || v.data.length > 0 || v.release.length > 0) && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-9 lg:grid-cols-3">
            {v.gaps.length > 0 && (
              <div>
                <Eyebrow>Known gaps</Eyebrow>
                <ul className="flex flex-col gap-2.5">
                  {v.gaps.map((g) => (
                    <li key={g.text} className="flex gap-2.5 text-[0.8125rem] leading-relaxed text-muted">
                      <span className={cn("mt-[0.45rem] size-1.5 shrink-0 rounded-full", g.severity === "high" ? "bg-danger" : g.severity === "medium" ? "bg-warn" : "bg-line-strong")} role="img" aria-label={`${g.severity} severity`} />
                      {g.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {v.data.length > 0 && (
              <div>
                <Eyebrow>Test data</Eyebrow>
                <ul className="flex flex-col gap-3">
                  {v.data.map((d) => (
                    <li key={d.name}>
                      <div className="text-[0.8125rem] text-fg">{d.name}</div>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">{d.description}</p>
                      {d.command && <Snippet code={d.command} className="mt-1.5" />}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {v.release.length > 0 && (
              <div>
                <Eyebrow>Release validation</Eyebrow>
                <ol className="flex flex-col gap-2 text-[0.8125rem] leading-relaxed text-muted">
                  {v.release.map((r, i) => (
                    <li key={r} className="flex gap-2.5">
                      <span className="font-mono text-2xs leading-[1.4rem] text-subtle">{i + 1}</span>
                      {r}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </Section>
    ),
  };
}

export function EvolveSection({ source, entity: e, now }: DossierContext): Block | null {
  const a = e.assessment;
  const facts = source.graph.evidence(e, now);
  const operational = ["service", "gateway", "worker"].includes(e.typeConfig.diagramKind ?? "") || !!e.interface;
  if (!a && !facts.decisions.length && !operational) return null;
  const criteria = source.project.config.assessment.criteria;
  const ratio = (x: number, y: number) => (y ? `${x} of ${y}` : "—");
  // Evidence a score cites that no longer holds: a test that went stale or started failing.
  const weakened = (refs: string[]) =>
    refs.flatMap((ref) => {
      if (!ref.startsWith("test:")) return [];
      const t = source.graph.tests.get(ref.slice(5));
      if (!t || (t.test.status === "planned" && !t.test.lastRun)) return [];
      const ev = source.knowledge.testEvidence(t.test, t.owner);
      return ev.current ? [] : [`${t.test.name} ${ev.summary}.`];
    });
  const endpointsHere = e.interface ? [e] : e.incoming.filter((r) => r.type === "servedBy").map((r) => source.catalog.entities.get(r.source)!).filter((x) => x.interface);
  const levels = endpointsHere.flatMap((ep) => ep.interface!.scenarios.map((sc) => source.knowledge.coverage(ep, sc)));
  const behaviours = e.outgoing.filter((r) => r.failure || r.edge === "sync" || r.edge === "data").map((r) => source.knowledge.behaviour(r).state);
  return {
    id: "evolve",
    label: "Maturity",
    meta: a ? `${Object.values(a.scores).reduce((s, x) => s + x.level, 0)}/${Object.keys(a.scores).length * 3}` : undefined,
    render: (index) => (
      <Section id="evolve" index={index} title="Maturity and decisions" actions={a ? <EditLink source={source} file={e.file} line={e.lines.assessment} /> : undefined}>
        {a ? (
          <>
            <p className="mb-5 text-[0.8125rem] text-muted">
              Assessed by {a.by} on {formatDate(a.date)} ({daysAgo(a.date, now)} days ago). Each score cites the evidence it rests on.
            </p>
            <ul className="border-t border-line">
              {criteria
                .filter((c) => a.scores[c.id])
                .map((c) => {
                  const s = a.scores[c.id]!;
                  const history = [...a.previous].reverse().map((p) => p.scores[c.id]).filter((x): x is number => x !== undefined);
                  const prev = a.previous.find((p) => p.scores[c.id] !== undefined);
                  const last = prev && { level: prev.scores[c.id]!, date: prev.date };
                  return (
                    <li key={c.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-2 border-b border-line py-3.5 md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,16rem)]">
                      <div>
                        <div className="text-[0.8125rem] font-medium text-fg">{c.label}</div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <LevelMeter level={s.level} />
                          <span className="text-xs text-muted">{c.levels[s.level]}</span>
                        </div>
                        {last && (
                          <div className="mt-1 text-2xs text-subtle" title={`Earlier levels, oldest first: ${history.join(", ")}`}>
                            {last.level === s.level ? (
                              <>Unchanged since {formatDate(last.date)}</>
                            ) : (
                              <>
                                <span className={last.level < s.level ? "text-ok" : "text-warn"}>{last.level < s.level ? "Up" : "Down"}</span> from {last.level} on {formatDate(last.date)}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                      <div>
                        <p className="text-[0.8125rem] leading-relaxed text-muted">{s.note}</p>
                        {weakened(s.evidence).map((w) => (
                          <p key={w} className="mt-1.5 flex items-start gap-1.5 text-xs text-warn">
                            <StateDot state="unknown" className="mt-[3px]" />
                            Weaker since the review: {w}
                          </p>
                        ))}
                      </div>
                      <div className="flex flex-wrap content-start gap-1">
                        {s.evidence.length ? (
                          s.evidence.map((ref) => {
                            const r = source.graph.resolve(ref);
                            return r ? <RefChip key={ref} source={source} r={r} /> : null;
                          })
                        ) : (
                          <span className="text-xs text-warn">No evidence cited</span>
                        )}
                      </div>
                    </li>
                  );
                })}
            </ul>
          </>
        ) : (
          <p className="mb-5 text-[0.8125rem] text-subtle">Not assessed yet. The facts below are computed from the catalog and can seed a first assessment.</p>
        )}
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
          <div>
            <Eyebrow>Computed from the catalog</Eyebrow>
            <Ledger
              labelWidth="15rem"
              rows={[
                { label: "Alerts with a runbook", value: ratio(facts.alertsWithRunbook, facts.alerts) },
                { label: "Situations with asserted evidence", value: ratio(levels.filter((c) => c.level >= 3).length, levels.length) },
                { label: "Response fields with known origin", value: ratio(facts.fieldsWithLineage, facts.fields) },
                { label: "Dependencies with designed failure", value: ratio(facts.dependenciesWithBehaviour, facts.dependencies) },
                { label: "… confirmed by a test, drill or incident", value: ratio(behaviours.filter((b) => b === "verified" || b === "observed").length, behaviours.length) },
                { label: "Tests", value: facts.tests ? Object.entries(facts.testsByStatus).map(([k, n]) => `${n} ${k}`).join(" · ") : "—" },
                { label: "Last verified", value: facts.daysSinceVerified === undefined ? "Never" : `${facts.daysSinceVerified} days ago` },
              ]}
            />
          </div>
          <div>
            <Eyebrow>Decisions</Eyebrow>
            {facts.decisions.length ? (
              <ul>
                {facts.decisions.map((d) => (
                  <li key={d.url} className="border-b border-line py-2 last:border-0">
                    <Link href={d.url} className="text-[0.8125rem] text-fg hover:underline">
                      {d.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.8125rem] text-subtle">No decision records reference this yet.</p>
            )}
          </div>
        </div>
      </Section>
    ),
  };
}
