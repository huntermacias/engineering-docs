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

### Facets: knowledge the framework understands

Any entity may carry these optional blocks. Each is validated, cross-referenced, and rendered as a lens on the entity's page. See [ADR 0010](adr/0010-facets-and-knowledge-graph.md) and the Halden files under `apps/handbook/content/catalog/` for complete examples.

```yaml
purpose: Why this exists, in one sentence.
responsibilities: [What it owns]
nonGoals: [What people assume it does but it does not]
lastVerified: 2026-12-02          # checked against verifyAfterDays in strata.config.tsx

relations:
  - type: calls
    target: pricing-service
    failure:                       # what this caller does when the target fails
      onFailure: fallback          # fail | fallback | degrade | isolate | queue | ignore
      timeoutMs: 80
      retries: 0
      behaviour: "Returns the product with price null."
      error: catalog-unavailable   # an error entity callers then see (optional)

interface:                         # endpoints
  method: GET
  path: /v1/products/{productId}
  params:   [{ name: productId, in: path, type: string, required: true, pattern: "^p-\\d{5}$", example: p-48213 }]
  rules:    [{ id: R1, at: catalog-service, text: "Only active products are visible." }]
  pipeline: # every step a request takes; {param} placeholders are filled in the workbench
    - { at: catalog-cache, kind: cache, title: "Read product document", scenarios: [hit], rules: [R1], template: "GET product:{productId}" }
  response:
    fields:
      - name: price
        type: object
        nullable: true
        nullWhen: Pricing did not answer in time.
        fields:
          - name: amountMinor
            type: integer
            lineage:               # from the response back to where the value is born
              - { at: catalog-service, field: PriceQuote.amount_minor, op: copy }
              - { at: pricing-service, op: compute, code: "base × (1 − percent_off / 100)" }
              - { at: price-rules, field: base_amount_minor, op: source }
  scenarios: [{ id: hit, label: Cache hit, when: "Fresh entry in the cache.", status: 200, response: { … } }]
  errors: [product-not-found]

columns: [{ name: base_amount_minor, type: bigint, description: "…" }]     # tables

signals:                           # where to look, and what pages people
  - { id: catalog-hit-ratio, kind: metric, title: "Cache hit ratio", where: "Dashboards › Catalog", query: "…" }
  - { id: catalog-hit-ratio-low, kind: alert, title: "Hit ratio below 80%", severity: page, runbook: doc:operations/runbooks/catalog-cache-stampede }

error: { code: PRODUCT_NOT_FOUND, status: 404, retryable: false, meaning: "…", clientAction: "…" }   # error entities

develop:   { run: [...], test: [...], debug: [...], config: [{ key: CATALOG_CACHE_TTL, description: "…", env: { local: 30s, production: 300s } }] }
verification:
  tests: [{ id: get-product-contract, name: "GetProduct contract", kind: contract, covers: [get-product#hit], status: passing }]
  gaps:  [{ text: "No test covers …", severity: high }]
assessment:                        # criteria and their level texts are defined in strata.config.tsx
  date: 2026-11-28
  by: Quarterly architecture review
  scores:
    resilience: { level: 2, note: "Failover never drilled.", evidence: [test:catalog-db-failover-chaos, doc:decisions/adr-0007-jittered-ttl-and-coalescing] }
```

References use one syntax everywhere: `entity-id`, `entity-id#scenario`, `doc:path/to/doc`, `test:id`, `signal:id`. The build fails, naming the file, if any reference does not resolve, if a template uses an undeclared parameter, or if a test covers a scenario that does not exist.

The **Knowledge health** page lists what the build can tell is missing or stale (unverified entities, fields without lineage, untested scenarios, alerts without runbooks, relations without failure behaviour), each with the file and line to edit and, where possible, a snippet to paste.

## Importing from engineering artifacts

Most structure should be imported, not typed. List sources in `strata.config.tsx`:

```ts
imports: [
  { id: "storefront-api", importer: "openapi", path: "sources/openapi/storefront-api.yaml", options: { servedByTag: { catalog: "catalog-service" } } },
  { id: "catalog-db-schema", importer: "postgres", path: "sources/migrations/catalog-db", options: { database: "catalog-db" } },
  { id: "alert-rules", importer: "prometheus", path: "sources/alerts", options: { entityLabel: "component" } },
  { id: "ci-tests", importer: "junit", path: "sources/tests/ci/latest.xml" },
  { id: "owners", importer: "codeowners", path: "CODEOWNERS" },
],
```

Run `pnpm strata import` and commit what it writes under `content/catalog/.imported/` and `strata.lock`. Then write only what the artifacts cannot know in the entity's own file, using the same id and names:

```yaml
id: get-product            # matches the operationId the OpenAPI importer used
purpose: Why this endpoint exists.
interface:
  response:
    fields:
      - name: title         # matched by name; type and nullability come from the spec
        lineage: [...]
```

- Your values win. If you state a fact that disagrees with an import (say `nullable: true` where the migration made the column `NOT NULL`), it is shown as drift until one of the two changes.
- An annotation for a field, column or scenario the import no longer has is reported as an orphan, with file and line.
- `strata explain <id> [path]` shows where every fact of an entity comes from.
- In CI, `strata import --check` fails when generated files are out of date.

## Evidence

Strata separates what is written from what is confirmed ([ADR 0013](adr/0013-provenance-and-evidence.md)).

```yaml
interface:
  scenarios:
    - { id: duplicate, label: Duplicate submission, status: 200, expects: [orderId, K1] }      # what a test must check to count as asserting it
    - { id: pricing-degraded, label: Pricing unavailable, status: 200, failureOf: pricing-service }

verification:
  tests:
    - { id: pricing-timeout, name: "Pricing timeout degrades", covers: [get-product#pricing-degraded], asserts: [price, purchasable, R3], injects: [pricing-service] }

attestations:          # after a drill, game day, incident or review
  - { claim: "failure:brightvane", method: drill, by: Payments, on: 2026-12-03, record: "doc:operations/runbooks/payment-provider-outage", caveat: "breaker timing not checked" }
  - { claim: "failure:inventory-service", method: drill, by: Cart, on: 2026-11-19, contradicts: { onFailure: fail, observed: "Returned 503 instead of degrading." } }

unknowns:
  - { about: "whether a failed status update after label purchase is retried" }
```

Test runs come from imported JUnit reports; runs older than `evidenceMaxAgeDays` stop counting. A `contradicts` attestation makes the behaviour disputed: impact analysis then predicts what was seen, not what was designed.

## Change impact

`pnpm strata impact --base origin/main` compares the model at that ref with your working tree and prints what the change reaches: response fields (through lineage), endpoints, capabilities, tests that assert or only exercise it, documents and owners. Formatting and prose changes report nothing. See [ADR 0014](adr/0014-change-impact.md) and the example workflow in [`ci/strata-impact.yml`](ci/strata-impact.yml), which posts the report as a pull request comment.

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
