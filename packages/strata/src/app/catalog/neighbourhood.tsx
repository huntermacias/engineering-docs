import { topologyFromCatalog } from "../../components/architecture/from-catalog";
import { TopologyView } from "../../components/architecture/topology-view";
import type { Entity } from "../../content/catalog";
import type { Source } from "../../content/source";

export function EntityNeighbourhood({ source, entity }: { source: Source; entity: Entity }) {
  const spec = topologyFromCatalog(source.catalog, source.project.config, { focus: entity.id, depth: 1, title: `${entity.name} · direct relationships` });
  if (spec.nodes.length < 2) return null;
  const entityUrls = Object.fromEntries([...source.catalog.entities.values()].map((e) => [e.id, e.url]));
  return <TopologyView spec={spec} entityUrls={entityUrls} height={Math.min(420, 140 + spec.nodes.length * 34)} />;
}
