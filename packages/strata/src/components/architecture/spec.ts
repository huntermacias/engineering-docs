import { z } from "zod";

/**
 * Portable topology definition. The same structure is produced from the
 * catalog, read from JSON files, and exported by the Studio, so every path
 * renders through one component.
 */
export const nodeKinds = ["client", "gateway", "service", "worker", "database", "cache", "queue", "topic", "external", "storage", "group"] as const;
export const edgeKinds = ["sync", "async", "data"] as const;

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/, "ids may contain letters, digits, '.', '_', ':' and '-'");

export const topologyNodeSchema = z
  .object({
    id,
    label: z.string(),
    kind: z.enum(nodeKinds).default("service"),
    group: z.string().optional(),
    description: z.string().optional(),
    /** Catalog entity this node represents. Enables navigation to its page. */
    entity: z.string().optional(),
    href: z.string().optional(),
    meta: z.record(z.string(), z.string()).default({}),
    position: z.object({ x: z.number(), y: z.number() }).optional(),
  })
  .strict();

export const topologyEdgeSchema = z
  .object({
    id: z.string().optional(),
    source: z.string(),
    target: z.string(),
    kind: z.enum(edgeKinds).default("sync"),
    label: z.string().optional(),
    description: z.string().optional(),
  })
  .strict();

export const topologySchema = z
  .object({
    version: z.literal(1).default(1),
    title: z.string().optional(),
    direction: z.enum(["LR", "TB"]).default("LR"),
    layout: z.enum(["auto", "manual"]).default("auto"),
    groups: z.array(z.object({ id, label: z.string() }).strict()).default([]),
    nodes: z.array(topologyNodeSchema).min(1, "a topology needs at least one node").max(400, "topologies are limited to 400 nodes"),
    edges: z.array(topologyEdgeSchema).max(2000).default([]),
  })
  .strict()
  .superRefine((spec, ctx) => {
    const ids = new Set<string>();
    spec.nodes.forEach((n, i) => {
      if (ids.has(n.id)) ctx.addIssue({ code: "custom", path: ["nodes", i, "id"], message: `duplicate node id "${n.id}"` });
      ids.add(n.id);
    });
    const groups = new Set(spec.groups.map((g) => g.id));
    spec.nodes.forEach((n, i) => {
      if (n.group && !groups.has(n.group)) ctx.addIssue({ code: "custom", path: ["nodes", i, "group"], message: `unknown group "${n.group}"` });
    });
    spec.edges.forEach((e, i) => {
      if (!ids.has(e.source)) ctx.addIssue({ code: "custom", path: ["edges", i, "source"], message: `unknown node "${e.source}"` });
      if (!ids.has(e.target)) ctx.addIssue({ code: "custom", path: ["edges", i, "target"], message: `unknown node "${e.target}"` });
    });
    if (spec.layout === "manual") {
      spec.nodes.forEach((n, i) => {
        if (!n.position) ctx.addIssue({ code: "custom", path: ["nodes", i, "position"], message: "manual layout requires a position on every node" });
      });
    }
  });

export type TopologySpec = z.output<typeof topologySchema>;
export type TopologyNode = z.output<typeof topologyNodeSchema>;
export type TopologyEdge = z.output<typeof topologyEdgeSchema>;

export const edgeId = (e: TopologyEdge, i: number) => e.id ?? `${e.source}->${e.target}:${i}`;

/** Nodes reachable downstream (dependencies) and upstream (dependents) of a node. */
export function reachability(spec: TopologySpec, nodeId: string) {
  const out = new Map<string, string[]>();
  const inc = new Map<string, string[]>();
  for (const e of spec.edges) {
    out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
    inc.set(e.target, [...(inc.get(e.target) ?? []), e.source]);
  }
  const walk = (start: string, graph: Map<string, string[]>) => {
    const seen = new Set<string>();
    const stack = [start];
    while (stack.length) {
      const n = stack.pop()!;
      for (const m of graph.get(n) ?? []) if (!seen.has(m) && m !== start) {
        seen.add(m);
        stack.push(m);
      }
    }
    return seen;
  };
  return { downstream: walk(nodeId, out), upstream: walk(nodeId, inc) };
}
