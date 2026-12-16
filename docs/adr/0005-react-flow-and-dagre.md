# ADR 0005: React Flow with dagre layout for topologies

Status: accepted · 2026-12-16

## Decision
Render topologies with `@xyflow/react` using custom nodes and edges. Lay out with dagre (layered, deterministic). Long edges follow dagre's routing points. Topologies come either from a JSON spec or from the catalog (system, focus plus depth, or an explicit include list). A text list view and JSON copy are always available.

## Consequences
- Interactive selection, keyboard focus, fullscreen and highlighting from other components.
- dagre is unmaintained upstream but stable; ELK (`elkjs`, EPL-2.0) is the upgrade path for orthogonal routing and ports, loaded in a worker.
- React Flow's attribution stays visible, as its MIT licence allows removal but the project asks for it.
