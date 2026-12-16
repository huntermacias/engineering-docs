# ADR 0001: Next.js App Router with static export

Status: accepted · 2026-12-16

## Context
Strata must deploy to any static host, work offline after build, and validate content at build time. Authors need MDX with interactive components.

## Decision
Use Next.js 16 App Router with `output: "export"`, `trailingSlash: true`, unoptimised images and a configurable `basePath`. Pages are React Server Components that compile MDX during the build; only interactive islands ship JavaScript.

## Consequences
- Output is plain files; no server, no runtime secrets.
- No middleware, ISR or server actions. Search, simulation and filtering run in the browser.
- Next inlines bootstrap scripts, which constrains CSP (see architecture §10).
- Alternatives considered: Astro (strong static story, but React islands across MDX and a separate component model for the Studio), Vite + custom SSG (more to own).
