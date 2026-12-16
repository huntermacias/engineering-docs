import type { Source } from "../../content/source";
import { preview } from "../entity/parts";
import { type AtlasLayer, AtlasView } from "./atlas-view";

const LAYERS: { id: string; label: string; description: string; match: (kind: string | undefined, type: string, hasInterface: boolean, hasColumns: boolean) => boolean }[] = [
  { id: "capabilities", label: "Capabilities", description: "What the business does for customers.", match: (_k, t) => t === "capability" },
  { id: "interfaces", label: "Interfaces", description: "Operations clients call.", match: (_k, _t, i) => i },
  { id: "applications", label: "Applications", description: "Clients, gateways, services and workers.", match: (k) => ["client", "gateway", "service", "worker"].includes(k ?? "") },
  { id: "stores", label: "Stores and streams", description: "Caches, databases and topics.", match: (k) => ["cache", "database", "topic", "queue", "storage"].includes(k ?? "") },
  { id: "tables", label: "Tables", description: "Where the data actually lives.", match: (_k, _t, _i, c) => c },
  { id: "external", label: "Outside Halden", description: "Third parties.", match: (k) => k === "external" },
];

export function Atlas({ source }: { source: Source }) {
  const { catalog, project } = source;
  const membership = project.config.catalog.membershipRelation;
  const all = [...catalog.entities.values()];
  const layers: AtlasLayer[] = LAYERS.map((l) => ({
    id: l.id,
    label: l.label,
    description: l.description,
    entities: all
      .filter((e) => l.match(e.typeConfig.diagramKind, e.type, !!e.interface, !!e.columns))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ ...preview(e), label: e.interface ? `${e.interface.method} ${e.interface.path}` : e.columns ? e.name : undefined })),
  })).filter((l) => l.entities.length);

  const links: Record<string, string[]> = {};
  const add = (a: string, b: string) => {
    (links[a] ??= []).push(b);
    (links[b] ??= []).push(a);
  };
  for (const e of all) {
    for (const r of e.outgoing) if (r.type !== membership) add(r.source, r.target);
  }
  for (const [key, usages] of source.graph.lineageUsages) {
    if (key.includes(".")) continue;
    for (const u of usages) add(u.endpoint.id, key);
  }
  return <AtlasView layers={layers} links={links} />;
}
