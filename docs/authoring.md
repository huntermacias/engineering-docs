# Authoring guide

Everything in `content/` is validated when the site builds. If something is wrong, the build stops with the file, the line when known, and a hint. Executable MDX is code: review it like code.

```
content/
  index.mdx              home page
  docs/                  documents (folders become sections)
    _meta.yaml           order and titles for a folder
  catalog/**/*.yaml      entities, one per file
  glossary.yaml          terms
  data/                  datasets, scenarios, journeys, topologies
```

## Frontmatter

```yaml
---
title: Catalog cache expiration        # required
description: One sentence, shown in search and link previews.
navTitle: Cache expiration             # optional shorter sidebar label
kind: concept                          # guide | concept | reference | runbook | decision | changelog | overview
owner: Catalog Platform
lastVerified: 2026-12-02               # YYYY-MM-DD; shown, and flagged once older than verifyEvery
verifyEvery: 90                        # days, default 180
status: stable                         # draft | stable | deprecated
tags: [caching]
entities: [catalog-cache]              # must exist in the catalog
related: [decisions/adr-0007-...]      # doc slugs, must exist
layout: wide                           # default | wide (figures use the full width)
decision: { status: accepted, date: 2026-09-14, deciders: [...] }   # for kind: decision
hidden: false
---
```

Unknown keys are errors, so typos do not pass silently.

## Navigation

`_meta.yaml` in a folder:

```yaml
title: Operations
icon: activity            # from the allowed icon set
root: true                # top-level section in the sidebar
defaultOpen: true
pages: [observability, "---Runbooks---", runbooks, "...", "[Status](https://status.example)"]
```

`"..."` inserts the remaining pages alphabetically. Listing a page that does not exist is an error; a page left out of `pages` (with no `"..."`) is still built but does not appear in the sidebar.

## Links

- Relative: `[Benchmarking](../performance/benchmarking.mdx#method)`. File and anchor are checked.
- Absolute: `/docs/operations/observability/`.
- Entities: `[Catalog Cache](entity:catalog-cache)`.
- Headings get ids from their text; set one with `## Expiry [#expiry]`.

## Catalog entities

```yaml
id: catalog-cache
type: cache                       # an entity type from strata.config.tsx
name: Catalog Cache
summary: One or two sentences.
owner: Catalog Platform
lifecycle: production             # experimental | beta | production | deprecated | retired
tags: [read-through]
fields: { engine: "...", ttl: "..." }     # validated against the type's field list
links: [{ label: Dashboard, href: "/docs/operations/observability/" }]
relations:
  - { type: caches, target: catalog-db, note: "Optional sentence." , label: "SQL" }
```

Relation types, their inverse labels and how they draw (`sync`, `async`, `data`, `none`) are configured per project.

## Components

### Content

| Component | Props |
|---|---|
| `<Callout type title>` | `type`: note, tip, warning, danger |
| `<Tabs group>` / `<Tab label>` | tabs with the same `group` stay in sync |
| `<Steps>` / `<Step title>` | numbered procedure |
| `<FileTree>` | nested list rendered as a tree |
| `<Term id?>` | glossary term with definition on hover; must exist in `glossary.yaml` |
| `<LinkGrid>` / `<LinkItem href title>` | link lists; `href` resolved like Markdown links |

Code fences support titles, line highlights, diffs and focus:

````md
```ts title="refill.ts" {3-4}
```
````

### Architecture

```mdx
<ServiceTopology from="catalog" include={["catalog-service", "catalog-cache"]} id="read-path" />
<ServiceTopology from="catalog" system="halden-commerce" groupByType />
<ServiceTopology from="catalog" focus="catalog-cache" depth={1} />
<ServiceTopology source="topologies/custom.json" />
```

Exactly one of `source` or `from="catalog"`. Other props: `title`, `caption`, `direction` (LR, TB), `height`, `id`.

```mdx
<RequestJourney source="journeys/product-read.yaml" linkTo="read-path" />
```

A journey file declares `participants` (each may reference an entity id) and one or more `scenarios` of `steps` (`from`, `to`, `label`, `kind: request|response|async`, `code`, `durationMs`, `detail`). `timings` is `observed`, `modeled` or `illustrative`. `linkTo` highlights the active step in the topology with that `id`.

### Charts

```mdx
<BenchmarkChart data="benchmarks/catalog-read-latency.csv" x="percentile" y="latency_ms"
  series="configuration" logScale title="..." caption="..." />
<Chart source="charts/latency.yaml" />
```

Props: `type` (bar, line, area), `data`, `x`, `y` (field or list), `series`, `unit`, `xLabel`, `yLabel`, `logScale`, `horizontal`, `thresholds`, `height`. Every dataset needs `<file>.meta.yaml`:

```yaml
title: Product read latency by cache configuration
provenance: observed          # observed | modeled | illustrative
synthetic: true
method: "..."
collected: 2026-11-18
units: { latency_ms: ms }
```

Empty, `NA` and `null` cells are missing values and are never interpolated.

### Simulations

```mdx
<CacheSimulator scenario="scenarios/catalog-cache-unprotected.json"
  presets={["scenarios/catalog-cache-unprotected.json", "scenarios/catalog-cache-production.json"]}
  compareWith="scenarios/catalog-cache-production.json" />
```

A scenario is JSON validated against the model's schema. The simulator's "Scenario" button downloads exactly this format, so readers can propose a configuration by pull request.

## Project components

Register them in `strata.config.tsx`:

```tsx
export default defineProject({ name: "...", components: { Pill } });
```

Names must not collide with built-ins.
