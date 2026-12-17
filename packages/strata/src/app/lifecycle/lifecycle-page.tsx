import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { Entity } from "../../content/catalog";
import type { Scenario, Stage } from "../../content/facets";
import type { Source } from "../../content/source";
import { COVERAGE_LABELS } from "../../content/knowledge";
import { Method } from "../entity/parts";
import { LifecycleExplorer, type LifecycleLane, type LifecycleSituation, type LifecycleStep } from "./lifecycle-explorer";

/** An endpoint gets a lifecycle view when its pipeline shows data at some stage. */
export function hasLifecycle(e: Entity) {
  return !!e.interface && e.interface.scenarios.length > 1 && e.interface.pipeline.some((s) => s.data || s.cache);
}

const GROUPS = [
  { id: "normal", label: "Normal" },
  { id: "data", label: "Data" },
  { id: "failure", label: "Failure" },
  { id: "load", label: "Load" },
] as const;

function laneKey(stage: Pick<Stage, "at" | "part">) {
  return stage.part ? `${stage.at}/${stage.part}` : stage.at;
}

/**
 * Turns an endpoint's pipeline into situations a reader can step through.
 * Every step says where its content comes from: written by a person,
 * recorded in an experiment run, or predicted and unchecked.
 */
export function buildLifecycle(source: Source, e: Entity) {
  const api = e.interface!;
  const lanes = new Map<string, LifecycleLane>();
  const addLane = (key: string) => {
    if (lanes.has(key)) return;
    const [at, part] = key.split("/") as [string, string | undefined];
    const ent = source.catalog.entities.get(at);
    const p = part ? ent?.anatomy?.parts.find((x) => x.id === part) : undefined;
    lanes.set(key, {
      key,
      entity: at,
      entityName: ent?.name ?? at,
      part,
      label: p?.name ?? ent?.name ?? at,
      kind: p?.kind ?? ent?.typeConfig.label.toLowerCase(),
      icon: ent?.typeConfig.icon,
      url: p ? `${ent!.url}#part-${p.id}` : (ent?.url ?? "#"),
    });
  };
  for (const st of api.pipeline) {
    if (st.from) addLane(st.from);
    addLane(laneKey(st));
  }
  // Order lanes by entity first appearance, parts by anatomy order.
  const entityOrder: string[] = [];
  for (const l of lanes.values()) if (!entityOrder.includes(l.entity)) entityOrder.push(l.entity);
  const ordered = [...lanes.values()].sort((a, b) => {
    const ea = entityOrder.indexOf(a.entity);
    const eb = entityOrder.indexOf(b.entity);
    if (ea !== eb) return ea - eb;
    const parts = source.catalog.entities.get(a.entity)?.anatomy?.parts.map((p) => p.id) ?? [];
    return (a.part ? parts.indexOf(a.part) : -1) - (b.part ? parts.indexOf(b.part) : -1);
  });

  const rules = new Map(api.rules.map((r) => [r.id, r.text]));
  const keyInfo = (ref: string) => {
    for (const ent of source.catalog.entities.values()) {
      const k = ent.keys.find((x) => x.id === ref);
      if (k) return { pattern: k.pattern, url: `${ent.url}#key-${k.id}`, ttl: k.ttl };
    }
    return undefined;
  };

  const situations: LifecycleSituation[] = api.scenarios.map((s) => situation(source, e, s, keyInfo, rules));
  return { lanes: ordered, situations };

  function situation(source: Source, e: Entity, s: Scenario, key: typeof keyInfo, ruleText: Map<string, string>): LifecycleSituation {
    const stages = api.pipeline.map((st, index) => ({ st, index })).filter(({ st }) => !st.scenarios || st.scenarios.includes(s.id));
    let prev: string | undefined;
    let cumulative = 0;
    const steps: LifecycleStep[] = stages.map(({ st, index }) => {
      const lane = laneKey(st);
      const from = st.from ?? prev;
      prev = lane;
      cumulative += st.ms ?? 0;
      const run = st.observed ? source.graph.resolve(st.observed) : undefined;
      const k = st.cache ? key(st.cache.key) : undefined;
      return {
        index,
        lane,
        from: from === lane ? undefined : from,
        kind: st.kind,
        title: st.title,
        detail: st.detail,
        decision: st.decision,
        ms: st.ms,
        at: cumulative,
        data: st.data,
        cache: st.cache && { key: k?.pattern ?? st.cache.key, url: k?.url, before: st.cache.before, after: st.cache.after },
        provenance:
          run?.kind === "run"
            ? {
                state: "recorded",
                run: { label: run.run.id, url: run.url, date: run.run.date, environment: run.run.environment.kind, synthetic: run.run.synthetic, version: run.run.subject.version, experiment: run.experiment.name },
              }
            : { state: st.predicted ? "predicted" : "designed" },
        rules: st.rules.map((id) => ({ id, text: ruleText.get(id) ?? "" })),
      };
    });
    const firstCache = steps.find((x) => x.cache);
    const lastCache = [...steps].reverse().find((x) => x.cache);
    const err = s.error ? source.catalog.entities.get(s.error) : undefined;
    const cov = source.knowledge.coverage(e, s);
    const exp = s.experiment ? source.catalog.entities.get(s.experiment) : undefined;

    let failure: LifecycleSituation["failure"];
    if (s.failureOf) {
      const target = source.catalog.entities.get(s.failureOf);
      const rel = [...source.catalog.entities.values()].flatMap((x) => x.outgoing).find((r) => r.target === s.failureOf && stages.some(({ st }) => st.at === r.source));
      if (rel) {
        const b = source.knowledge.behaviour(rel);
        const claimRef = `claim:${rel.source}#failure:${rel.target}`;
        const experiments = [...source.catalog.entities.values()]
          .filter((x) => x.experiment?.tests.includes(claimRef))
          .map((x) => ({ name: x.name, url: x.url, status: x.experiment!.status }));
        failure = { target: target?.name ?? s.failureOf, owner: source.catalog.entities.get(rel.source)!.name, designed: rel.failure?.behaviour, mode: rel.failure?.onFailure, state: b.state, headline: b.headline, experiments };
      }
    }

    return {
      id: s.id,
      label: s.label,
      when: s.when,
      group: s.group ?? (s.failureOf ? "failure" : s.status >= 400 ? "failure" : "normal"),
      status: s.status,
      error: err?.error ? { code: err.error.code ?? err.id, url: err.url } : undefined,
      latencyMs: s.latencyMs,
      steps,
      totalMs: Math.round(cumulative * 10) / 10,
      cacheBefore: firstCache?.cache?.before,
      cacheAfter: lastCache?.cache ? (lastCache.cache.after === "unchanged" ? lastCache.cache.before : lastCache.cache.after) : undefined,
      queries: steps.filter((x) => x.kind === "fetch" && source.catalog.entities.get(x.lane.split("/")[0]!)?.typeConfig.diagramKind === "database" && !/connection/i.test(x.title)).length,
      predicted: steps.some((x) => x.provenance.state === "predicted"),
      recorded: steps.some((x) => x.provenance.state === "recorded"),
      coverage: { level: cov.level, max: cov.max, label: COVERAGE_LABELS[cov.level]!, headline: cov.headline },
      experiment: exp?.experiment ? { name: exp.name, url: exp.url, status: exp.experiment.status, runs: exp.runs.length } : undefined,
      failure,
    };
  }
}

export function LifecyclePage({ source, entity: e }: { source: Source; entity: Entity }) {
  const { lanes, situations } = buildLifecycle(source, e);
  return (
    <div className="mx-auto w-full max-w-[84rem] px-4 pb-28 pt-8 md:px-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[0.8125rem] text-subtle">
        <Link href="/catalog/" className="hover:text-fg">
          Catalog
        </Link>
        <ChevronRight size={12} className="opacity-60" aria-hidden />
        <Link href={`/catalog/${e.type}/`} className="hover:text-fg">
          {e.typeConfig.plural}
        </Link>
        <ChevronRight size={12} className="opacity-60" aria-hidden />
        <Link href={e.url} className="hover:text-fg">
          {e.name}
        </Link>
        <ChevronRight size={12} className="opacity-60" aria-hidden />
        <span className="text-muted">Lifecycle</span>
      </nav>
      <header className="mt-6 max-w-[52rem]">
        <p className="flex items-center gap-2 font-mono text-[0.8125rem] text-muted">
          <Method method={e.interface!.method} />
          {e.interface!.path}
        </p>
        <h1 className="mt-2 text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.026em] sm:text-[2.125rem]">What happens to one request</h1>
        <p className="mt-3 text-[1.0625rem] leading-relaxed text-muted">
          Pick a situation and step through it: which part of which component acts, what it decides, what the data looks like at that moment and what the cache holds before and after. Each step says whether it was written down, recorded in a run, or predicted and never checked.
        </p>
      </header>
      <LifecycleExplorer endpoint={{ id: e.id, name: e.name, url: e.url }} lanes={lanes} situations={situations} groups={GROUPS.filter((g) => situations.some((s) => s.group === g.id)).map((g) => ({ ...g }))} />
    </div>
  );
}
