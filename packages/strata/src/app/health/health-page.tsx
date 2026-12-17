import Link from "next/link";
import type { Entity, Relation } from "../../content/catalog";
import { type BehaviourState, COVERAGE_LABELS, type Coverage, importerLabel } from "../../content/knowledge";
import type { Scenario } from "../../content/facets";
import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import { ArrowRight } from "lucide-react";
import { EntityChip } from "../entity/chip";
import { CoverageMeter, StateDot, StateLabel } from "../entity/evidence";
import { editHref, formatDate, preview } from "../entity/parts";
import { HealthList } from "./health-list";
import { HealthQuestions } from "./health-questions";
import { knowledgeQuestions } from "../../content/knowledge-questions";

const TIER_RANK: Record<string, number> = { critical: 0, important: 1, supporting: 2 };

function tierOf(source: Source, e: Entity) {
  const own = e.fields.tier as string | undefined;
  if (own) return own;
  const served = e.outgoing.find((r) => r.type === "servedBy");
  return (served && (source.catalog.entities.get(served.target)?.fields.tier as string | undefined)) ?? "supporting";
}

export function HealthPage({ source }: { source: Source }) {
  const k = source.knowledge;
  const gaps = source.gaps().map((g) => ({ ...g, edit: editHref(source, g.file, g.line) }));
  const entities = [...source.catalog.entities.values()];

  // Where knowledge comes from: leaves per import source, and what people wrote.
  const derivedBySource = new Map<string, number>();
  let declared = 0;
  const authoredFiles = new Set<string>();
  for (const e of entities) {
    for (const o of e.provenance.derived.values()) derivedBySource.set(o.source, (derivedBySource.get(o.source) ?? 0) + 1);
    declared += e.provenance.declared.size;
    if (e.provenance.authoredFile) authoredFiles.add(e.provenance.authoredFile);
  }
  const configOrder = (id: string) => source.project.config.imports.findIndex((i) => i.id === id);
  const derivedTotal = [...derivedBySource.values()].reduce((a, b) => a + b, 0);
  const drift = entities.reduce((n, e) => n + e.provenance.drift.length, 0);
  const unknowns = entities.reduce((n, e) => n + e.unknowns.length + e.outgoing.filter((r) => r.failure?.onFailure === "unknown").length, 0);

  // Situations by evidence level, weakest and most important first.
  const situations: { endpoint: Entity; scenario: Scenario; coverage: Coverage; tier: string }[] = [];
  for (const e of entities) if (e.interface) for (const s of e.interface.scenarios) situations.push({ endpoint: e, scenario: s, coverage: k.coverage(e, s), tier: tierOf(source, e) });
  situations.sort((a, b) => a.coverage.level / a.coverage.max - b.coverage.level / b.coverage.max || (TIER_RANK[a.tier] ?? 3) - (TIER_RANK[b.tier] ?? 3) || a.endpoint.name.localeCompare(b.endpoint.name));
  const byLevel = [0, 1, 2, 3, 4].map((l) => situations.filter((s) => s.coverage.level === l).length);

  // Failure behaviour of every dependency edge, by how well it is known.
  const edges: { relation: Relation; state: BehaviourState; headline: string; tier: string }[] = [];
  for (const e of entities) {
    if (!["service", "gateway", "worker"].includes(e.typeConfig.diagramKind ?? "")) continue;
    for (const r of e.outgoing) {
      if (r.edge !== "sync" && r.edge !== "data" && !r.failure) continue;
      const b = k.behaviour(r);
      edges.push({ relation: r, state: b.state, headline: b.headline, tier: tierOf(source, e) });
    }
  }
  const stateOrder: BehaviourState[] = ["disputed", "assumed", "unknown", "designed", "observed", "verified"];
  edges.sort((a, b) => stateOrder.indexOf(a.state) - stateOrder.indexOf(b.state) || (TIER_RANK[a.tier] ?? 3) - (TIER_RANK[b.tier] ?? 3));
  const edgeCounts = stateOrder.map((s) => [s, edges.filter((x) => x.state === s).length] as const);

  return (
    <div className="mx-auto w-full max-w-[72rem] px-4 pb-28 pt-10 md:px-6">
      <header className="max-w-[50rem]">
        <p className="font-mono text-2xs text-subtle">Health · as of {formatDate(k.asOf.toISOString().slice(0, 10))}</p>
        <h1 className="mt-2 text-[2.125rem] font-semibold leading-[1.1] tracking-[-0.026em]">Knowledge health</h1>
        <p className="mt-4 text-[1.0625rem] leading-relaxed text-muted">
          What we know, what we only think we know, and what to look at next. A link to a test is a claim; a recent passing run that checks what makes a situation distinct is evidence. Everything here is recomputed on every build, and each item names where to act.
        </p>
      </header>

      <HealthQuestions q={knowledgeQuestions(source.catalog, source.project.config, k)} />

      <h2 className="mt-20 border-t border-line-strong pt-6 text-[0.8125rem] font-medium text-subtle">The detail behind the answers</h2>

      {/* Sources */}
      <section aria-labelledby="h-sources" className="mt-6">
        <SectionHead id="h-sources" title="Where the knowledge comes from" meta={`${derivedTotal} facts imported · ${declared} written`} />
        <table className="w-full text-[0.8125rem]">
          <thead className="sr-only">
            <tr>
              <th>Source</th>
              <th>Reads</th>
              <th>Facts</th>
              <th>As of</th>
            </tr>
          </thead>
          <tbody>
            {[...source.catalog.imports].sort((a, b) => configOrder(a.id) - configOrder(b.id)).map((i) => (
              <tr key={i.id} className="border-b border-line">
                <td className="py-2 pr-4">
                  <span className="inline-flex items-center gap-2">
                    <StateDot state="derived" />
                    <span className="text-fg">{i.id}</span>
                    <span className="text-xs text-subtle">{importerLabel(i.importer)}</span>
                  </span>
                </td>
                <td className="hidden py-2 pr-4 font-mono text-2xs text-subtle md:table-cell">{i.inputs.length === 1 ? i.inputs[0] : `${i.inputs[0]!.replace(/\/[^/]+$/, "/")} · ${i.inputs.length} files`}</td>
                <td className="py-2 pr-4 text-right font-mono text-xs tabular-nums text-muted">{derivedBySource.get(i.id) ?? 0}</td>
                <td className="py-2 text-right text-xs text-subtle">{i.stale ? <span className="text-warn">changed since import</span> : i.asOf ? formatDate(i.asOf) : "—"}</td>
              </tr>
            ))}
            <tr className="border-b border-line">
              <td className="py-2 pr-4">
                <span className="inline-flex items-center gap-2">
                  <StateDot state="declared" />
                  <span className="text-fg">Written by people</span>
                  <span className="text-xs text-subtle">purpose, lineage, rules, failure behaviour</span>
                </span>
              </td>
              <td className="hidden py-2 pr-4 font-mono text-2xs text-subtle md:table-cell">content/catalog/ · {authoredFiles.size} files</td>
              <td className="py-2 pr-4 text-right font-mono text-xs tabular-nums text-muted">{declared}</td>
              <td className="py-2 text-right text-xs text-subtle">—</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-3 text-xs text-subtle">
          {drift ? (
            <>
              <span className="text-warn">{drift} written fact{drift > 1 ? "s disagree" : " disagrees"} with an artifact.</span> Strata keeps the written value and lists the disagreement below.{" "}
            </>
          ) : (
            "No written fact disagrees with an artifact. "
          )}
          {unknowns > 0 && `${unknowns} recorded unknown${unknowns > 1 ? "s" : ""}. `}
          Imports never overwrite what people wrote.
        </p>
      </section>

      {/* Situations */}
      <section aria-labelledby="h-situations" className="mt-14">
        <SectionHead id="h-situations" title="Endpoint situations by evidence" meta={`${situations.length} situations`} />
        <ol className="mb-6 grid grid-cols-5 border-y border-line text-center" aria-label="Situations per evidence level">
          {byLevel.map((n, l) => (
            <li key={l} className={cn("border-line px-2 py-3", l > 0 && "border-l")}>
              <span className={cn("block font-mono text-xl tabular-nums", n === 0 ? "text-subtle" : l <= 1 ? "text-warn" : "text-fg")}>{n}</span>
              <span className="mt-0.5 block text-2xs text-subtle">
                {l} · {COVERAGE_LABELS[l]}
              </span>
            </li>
          ))}
        </ol>
        <p className="mb-4 max-w-[52rem] text-xs leading-relaxed text-subtle">
          0 nothing claims it · 1 a test claims it, but has no passing run in the last {k.maxAgeDays} days · 2 a current run exercises it · 3 that run asserts what makes the situation distinct · 4 the dependency failure behind it is injected for real. Only failure situations can reach 4.
        </p>
        <ul>
          {situations.map(({ endpoint, scenario, coverage }) => (
            <li key={`${endpoint.id}#${scenario.id}`} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 border-b border-line py-2.5 md:grid-cols-[3.25rem_16rem_minmax(0,1fr)]">
              <span className="pt-1">
                <CoverageMeter coverage={coverage} />
              </span>
              <Link href={endpoint.interface!.pipeline.some((x) => x.data || x.cache) ? `${endpoint.url}lifecycle/?situation=${scenario.id}` : `${endpoint.url}?scenario=${scenario.id}#interface`} className="min-w-0 self-start text-[0.8125rem] text-fg hover:underline">
                <span className="truncate">{scenario.label}</span>
                <span className="block truncate text-2xs text-subtle">{endpoint.name}</span>
              </Link>
              <p className="col-start-2 text-[0.8125rem] leading-relaxed text-muted md:col-start-auto">
                {coverage.headline}
                {coverage.caveats.length > 0 && <span className="block text-xs text-warn">{coverage.caveats.join(" ")}</span>}
                {scenario.experiment && source.catalog.entities.get(scenario.experiment) && (
                  <span className="block text-xs text-subtle">
                    One request cannot test it. Investigated in{" "}
                    <Link href={source.catalog.entities.get(scenario.experiment)!.url} className="text-muted underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                      {source.catalog.entities.get(scenario.experiment)!.name}
                    </Link>
                  </span>
                )}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* Behaviour */}
      <section aria-labelledby="h-behaviour" className="mt-14">
        <SectionHead id="h-behaviour" title="Failure behaviour by evidence" meta={`${edges.length} dependencies`} />
        <p className="mb-2 max-w-[52rem] text-xs leading-relaxed text-subtle">
          Designed means a person wrote down what happens. Observed means production showed it, in an incident or on purpose-built monitoring. Verified means a current test or a recent drill injected the failure and checked. The weakest are listed first.
        </p>
        <p className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-subtle">
          {edgeCounts.map(([s, n]) => (
            <StateLabel key={s} state={s}>
              <span className={cn(n && (s === "assumed" || s === "unknown" || s === "disputed") ? "text-warn" : "")}>
                {n} {s}
              </span>
            </StateLabel>
          ))}
        </p>
        <ul>
          {edges
            .filter((x) => x.state !== "verified")
            .slice(0, 14)
            .map(({ relation: r, state, headline }) => {
              const from = source.catalog.entities.get(r.source)!;
              const to = source.catalog.entities.get(r.target)!;
              return (
                <li key={`${r.source}>${r.target}:${r.type}`} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 border-b border-line py-2.5 md:grid-cols-[1rem_22rem_minmax(0,1fr)]">
                  <span className="pt-1.5">
                    <StateDot state={state} />
                  </span>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[0.8125rem]">
                    <EntityChip entity={preview(from)} plain />
                    <ArrowRight size={12} className="text-subtle" aria-hidden />
                    <EntityChip entity={preview(to)} plain />
                  </span>
                  <p className="col-start-2 text-[0.8125rem] leading-relaxed text-muted md:col-start-auto">
                    {r.failure?.onFailure !== "unknown" && r.failure?.behaviour}
                    {state !== "designed" && <span className={cn("block text-xs", state === "unknown" || state === "assumed" ? "text-warn" : "text-subtle")}>{headline}</span>}
                  </p>
                </li>
              );
            })}
        </ul>
      </section>

      <section aria-labelledby="h-gaps" className="mt-14">
        <SectionHead id="h-gaps" title="What to fix" meta={`${gaps.length} gaps`} />
        <HealthList gaps={gaps} />
      </section>
    </div>
  );
}

function SectionHead({ id, title, meta }: { id: string; title: string; meta?: string }) {
  return (
    <header className="mb-4 flex items-baseline gap-3 border-b border-line pb-2.5">
      <h2 id={id} className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-fg">
        {title}
      </h2>
      {meta && <span className="ml-auto font-mono text-2xs tabular-nums text-subtle">{meta}</span>}
    </header>
  );
}
