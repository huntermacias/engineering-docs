import { topologyFromCatalog } from "../../components/architecture/from-catalog";
import { TopologyView } from "../../components/architecture/topology-view";
import type { Source } from "../../content/source";
import { impactConsequences } from "../entity/dossier";
import { previewMap } from "../entity/parts";
import { ImpactExplorer, type ImpactScenario } from "./impact-explorer";

export function ImpactPage({ source }: { source: Source }) {
  const { catalog, project } = source;
  const capType = project.config.catalog.capabilityType;
  const system = [...catalog.entities.values()].find((e) => e.type === "system");
  const candidates = [...catalog.entities.values()]
    .filter((e) => e.typeConfig.inTopology && e.incoming.some((r) => r.edge !== "none" || r.failure))
    .sort((a, b) => a.typeConfig.plural.localeCompare(b.typeConfig.plural) || a.name.localeCompare(b.name));
  const scenarios: Record<string, ImpactScenario> = {};
  for (const c of candidates) {
    const impact = source.graph.impact(c.id);
    const cons = impactConsequences(source, c.id, impact.filter((n) => n.id !== c.id));
    scenarios[c.id] = {
      nodes: impact.map((n) => ({ id: n.id, state: n.state, reason: n.reason, path: n.path, assumed: n.assumed })),
      errors: cons.errors.map((e) => e.id),
      alerts: cons.alerts.map(({ signal, owner }) => {
        const rb = signal.runbook ? source.graph.resolve(signal.runbook.startsWith("doc:") ? signal.runbook : `doc:${signal.runbook}`) : undefined;
        return { title: signal.title, url: `${owner.url}#signal-${signal.id}`, severity: signal.severity, runbook: rb ? { title: rb.label, url: rb.url } : undefined };
      }),
    };
  }
  const capabilities = catalog.byType(capType).map((e) => e.id);
  const customerFacing = [...catalog.entities.values()].filter((e) => e.interface || e.type === capType || e.typeConfig.diagramKind === "client").map((e) => e.id);
  const spec = topologyFromCatalog(catalog, project.config, system ? { system: system.id, groupByType: false, title: "Halden, painted by failure impact" } : { title: "System" });
  const entityUrls = Object.fromEntries([...catalog.entities.values()].map((e) => [e.id, e.url]));
  const initial = scenarios["catalog-cache"] ? "catalog-cache" : candidates[0]!.id;
  return (
    <div className="mx-auto w-full max-w-[84rem] px-4 pb-28 pt-10 md:px-6">
      <header className="max-w-[48rem]">
        <p className="font-mono text-2xs text-subtle">Impact</p>
        <h1 className="mt-2 text-[2.125rem] font-semibold leading-[1.1] tracking-[-0.026em]">What breaks when something fails</h1>
        <p className="mt-4 text-[1.0625rem] leading-relaxed text-muted">
          Choose a component. Strata follows every recorded dependency and its designed failure behaviour (fail, fall back, degrade, isolate or queue) to show which customer capabilities break, which only degrade, and why. Where behaviour was never recorded, it assumes the worst and says so.
        </p>
      </header>
      <div className="mt-8">
        <TopologyView spec={spec} entityUrls={entityUrls} linkId="impact-map" height={460} />
      </div>
      <div className="mt-10">
        <ImpactExplorer
          candidates={candidates.map((c) => ({ id: c.id, group: c.typeConfig.plural }))}
          scenarios={scenarios}
          previews={previewMap(source)}
          capabilities={capabilities}
          customerFacing={customerFacing}
          linkId="impact-map"
          initial={initial}
        />
      </div>
    </div>
  );
}
