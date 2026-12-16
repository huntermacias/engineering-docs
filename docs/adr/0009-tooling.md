# ADR 0009: Tooling

Status: accepted · 2026-12-16

## Decision
pnpm workspaces; TypeScript strict with `noUncheckedIndexedAccess` and `verbatimModuleSyntax`; Vitest for unit tests; Playwright with axe for end-to-end, run against the static export served by a zero-dependency server, with all non-localhost requests blocked; Biome for lint and format.

## Consequences
- End-to-end tests exercise exactly what ships.
- Biome is installed but its rule set is not yet tuned (Phase 5).
