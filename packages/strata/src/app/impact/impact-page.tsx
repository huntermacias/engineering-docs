import type { Source } from "../../content/source";
import { impactConsequences } from "../entity/dossier";
import { previewMap } from "../entity/parts";
import { ImpactExplorer, type ImpactScenario } from "./impact-explorer";

export function ImpactPage({ source }: { source: Source }) {
  const { catalog, project } = source;
  const capType = project.config.catalog.capabilityType;
  const candidates = [...catalog.entities.values()]
    .filter((e) => e.typeConfig.inTopology && e.incoming.some((r) => r.edge !== "none" || r.failure))
    .sort((a, b) => a.typeConfig.plural.localeCompare(b.typeConfig.plural) || a.name.localeCompare(b.name));
  const scenarios: Record<string, ImpactScenario> = {};
  for (const c of candidates) {
    const impact = source.graph.impact(c.id);
    const cons = impactConsequences(source, c.id, impact.filter((n) => n.id !== c.id));
    scenarios[c.id] = {
      nodes: impact.map((n) => {
        const r = n.relation;
        const viaCapability = r?.type === project.config.catalog.capabilityRelation;
        const b = r && !viaCapability ? source.knowledge.behaviour(r) : undefined;
        return {
          id: n.id,
          state: n.state,
          reason: n.reason,
          path: n.path,
          assumed: n.assumed,
          mode: !r ? "origin" : viaCapability ? "relies" : n.disputed ? n.disputed.observed : r.failure && r.failure.onFailure !== "unknown" ? r.failure.onFailure : n.assumed ? "assumed" : "fail",
          timeoutMs: r?.failure?.timeoutMs,
          retries: r?.failure?.retries || undefined,
          evidence: b && { state: b.state, headline: b.headline },
          disputed: n.disputed,
        };
      }),
      errors: cons.errors.map((e) => e.id),
      alerts: cons.alerts.map(({ signal, owner }) => {
        const rb = signal.runbook ? source.graph.resolve(signal.runbook.startsWith("doc:") ? signal.runbook : `doc:${signal.runbook}`) : undefined;
        return { title: signal.title, url: `${owner.url}#signal-${signal.id}`, severity: signal.severity, runbook: rb ? { title: rb.label, url: rb.url } : undefined };
      }),
    };
  }
  const capabilities = catalog.byType(capType).map((e) => e.id);
  const customerFacing = [...catalog.entities.values()].filter((e) => e.interface || e.type === capType || e.typeConfig.diagramKind === "client").map((e) => e.id);
  const initial = scenarios["catalog-cache"] ? "catalog-cache" : candidates[0]!.id;
  return (
    <div className="mx-auto w-full max-w-[84rem] px-4 pb-28 pt-10 md:px-6">
      <header className="max-w-[48rem]">
        <p className="font-mono text-2xs text-subtle">Impact</p>
        <h1 className="mt-2 text-[2.125rem] font-semibold leading-[1.1] tracking-[-0.026em]">What breaks when something fails</h1>
        <p className="mt-4 text-[1.0625rem] leading-relaxed text-muted">
          Choose a component. Strata follows every recorded dependency and its failure behaviour to predict which capabilities break, which only degrade, and why. Each step says what the prediction rests on: a design someone wrote down, a check that confirmed it, a check that contradicted it, or nothing at all.
        </p>
      </header>
      <div className="mt-10">
        <ImpactExplorer
          candidates={candidates.map((c) => ({ id: c.id, group: c.typeConfig.plural }))}
          scenarios={scenarios}
          previews={previewMap(source)}
          capabilities={capabilities}
          customerFacing={customerFacing}
          initial={initial}
        />
      </div>
    </div>
  );
}
