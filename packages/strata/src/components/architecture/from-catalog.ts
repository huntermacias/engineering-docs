import type { Catalog, Entity } from "../../content/catalog";
import type { SiteConfig } from "../../config/schema";
import type { TopologySpec } from "./spec";

export interface CatalogTopologyOptions {
  /** Include every entity that is a member of this system entity. */
  system?: string;
  /** Include entities within `depth` hops of this entity. */
  focus?: string;
  depth?: number;
  /** Include exactly these entities (relations between them are drawn). */
  include?: string[];
  /** Group nodes by entity type. */
  groupByType?: boolean;
  title?: string;
  direction?: "LR" | "TB";
}

/**
 * Derives a topology from catalog relationships, so diagrams never drift from
 * the structured source of truth.
 */
export function topologyFromCatalog(catalog: Catalog, config: SiteConfig, opts: CatalogTopologyOptions): TopologySpec {
  const relTypes = config.catalog.relationTypes;
  const membership = config.catalog.membershipRelation;
  const isEdge = (type: string) => (relTypes[type]?.edge ?? "none") !== "none";
  const candidates = [...catalog.entities.values()].filter((e) => e.typeConfig.inTopology);

  let selected: Entity[];
  if (opts.include) {
    const wanted = new Set(opts.include);
    selected = [...catalog.entities.values()].filter((e) => wanted.has(e.id));
  } else if (opts.system) {
    selected = candidates.filter((e) => e.outgoing.some((r) => r.type === membership && r.target === opts.system));
  } else if (opts.focus) {
    const depth = opts.depth ?? 1;
    const ids = new Set([opts.focus]);
    let frontier = [opts.focus];
    for (let d = 0; d < depth; d++) {
      const next: string[] = [];
      for (const id of frontier) {
        const e = catalog.entities.get(id);
        if (!e) continue;
        for (const r of [...e.outgoing, ...e.incoming]) {
          if (!isEdge(r.type)) continue;
          const other = r.source === id ? r.target : r.source;
          if (!ids.has(other)) {
            ids.add(other);
            next.push(other);
          }
        }
      }
      frontier = next;
    }
    selected = candidates.filter((e) => ids.has(e.id));
  } else {
    selected = candidates;
  }

  const ids = new Set(selected.map((e) => e.id));
  const groups = opts.groupByType
    ? [...new Set(selected.map((e) => e.type))].map((t) => ({ id: t, label: catalog.types.find((x) => x.id === t)?.plural ?? t }))
    : [];

  const nodes = selected.map((e) => {
    const meta: Record<string, string> = {};
    if (e.owner) meta.owner = e.owner;
    for (const f of e.typeConfig.fields.slice(0, 4)) {
      const v = e.fields[f.key];
      if (v !== undefined) meta[f.label.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
    }
    return {
      id: e.id,
      label: e.name,
      kind: (e.typeConfig.diagramKind ?? "service") as TopologySpec["nodes"][number]["kind"],
      group: opts.groupByType ? e.type : undefined,
      description: e.summary || undefined,
      entity: e.id,
      meta,
    };
  });

  const edges: TopologySpec["edges"] = [];
  for (const e of selected) {
    for (const r of e.outgoing) {
      const kind = relTypes[r.type]?.edge;
      if (!kind || kind === "none" || !ids.has(r.target)) continue;
      edges.push({ source: r.source, target: r.target, kind, label: r.edgeLabel, description: r.note });
    }
  }

  return {
    version: 1,
    title: opts.title,
    direction: opts.direction ?? "LR",
    layout: "auto",
    groups,
    nodes,
    edges,
  };
}
