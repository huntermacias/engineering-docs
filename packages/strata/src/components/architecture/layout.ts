import dagre from "@dagrejs/dagre";
import type { TopologySpec } from "./spec";

export const NODE_W = 168;
export const NODE_H = 48;
const GROUP_PAD = { x: 20, top: 34, bottom: 18 };

export interface LaidOut {
  nodes: Map<string, { x: number; y: number }>;
  groups: Map<string, { x: number; y: number; width: number; height: number }>;
  /** Interior routing points for edges that span more than one rank, keyed by edge index. */
  waypoints: Map<number, { x: number; y: number }[]>;
}

/** Layered layout using dagre. Deterministic for a given spec. */
export function layoutTopology(spec: TopologySpec, direction: "LR" | "TB" = spec.direction, hiddenGroups: Set<string> = new Set()): LaidOut {
  const g = new dagre.graphlib.Graph({ compound: true, multigraph: true });
  g.setGraph({ rankdir: direction, nodesep: direction === "LR" ? 22 : 34, ranksep: direction === "LR" ? 56 : 56, marginx: 8, marginy: 8 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const grp of spec.groups) g.setNode(`group:${grp.id}`, { label: grp.label, paddingTop: GROUP_PAD.top });
  for (const n of spec.nodes) {
    if (n.group && hiddenGroups.has(n.group)) continue;
    g.setNode(n.id, { width: NODE_W, height: NODE_H });
    if (n.group) g.setParent(n.id, `group:${n.group}`);
  }
  const visible = (id: string) => g.hasNode(id);
  spec.edges.forEach((e, i) => {
    if (visible(e.source) && visible(e.target)) g.setEdge(e.source, e.target, { weight: e.kind === "sync" ? 2 : 1 }, String(i));
  });
  dagre.layout(g);

  const nodes = new Map<string, { x: number; y: number }>();
  for (const n of spec.nodes) {
    if (!visible(n.id)) continue;
    const p = g.node(n.id) as { x: number; y: number };
    nodes.set(n.id, { x: p.x - NODE_W / 2, y: p.y - NODE_H / 2 });
  }
  const groups = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const grp of spec.groups) {
    const members = spec.nodes.filter((n) => n.group === grp.id && nodes.has(n.id)).map((n) => nodes.get(n.id)!);
    if (!members.length) continue;
    const minX = Math.min(...members.map((m) => m.x)) - GROUP_PAD.x;
    const minY = Math.min(...members.map((m) => m.y)) - GROUP_PAD.top;
    const maxX = Math.max(...members.map((m) => m.x + NODE_W)) + GROUP_PAD.x;
    const maxY = Math.max(...members.map((m) => m.y + NODE_H)) + GROUP_PAD.bottom;
    groups.set(grp.id, { x: minX, y: minY, width: maxX - minX, height: maxY - minY });
  }
  const waypoints = new Map<number, { x: number; y: number }[]>();
  spec.edges.forEach((e, i) => {
    if (!visible(e.source) || !visible(e.target)) return;
    const data = g.edge({ v: e.source, w: e.target, name: String(i) }) as { points?: { x: number; y: number }[] } | undefined;
    const pts = data?.points ?? [];
    // dagre returns [start, ...interior, end]; only long edges have dummy-node interior points worth keeping.
    if (pts.length > 3) waypoints.set(i, pts.slice(1, -1));
  });
  return { nodes, groups, waypoints };
}
