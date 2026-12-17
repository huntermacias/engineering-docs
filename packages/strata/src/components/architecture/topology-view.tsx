"use client";

import {
  Background,
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import {
  ArrowRight,
  Boxes,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  Database,
  Globe,
  HardDrive,
  Layers,
  ListTree,
  Maximize2,
  Minimize2,
  MonitorSmartphone,
  Network,
  Radio,
  RotateCcw,
  Server,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { cn } from "../../ui/cn";
import { layoutTopology, NODE_H, NODE_W } from "./layout";
import { edgeId, reachability, type TopologyEdge, type TopologySpec } from "./spec";

const kindIcon: Record<string, ComponentType<{ size?: number; className?: string; strokeWidth?: number }>> = {
  client: MonitorSmartphone,
  gateway: Network,
  service: Server,
  worker: Workflow,
  database: Database,
  cache: Zap,
  queue: Layers,
  topic: Radio,
  external: Cloud,
  storage: HardDrive,
  group: Boxes,
};

const kindLabel: Record<string, string> = {
  client: "Client",
  gateway: "Gateway",
  service: "Service",
  worker: "Worker",
  database: "Database",
  cache: "Cache",
  queue: "Queue",
  topic: "Topic",
  external: "External",
  storage: "Storage",
  group: "Group",
};

const edgeKindLabel = { sync: "Synchronous call", async: "Asynchronous message", data: "Data access" } as const;

export interface TopologyViewProps {
  spec: TopologySpec;
  /** Identifier other components use to drive highlighting (for example a request journey). */
  linkId?: string;
  height?: number;
  /** Resolved entity page URLs keyed by entity id. */
  entityUrls?: Record<string, string>;
  caption?: string;
}

type NodeData = {
  label: string;
  kind: string;
  state: "normal" | "selected" | "related" | "dimmed" | "active";
  /** Failure-impact state painted by the impact explorer. */
  impact?: ImpactPaint;
  direction: "LR" | "TB";
  collapsedCount?: number;
};

type GroupData = { label: string; collapsed: boolean; onToggle: () => void };

type EdgeData = {
  kind: TopologyEdge["kind"];
  label?: string;
  state: "normal" | "highlight" | "dimmed" | "active";
  showLabel: boolean;
  /** Layout routing points between source and target, for edges that skip ranks. */
  waypoints?: { x: number; y: number }[];
};

/** Polyline through the waypoints with rounded corners. Returns the path and its label anchor. */
function routedPath(points: { x: number; y: number }[], radius = 10): [string, number, number] {
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const prev = points[i - 1]!;
    const next = points[i + 1]!;
    const d1 = Math.hypot(p.x - prev.x, p.y - prev.y);
    const d2 = Math.hypot(next.x - p.x, next.y - p.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    const a = { x: p.x - ((p.x - prev.x) / (d1 || 1)) * r, y: p.y - ((p.y - prev.y) / (d1 || 1)) * r };
    const b = { x: p.x + ((next.x - p.x) / (d2 || 1)) * r, y: p.y + ((next.y - p.y) / (d2 || 1)) * r };
    d += ` L ${a.x} ${a.y} Q ${p.x} ${p.y} ${b.x} ${b.y}`;
  }
  const last = points.at(-1)!;
  d += ` L ${last.x} ${last.y}`;
  const mid = points[Math.floor(points.length / 2)]!;
  return [d, mid.x, mid.y];
}

export type ImpactPaint = "down" | "degraded" | "delayed" | "contained";

const impactLabel: Record<ImpactPaint, string> = { down: "Down", degraded: "Degraded", delayed: "Delayed", contained: "Contained" };

/** Highlight request sent by linked components. */
export interface TopologyHighlight {
  linkId: string;
  nodes: string[];
  edges: [string, string][];
  label?: string;
  /** Optional per-node impact state; nodes listed here are painted instead of dimmed. */
  states?: Record<string, ImpactPaint>;
}

const lastHighlight = new Map<string, TopologyHighlight | null>();

export function emitTopologyHighlight(detail: TopologyHighlight | { linkId: string; clear: true }) {
  lastHighlight.set(detail.linkId, "clear" in detail ? null : detail);
  window.dispatchEvent(new CustomEvent("strata:topology-highlight", { detail }));
}

const ServiceNode = memo(function ServiceNode({ data }: NodeProps<Node<NodeData>>) {
  const Icon = kindIcon[data.kind] ?? Server;
  const horizontal = data.direction === "LR";
  return (
    <div
      className={cn(
        "flex h-full w-full items-center gap-2.5 rounded-md border bg-raised px-2.5 transition-[opacity,border-color,box-shadow] duration-150",
        data.state === "selected" && "border-fg shadow-[0_0_0_3px_color-mix(in_oklch,var(--accent-base)_22%,transparent)]",
        data.state === "active" && "border-accent shadow-[0_0_0_3px_color-mix(in_oklch,var(--accent-base)_28%,transparent)]",
        data.state === "related" && "border-line-strong",
        data.state === "normal" && "border-line-strong",
        data.state === "dimmed" && "border-line opacity-35",
        data.impact === "down" && "!border-danger !opacity-100 bg-[color-mix(in_oklch,var(--danger)_10%,var(--bg-raised))] shadow-[0_0_0_3px_color-mix(in_oklch,var(--danger)_18%,transparent)]",
        data.impact === "degraded" && "!border-warn !opacity-100 bg-[color-mix(in_oklch,var(--warn)_10%,var(--bg-raised))]",
        data.impact === "delayed" && "!border-dashed !border-accent !opacity-100",
        data.impact === "contained" && "!border-line-strong !opacity-100",
      )}
      style={{ width: NODE_W, height: NODE_H }}
    >
      <Handle type="target" position={horizontal ? Position.Left : Position.Top} className="!size-1 !min-h-0 !min-w-0 !border-0 !bg-transparent" isConnectable={false} />
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-[5px] border border-line bg-inset", data.state === "active" ? "text-accent-text" : "text-muted")}>
        <Icon size={14} strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[12.5px] font-medium text-fg">{data.label}</span>
        <span className={cn("block truncate text-[10.5px] text-subtle", data.impact === "down" && "text-danger", data.impact === "degraded" && "text-warn", data.impact === "delayed" && "text-accent-text")}>
          {data.impact ? `${impactLabel[data.impact]} · ` : ""}
          {kindLabel[data.kind] ?? data.kind}
          {data.collapsedCount ? ` · ${data.collapsedCount} hidden` : ""}
        </span>
      </span>
      <Handle type="source" position={horizontal ? Position.Right : Position.Bottom} className="!size-1 !min-h-0 !min-w-0 !border-0 !bg-transparent" isConnectable={false} />
    </div>
  );
});

const GroupNode = memo(function GroupNode({ data }: NodeProps<Node<GroupData>>) {
  return (
    <div className="h-full w-full rounded-lg border border-dashed border-line-strong bg-[color-mix(in_oklch,var(--fg)_1.5%,transparent)]">
      <button
        type="button"
        onClick={data.onToggle}
        className="nodrag flex items-center gap-1 px-2.5 pt-2 text-[11px] font-medium text-subtle transition-colors hover:text-fg"
        aria-label={`Collapse group ${data.label}`}
      >
        <ChevronDown size={12} aria-hidden />
        {data.label}
      </button>
    </div>
  );
});

const TopologyEdgeView = memo(function TopologyEdgeView(props: EdgeProps<Edge<EdgeData>>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd } = props;
  const wp = data?.waypoints;
  const [path, labelX, labelY] = wp?.length
    ? routedPath([{ x: sourceX, y: sourceY }, ...wp, { x: targetX, y: targetY }])
    : getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 10, offset: 14 });
  const state = data?.state ?? "normal";
  const stroke = state === "active" ? "var(--accent)" : state === "highlight" ? "var(--fg-muted)" : state === "dimmed" ? "var(--border)" : "var(--border-strong)";
  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: state === "active" ? 2 : state === "highlight" ? 1.5 : 1.25,
          strokeDasharray: data?.kind === "async" ? "5 4" : data?.kind === "data" ? "1.5 3.5" : undefined,
          transition: "stroke 150ms",
        }}
        className={state === "active" ? "strata-edge-active" : undefined}
      />
      {data?.label && (data.showLabel || state === "active" || state === "highlight") && (
        <EdgeLabelRenderer>
          <div
            className={cn(
              "nodrag nopan pointer-events-none absolute rounded-sm border px-1.5 py-px font-mono text-[10px] leading-4",
              state === "active" ? "border-accent bg-raised text-fg" : "border-line bg-bg text-subtle",
            )}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

const nodeTypes = { service: ServiceNode, group: GroupNode };
const edgeTypes = { topology: TopologyEdgeView };

/** Replaces the members of collapsed groups with a single summary node. */
function collapse(spec: TopologySpec, collapsed: Set<string>): { spec: TopologySpec; counts: Map<string, number> } {
  if (!collapsed.size) return { spec, counts: new Map() };
  const counts = new Map<string, number>();
  const mapId = new Map<string, string>();
  const nodes: TopologySpec["nodes"] = [];
  for (const n of spec.nodes) {
    if (n.group && collapsed.has(n.group)) {
      const gid = `group:${n.group}`;
      mapId.set(n.id, gid);
      counts.set(gid, (counts.get(gid) ?? 0) + 1);
    } else nodes.push(n);
  }
  for (const g of spec.groups) {
    if (collapsed.has(g.id)) nodes.push({ id: `group:${g.id}`, label: g.label, kind: "group", meta: {} });
  }
  const seen = new Set<string>();
  const edges = spec.edges
    .map((e) => ({ ...e, source: mapId.get(e.source) ?? e.source, target: mapId.get(e.target) ?? e.target }))
    .filter((e) => {
      const k = `${e.source}>${e.target}>${e.kind}`;
      if (e.source === e.target || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  return { spec: { ...spec, nodes, edges, groups: spec.groups.filter((g) => !collapsed.has(g.id)) }, counts };
}

export function TopologyView(props: TopologyViewProps) {
  return (
    <ReactFlowProvider>
      <TopologyInner {...props} />
    </ReactFlowProvider>
  );
}

function TopologyInner({ spec: original, linkId, height = 440, entityUrls = {}, caption }: TopologyViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  const [mounted, setMounted] = useState(false);
  const [view, setView] = useState<"diagram" | "list">("diagram");
  const [direction, setDirection] = useState(original.direction);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Set<TopologyEdge["kind"]>>(() => new Set(["sync", "async", "data"]));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [fullscreen, setFullscreen] = useState(false);
  const [external, setExternal] = useState<TopologyHighlight | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!linkId) return;
    const pending = lastHighlight.get(linkId);
    if (pending) setExternal(pending);
    const on = (e: Event) => {
      const d = (e as CustomEvent<TopologyHighlight | { linkId: string; clear: true }>).detail;
      if (d.linkId !== linkId) return;
      setExternal("clear" in d ? null : d);
    };
    window.addEventListener("strata:topology-highlight", on);
    return () => window.removeEventListener("strata:topology-highlight", on);
  }, [linkId]);

  useEffect(() => {
    const on = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const { spec, counts } = useMemo(() => {
    const filtered = { ...original, edges: original.edges.filter((e) => kinds.has(e.kind)) };
    return collapse(filtered, collapsed);
  }, [original, kinds, collapsed]);

  const presentKinds = useMemo(() => [...new Set(original.edges.map((e) => e.kind))], [original]);

  const layout = useMemo(() => {
    if (original.layout === "manual" && !collapsed.size) {
      return { nodes: new Map(spec.nodes.map((n) => [n.id, n.position ?? { x: 0, y: 0 }])), groups: layoutTopology(spec, direction).groups, waypoints: new Map<number, { x: number; y: number }[]>() };
    }
    return layoutTopology(spec, direction);
  }, [spec, direction, original.layout, collapsed.size]);

  const focus = selected ?? hovered;
  const reach = useMemo(() => (focus ? reachability(spec, focus) : null), [spec, focus]);
  const neighbours = useMemo(() => {
    if (!focus) return null;
    const set = new Set<string>([focus]);
    for (const e of spec.edges) {
      if (e.source === focus) set.add(e.target);
      if (e.target === focus) set.add(e.source);
    }
    return set;
  }, [spec, focus]);

  const toggleGroup = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const nodes = useMemo<Node[]>(() => {
    const groupNodes: Node<GroupData>[] = [...layout.groups.entries()].map(([id, box]) => ({
      id: `groupbox:${id}`,
      type: "group",
      position: { x: box.x, y: box.y },
      data: { label: spec.groups.find((g) => g.id === id)?.label ?? id, collapsed: false, onToggle: () => toggleGroup(id) },
      style: { width: box.width, height: box.height },
      selectable: false,
      draggable: false,
      focusable: false,
      zIndex: -1,
    }));
    const extNodes = new Set(external?.nodes ?? []);
    const serviceNodes: Node<NodeData>[] = spec.nodes
      .filter((n) => layout.nodes.has(n.id))
      .map((n) => {
        let state: NodeData["state"] = "normal";
        const impact = external?.states?.[n.id];
        if (external) state = impact ? "normal" : extNodes.has(n.id) ? "active" : "dimmed";
        else if (focus) state = n.id === focus ? "selected" : neighbours?.has(n.id) || reach?.downstream.has(n.id) || reach?.upstream.has(n.id) ? "related" : "dimmed";
        return {
          id: n.id,
          type: "service",
          position: layout.nodes.get(n.id)!,
          data: { label: n.label, kind: n.kind, state, direction, collapsedCount: counts.get(n.id), impact },
          draggable: false,
          ariaLabel: `${n.label}, ${kindLabel[n.kind] ?? n.kind}`,
        };
      });
    return [...groupNodes, ...serviceNodes];
  }, [layout, spec, focus, neighbours, reach, external, direction, counts, toggleGroup]);

  const edges = useMemo<Edge<EdgeData>[]>(() => {
    const extEdges = new Set((external?.edges ?? []).map(([s, t]) => `${s}>${t}`));
    const showLabels = spec.edges.length <= 14;
    return spec.edges.map((e, i) => {
      let state: EdgeData["state"] = "normal";
      if (external) state = extEdges.has(`${e.source}>${e.target}`) || extEdges.has(`${e.target}>${e.source}`) ? "active" : "dimmed";
      else if (focus) {
        const touches = e.source === focus || e.target === focus;
        const downstream = (e.source === focus || reach?.downstream.has(e.source)) && reach?.downstream.has(e.target);
        const upstream = (e.target === focus || reach?.upstream.has(e.target)) && reach?.upstream.has(e.source);
        state = touches || downstream || upstream ? "highlight" : "dimmed";
      }
      return {
        id: edgeId(e, i),
        source: e.source,
        target: e.target,
        type: "topology",
        data: { kind: e.kind, label: e.label, state, showLabel: showLabels, waypoints: layout.waypoints.get(i) },
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: state === "active" ? "var(--accent)" : state === "dimmed" ? "var(--border)" : "var(--fg-subtle)" },
        focusable: false,
        zIndex: state === "active" || state === "highlight" ? 1 : 0,
      };
    });
  }, [spec, focus, reach, external, layout]);

  useEffect(() => {
    const t = setTimeout(() => flow.fitView({ padding: 0.12, duration: 200 }), 30);
    return () => clearTimeout(t);
  }, [layout, flow, fullscreen]);

  const selectedNode = selected ? original.nodes.find((n) => n.id === selected) : null;
  const dependsOn = selected ? original.edges.filter((e) => e.source === selected) : [];
  const usedBy = selected ? original.edges.filter((e) => e.target === selected) : [];
  const label = (id: string) => original.nodes.find((n) => n.id === id)?.label ?? id;

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void containerRef.current?.requestFullscreen?.();
  };

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(original, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore */
    }
  };

  const tool = "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-subtle transition-colors hover:bg-hover hover:text-fg";

  return (
    <figure
      data-component="topology"
      ref={containerRef}
      className={cn("not-prose flex flex-col overflow-hidden rounded-lg border border-line bg-bg", fullscreen && "rounded-none border-0")}
      aria-label={caption ?? original.title ?? "Service topology"}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
        <span className="mr-auto truncate px-1.5 text-xs font-medium text-fg">{original.title ?? "Topology"}</span>
        {presentKinds.length > 1 &&
          presentKinds.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kinds.has(k)}
              onClick={() =>
                setKinds((prev) => {
                  const next = new Set(prev);
                  if (next.has(k)) next.delete(k);
                  else next.add(k);
                  return next;
                })
              }
              className={cn(tool, kinds.has(k) ? "text-fg" : "text-subtle line-through decoration-[var(--fg-subtle)]")}
              title={`Show ${edgeKindLabel[k].toLowerCase()} edges`}
            >
              <svg width="18" height="6" aria-hidden>
                <line x1="0" y1="3" x2="18" y2="3" stroke="currentColor" strokeWidth="1.5" strokeDasharray={k === "async" ? "4 3" : k === "data" ? "1.5 3" : undefined} />
              </svg>
              {k === "sync" ? "Sync" : k === "async" ? "Async" : "Data"}
            </button>
          ))}
        <span className="mx-1 h-4 w-px bg-[var(--border)]" aria-hidden />
        <button type="button" className={tool} onClick={() => setDirection((d) => (d === "LR" ? "TB" : "LR"))} title="Switch layout direction" disabled={view === "list"}>
          <ArrowRight size={13} className={cn("transition-transform", direction === "TB" && "rotate-90")} aria-hidden />
          {direction === "LR" ? "Horizontal" : "Vertical"}
        </button>
        <button type="button" className={tool} onClick={() => setView((v) => (v === "list" ? "diagram" : "list"))} aria-pressed={view === "list"} title="Show as text">
          <ListTree size={13} aria-hidden />
          {view === "list" ? "Diagram" : "List"}
        </button>
        <button type="button" className={tool} onClick={copyJson} title="Copy topology definition as JSON">
          <Copy size={13} aria-hidden />
          {copied ? "Copied" : "JSON"}
        </button>
        <button type="button" className={tool} onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} title={fullscreen ? "Exit full screen" : "Full screen"}>
          {fullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
      </div>

      {view === "list" || !mounted ? (
        <TopologyList spec={original} entityUrls={entityUrls} height={fullscreen ? undefined : height} hidden={!mounted && view === "diagram"} />
      ) : (
        <div className="relative" style={{ height: fullscreen ? "calc(100vh - 41px)" : height }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            fitViewOptions={{ padding: 0.12 }}
            minZoom={0.2}
            maxZoom={1.8}
            nodesConnectable={false}
            nodesDraggable={false}
            elementsSelectable
            panOnScroll={false}
            zoomOnScroll={fullscreen}
            zoomOnPinch
            preventScrolling={fullscreen}
            onNodeClick={(_, n) => {
              if (n.type !== "service") return;
              if (n.id.startsWith("group:")) {
                toggleGroup(n.id.slice(6));
                return;
              }
              setExternal(null);
              setSelected((s) => (s === n.id ? null : n.id));
            }}
            onNodeMouseEnter={(_, n) => n.type === "service" && setHovered(n.id)}
            onNodeMouseLeave={() => setHovered(null)}
            onPaneClick={() => {
              setSelected(null);
              setExternal(null);
            }}
            proOptions={{ hideAttribution: false }}
          >
            <Background gap={18} size={1} color="var(--viz-grid)" />
          </ReactFlow>
          <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1">
            <div className="pointer-events-auto flex items-center rounded-md border border-line bg-raised p-0.5 shadow-pop">
              <button type="button" className="inline-flex size-6 items-center justify-center rounded-sm text-sm text-muted hover:bg-hover hover:text-fg" onClick={() => flow.zoomIn({ duration: 150 })} aria-label="Zoom in">
                +
              </button>
              <button type="button" className="inline-flex size-6 items-center justify-center rounded-sm text-sm text-muted hover:bg-hover hover:text-fg" onClick={() => flow.zoomOut({ duration: 150 })} aria-label="Zoom out">
                −
              </button>
              <button type="button" className="inline-flex size-6 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg" onClick={() => flow.fitView({ padding: 0.12, duration: 200 })} aria-label="Fit to view">
                <RotateCcw size={12} />
              </button>
            </div>
            {collapsed.size > 0 && (
              <button type="button" onClick={() => setCollapsed(new Set())} className="pointer-events-auto rounded-md border border-line bg-raised px-2 py-1 text-2xs text-muted shadow-pop hover:text-fg">
                Expand all groups
              </button>
            )}
          </div>
          {external?.label && (
            <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md border border-line bg-raised px-2.5 py-1 text-xs text-fg shadow-pop">{external.label}</div>
          )}
          {selectedNode && (
            <aside className="absolute right-2 top-2 flex max-h-[calc(100%-1rem)] w-72 flex-col overflow-hidden rounded-lg bg-raised text-[0.8125rem] shadow-overlay" aria-label={`${selectedNode.label} details`}>
              <div className="flex items-start gap-2 border-b border-line px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-2xs text-subtle">{kindLabel[selectedNode.kind]}</p>
                  <p className="truncate font-medium text-fg">{selectedNode.label}</p>
                </div>
                <button type="button" onClick={() => setSelected(null)} aria-label="Close details" className="-mr-1 rounded-sm p-1 text-subtle hover:bg-hover hover:text-fg">
                  <X size={14} />
                </button>
              </div>
              <div tabIndex={0} className="min-h-0 overflow-y-auto px-3.5 py-3">
                {selectedNode.description && <p className="leading-relaxed text-muted">{selectedNode.description}</p>}
                {Object.keys(selectedNode.meta).length > 0 && (
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    {Object.entries(selectedNode.meta).map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-subtle">{k}</dt>
                        <dd className="truncate text-right font-mono text-[11px] text-fg">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {[
                  { title: "Depends on", items: dependsOn.map((e) => ({ id: e.target, e })) },
                  { title: "Used by", items: usedBy.map((e) => ({ id: e.source, e })) },
                ].map(
                  (g) =>
                    g.items.length > 0 && (
                      <div key={g.title} className="mt-3">
                        <p className="mb-1 text-2xs font-medium text-subtle">{g.title}</p>
                        <ul>
                          {g.items.map(({ id, e }) => (
                            <li key={`${id}-${e.kind}`}>
                              <button type="button" onClick={() => setSelected(id)} className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded-sm px-1.5 py-1 text-left hover:bg-hover">
                                <ChevronRight size={11} className="text-subtle" aria-hidden />
                                <span className="flex-1 truncate text-fg">{label(id)}</span>
                                {e.label && <span className="truncate font-mono text-[10.5px] text-subtle">{e.label}</span>}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ),
                )}
              </div>
              {(selectedNode.entity || selectedNode.href) && (
                <div className="border-t border-line px-3.5 py-2.5">
                  <Link href={(selectedNode.entity && entityUrls[selectedNode.entity]) || selectedNode.href || "#"} className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-text hover:underline">
                    <Globe size={12} aria-hidden /> Open catalog entry
                  </Link>
                </div>
              )}
            </aside>
          )}
        </div>
      )}
      {caption && <figcaption className="border-t border-line px-3.5 py-2 text-xs text-subtle">{caption}</figcaption>}
    </figure>
  );
}

/** Accessible text representation; also the server-rendered fallback before the canvas mounts. */
function TopologyList({ spec, entityUrls, height, hidden }: { spec: TopologySpec; entityUrls: Record<string, string>; height?: number; hidden?: boolean }) {
  const label = (id: string) => spec.nodes.find((n) => n.id === id)?.label ?? id;
  return (
    <div tabIndex={hidden ? undefined : 0} className={cn("focus-visible:outline-none", hidden ? "overflow-hidden [&>*]:invisible" : "overflow-y-auto")} style={height ? { height } : undefined}>
      <table className="w-full text-[0.8125rem]">
        <thead>
          <tr className="border-b border-line text-left text-xs text-subtle">
            <th className="px-3.5 py-2 font-medium">Component</th>
            <th className="px-3.5 py-2 font-medium">Kind</th>
            <th className="px-3.5 py-2 font-medium">Depends on</th>
          </tr>
        </thead>
        <tbody>
          {spec.nodes.map((n) => {
            const deps = spec.edges.filter((e) => e.source === n.id);
            const url = n.entity ? entityUrls[n.entity] : n.href;
            return (
              <tr key={n.id} className="border-b border-line align-top last:border-0">
                <td className="px-3.5 py-2 font-medium text-fg">{url ? <Link href={url} className="hover:underline">{n.label}</Link> : n.label}</td>
                <td className="px-3.5 py-2 text-muted">{kindLabel[n.kind]}</td>
                <td className="px-3.5 py-2 text-muted">
                  {deps.length
                    ? deps.map((e, i) => (
                        <span key={i} className="mr-3 inline-block">
                          {label(e.target)}
                          <span className="ml-1 text-2xs text-subtle">({e.label ?? edgeKindLabel[e.kind].toLowerCase()})</span>
                        </span>
                      ))
                    : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
