# ADR 0012: Imports as a generated layer with field-level merge

Status: accepted · 2026-12-17

## Context
A useful model of hundreds of services cannot be typed by hand, and a model that is typed by hand drifts from the code. Most of the structure already exists in engineering artifacts: OpenAPI specs, schema migrations, alert rules, test reports, CODEOWNERS. Importing them is easy. Importing them *again* without destroying what people wrote is the hard part, and it decides whether anyone trusts the result.

## Decision
- `strata import` runs the importers listed under `imports` in `strata.config.tsx` and writes one generated file per source to `content/catalog/.imported/<source>.yaml`, plus `strata.lock` with a digest of every input and output. Importers are pure functions from files to entity fragments; they never read or write authored files.
- At build time each entity is merged from its imported fragments and, if present, its authored file:
  - **People win.** An authored value replaces an imported one at the same path.
  - **Facts versus prose.** For fact keys (type, status, nullability, owner, method, path and similar), an authored value that disagrees with the import is reported as **drift**, shown on the page and in Knowledge health, and never resolved silently. Prose (summaries, descriptions, behaviour) written by a person is an override, not drift.
  - **Named lists** (params, fields, columns, scenarios, tests, signals) are matched by name. Imported order comes first, authored-only items follow.
  - An authored annotation that matches nothing imported is an **orphan**, reported with its file and line. This is how a renamed column or a removed endpoint surfaces in the annotations that still describe it.
- Every leaf records where it came from (`declared` or `derived` from a named source), which drives the source line on every section and `strata explain <id>`.
- `strata import --check` writes nothing and exits 1 when a generated file is out of date, for CI. A source whose inputs changed since its last import is flagged stale in the UI.

## Consequences
- Re-importing unchanged sources is byte-identical (tested). Re-importing changed sources produces a reviewable diff of generated files only.
- Authored files shrink to what only people know: purpose, lineage, failure behaviour, rules, the meaning of a scenario. In Halden the authored catalog went from 1,193 to 803 lines.
- Generated files are committed, so the site builds without running importers and the repository remains the whole truth.
- Importers stay small and replaceable: OpenAPI 3, PostgreSQL migrations, Prometheus rules, JUnit XML and CODEOWNERS today, each under 300 lines with no new dependencies.
