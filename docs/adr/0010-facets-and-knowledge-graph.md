# ADR 0010: Facets and a compile-time knowledge graph

Status: accepted · 2026-12-16

## Context
The catalog held entities with free-form `fields` and typed relations. That was enough to draw a topology, but not to answer the questions engineers bring: where a response field comes from, what a scenario returns, which tests cover it, which alert fires, what happens when a dependency fails. Free-form fields cannot be validated, cross-referenced or rendered as anything richer than a table row.

## Decision
Add **facets**: framework-defined, Zod-validated blocks any entity may carry (`interface`, `columns`, `signals`, `error`, `develop`, `verification`, `assessment`, plus `purpose`, `responsibilities`, `nonGoals`, `lastVerified`). Facets are not tied to entity types; a project decides which types use which facets by writing them.

Build a **knowledge graph** at compile time from catalog and documents. It resolves references of the forms `entity`, `entity#scenario`, `doc:path`, `test:id` and `signal:id`; fails the build with file and message when one is unknown; indexes lineage in reverse; joins tests to scenarios; computes failure impact; and derives knowledge gaps. Record the source line of every top-level key so views can link “Edit” to the exact line.

## Consequences
- Views (dossier, workbench, impact, health, atlas, search) are pure functions of the graph and stay consistent with each other.
- Content errors surface at build time, not as broken pages.
- The schema is larger; the authoring guide documents each facet with an example, and every facet is optional.
- Facet shapes are now a public contract of the framework and need versioning before 1.0.
