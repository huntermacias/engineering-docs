# ADR 0008: Datasets must declare provenance

Status: accepted · 2026-12-16

## Decision
Every dataset used by a chart has a sibling `<file>.meta.yaml` declaring `provenance` (`observed`, `modeled`, `illustrative`), whether it is `synthetic`, units, method and source. A chart without it fails the build. Charts display provenance next to the title.

## Consequences
- Readers can always tell a measurement from a model or an illustration.
- A small authoring cost per dataset.
