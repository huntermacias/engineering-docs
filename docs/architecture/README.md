# Strata: architecture and product foundation

Status: accepted for Phases 0–2 · Last reviewed 2026-12-16

Strata is a self-hostable framework for interactive engineering knowledge. A team writes MDX, YAML and data files in a repository; Strata validates them at build time and produces a static site that explains how a system works through documentation, a system catalog, generated architecture views, data-backed charts and deterministic simulations.

This document is the Phase 0 proposal. Decisions with lasting consequences are recorded as ADRs in [`../adr`](../adr). The authoring contract is in [`../authoring.md`](../authoring.md).

## 1. Product architecture

Five experiences share one content graph:

| Experience | Status | What it is |
|---|---|---|
| Documentation | Built | File-based MDX with validated frontmatter, nav from the file tree plus `_meta.yaml`, TOC, breadcrumbs, pager, related docs, backlinks, verification metadata. |
| System Explorer | Built (catalog, entity pages, neighbourhood topology) | Entities and typed relationships in YAML; pages and diagrams are generated from them. |
| Simulations | Built (cache refill model) | Deterministic discrete-event models running in a Web Worker, embedded in documents with presets and comparison. |
| Search | Built | Static index, MiniSearch in the browser, identifier-aware tokenizer, docs/sections/entities/glossary. |
| Studio | Not started (Phase 4) | Local-only authoring surface for charts, topologies and scenarios that emits the same portable specs the docs use. |

Everything compiles to one `Source` object at build time: docs, nav, catalog (entities, inverse relations), glossary and the search records. Pages, search and generated diagrams read from it; nothing reads the file system at request time because there is no request time.

```
content/ ──► content layer (walk, parse, Zod) ──► Source ──► RSC pages ──► static HTML/JS
              │                                    │
              └─ ContentError(file, line, hint)     └─► search-index.json
```

## 2. Information architecture

- `/` home page (authored MDX using home components).
- `/docs/...` documentation. Top-level folders with `root: true` act as sections in the sidebar.
- `/catalog/`, `/catalog/{type}/`, `/catalog/{type}/{id}/` system explorer.
- `/glossary/` terms; `<Term>` links into it.
- `/search-index.json` static index.
- Planned: `/simulations/` index, `/studio/` (dev-only by default).

Document kinds (`guide`, `concept`, `reference`, `runbook`, `decision`, `changelog`, `overview`) are frontmatter, not folders, so a team can arrange the tree as it likes while the UI still distinguishes a runbook from a concept.

## 3. Visual direction

Restrained and editorial. Near-black dark mode and a warm-neutral light mode defined in OKLCH tokens; one accent colour, configurable. Inter for text, JetBrains Mono for code and identifiers, both self-hosted through Fontsource. Hairline borders, 4/6/8 px radii, no gradients, glow or decorative cards. Interactive figures share one frame (title bar, provenance, controls, caption) so a chart, topology and simulator read as one system. Data colour follows a validated categorical palette with separate light and dark steps.

What we took from the references:

- Fumadocs: content conventions (`meta` files, separators, `...` rest, root folders), sidebar behaviour, the idea of a headless core. We did not take its UI or layout.
- The JSLy reference site: a calm docs shell with clear sectioning, a numbered "start here" path, and generous reading width. It appears to be built from a standard Next/Tailwind template; we used it for tone, not structure.

## 4. Technology selection

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js 16 App Router, `output: "export"` | RSC lets MDX compile and validate at build time with zero client cost for static prose; export gives plain files. ADR 0001. |
| Content | Custom layer on `@mdx-js/mdx` + Zod | Full control over validation and error messages, entity and data resolution, no runtime coupling to a docs UI kit. ADR 0002. |
| Search | MiniSearch, client-side index from static JSON | Offline, no service, good enough to ~10k records; custom tokenizer for identifiers. ADR 0003. |
| Charts | ECharts 6, tree-shaken, SVG renderer | Mature, accessible-enough output, log axes, connect groups; theme read from CSS variables. ADR 0004. |
| Diagrams | React Flow + dagre | Interactive, keyboard reachable, deterministic layered layout; ELK is the upgrade path. ADR 0005. |
| Simulation | Own DES kernel in pure TS, Web Worker | Deterministic, testable against queueing theory, no dependency. ADR 0006. |
| Code | Shiki at build time, dual theme | No client highlighter; line highlight/diff/focus via transformers. |
| Styling | Tailwind 4 + CSS tokens, Radix primitives | Tokens are the design system; Radix handles focus and ARIA for dialogs, tabs, tooltips. |
| Quality | TypeScript (strict, `noUncheckedIndexedAccess`), Vitest, Playwright + axe | ADR 0008. |

## 5. Authoring contract

See [`../authoring.md`](../authoring.md). In short: every document has strict frontmatter; every reference (entity, related doc, relative link, anchor, data file, scenario, glossary term) is resolved at build time; every dataset declares provenance; every failure names the file, the line when known, and how to fix it.

## 6. Entity and relationship model

- An entity has `id`, `type`, `name`, `summary`, `owner`, `lifecycle`, `tags`, typed `fields` (declared per type in config), `resources`, and `relations`.
- Entity types and relation types are project configuration, not framework code. Each relation type declares a label, an inverse label and an edge kind (`sync`, `async`, `data`, `none`) that controls how it draws.
- Inverse relations are derived, so `catalog-service calls pricing-service` also shows "Called by" on the pricing page.
- One relation (`partOf` by default) defines membership, which drives system-level topologies.
- Documents link to entities through frontmatter `entities` and `entity:` links; entity pages show those backlinks.

## 7. Component architecture

- Server-side MDX components validate props with Zod and load data at build time, then pass plain serialisable props to client islands. Authors get build errors, not blank figures.
- Client islands: topology (React Flow), journey (SVG sequence), chart (ECharts), simulator, search dialog, theme switch, tabs, copy button. Heavy libraries are lazy-loaded.
- Components exchange state through small DOM events (`strata:topology-highlight`) keyed by an author-chosen `id`, so a request journey can highlight edges in a topology on the same page without shared React context.
- Project components are registered in `strata.config.tsx`; collisions with built-ins fail the build.

## 8. Simulation architecture

- Kernel: binary-heap event queue ordered by (time, sequence), budgets on events and simulated time, seeded xoshiro128** with independent forked streams per concern.
- Models are pure functions `(scenario) → result` with a Zod scenario schema, documented assumptions, limitations, and runtime invariant checks shown to the reader.
- The cache model generates the full arrival trace first, so two configurations are compared on identical traffic.
- Output carries time series, histograms, per-key timelines and an event log, so the UI can explain why something happened, not only what.
- Verification: M/D/1 queueing results within 5 % of theory, Little's Law within 3 %, bit-for-bit determinism, budget enforcement. See `packages/strata/test/sim.test.ts`.

## 9. Distribution strategy

`@strata/framework` is one package with internal boundaries (`content`, `components`, `viz`, `sim`, `search`, `app`). A project is a thin Next app:

```
strata.config.tsx         defineProject({...})
next.config.ts            withStrata()
app/layout.tsx            export default site.RootLayout
app/[[...path]]/page.tsx  site.Page + generateStaticParams
app/search-index.json/route.ts
content/
```

Today the package is consumed from source inside the monorepo (`transpilePackages`). Publishing a compiled package and a `create-strata` starter is Phase 6. ADR 0007.

## 10. Deployment, privacy and security

- `next build` emits `out/`; any static host works. Base path via `STRATA_BASE_PATH`.
- No external requests at runtime: fonts are bundled, no CDN, no analytics, Next telemetry disabled in scripts. The e2e suite fails on any non-localhost request.
- Executable MDX is trusted, reviewed source code, like the app itself. Untrusted content must not be merged into `content/`.
- Data files are size-limited (8 MB per file, 200k CSV rows) and paths cannot escape the content directory.
- CSP: the Next static export uses inline bootstrap scripts, so a strict CSP currently needs `script-src 'self' 'unsafe-inline'`; `connect-src 'self'`, `img-src 'self' data:`, `worker-src 'self' blob:`. A hash-based policy is a Phase 5 item.
- The host is responsible for TLS, authentication, caching headers and the CSP header itself.

## 11. Risks and trade-offs

| Risk | Mitigation |
|---|---|
| Custom content layer is more code to own than fumadocs-mdx. | Narrow scope, high test coverage, errors are a feature we wanted anyway. |
| Simulations look authoritative. | Every simulator shows "modeled", assumptions, limitations and invariant status; datasets carry provenance. |
| Client search index grows with content. | Records capped in size; split per section or move to a worker past ~10k records. |
| React Flow layout quality on large graphs. | Group collapse, focus/depth views from catalog; ELK upgrade path. |
| Next.js major upgrades. | Thin consumer wiring; framework touches few Next APIs. |
| Executable MDX. | Documented trust model; recommend CODEOWNERS on `content/`. |

## 12. Plan

1. Phase 0 — references, proposal, ADRs. Done.
2. Phase 1 — shell, typography, theme, docs layout, nav, MDX, search, config, export, home. Done.
3. Phase 2 — vertical slice: catalog cache expiration. Done.
4. Phase 3 — reference components (HTTP exchange, schema, config table), simulations index, more models (retry storms, queue backpressure).
5. Phase 4 — Studio.
6. Phase 5 — hardening: hash CSP, base-path e2e, performance budgets, large-content stress tests.
7. Phase 6 — compiled package, starter, `create-strata`.

## 13. Acceptance criteria (Phases 0–2)

- Static export builds with zero network access at runtime. Verified by e2e request blocking.
- A broken reference in content fails the build with the file and a hint. Verified by unit tests.
- The vertical slice combines explanation, topology, request journey, code, chart with provenance, simulator, related entities and cross-references using only the public content API. Verified in the handbook.
- Simulator results are reproducible for a seed and pass invariant checks. Verified by unit and e2e tests.
- No serious axe violations on home, docs index, catalog, glossary and the slice page. Verified by e2e.
- All example content is fictional and marked synthetic.
