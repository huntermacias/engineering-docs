# ADR 0007: One framework package and a thin consumer app

Status: accepted · 2026-12-16

## Decision
Ship `@strata/framework` as a single package with internal module boundaries and subpath exports (`/app`, `/config`, `/content`, `/components`, `/sim`, `/next`, `/styles.css`). A project owns only configuration, content, and five small wiring files including a catch-all route.

## Consequences
- Upgrades are a version bump; projects cannot drift on layout internals.
- Projects extend through `strata.config.tsx` (entity types, relations, theme, custom MDX components), not by forking pages.
- Currently consumed from source with `transpilePackages`; compiled publishing is Phase 6.
