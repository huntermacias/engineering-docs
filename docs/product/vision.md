# Strata product direction

Status: working draft · 2026-12-16

## The problem

An engineer joining an organisation spends days assembling a model of the system from repositories, wiki pages, chat threads, dashboards and people. Documentation sites make this slightly easier to read, but they do not change its shape: knowledge is still prose, written once, linked by hand, and wrong by the time anyone needs it.

The questions people actually arrive with are specific and connected:

- *Where does this field in the response come from?* A trace through services, caches and tables.
- *What breaks if this dependency fails?* A walk over the dependency graph that respects how each call was designed to fail.
- *Why is checkout returning this error?* The error's meaning, where it is raised, the alert that fires, the runbook, the tests that cover it.
- *How mature is this service, and why do we think so?* Scores with evidence, and how they moved.
- *What here is out of date?* Something the system can compute, not something a person must remember to check.

A page cannot answer these. A model can.

## The idea

Strata keeps engineering knowledge as a **typed, connected model** and renders **views over it**. Prose stays where prose is best (decisions, explanations, runbooks), and is attached to the model, not separate from it.

Three layers:

1. **Entities and relations** (the catalog). Services, endpoints, tables, errors, capabilities, caches, topics, third parties. Relations are typed and carry *failure behaviour*: timeouts, retries, and what the caller does when the callee fails (`fail`, `fallback`, `degrade`, `isolate`, `queue`, `ignore`).
2. **Facets.** Structured knowledge the framework understands, attachable to any entity: an *interface* (parameters, business rules, the request pipeline, the response field tree with lineage, scenarios, errors), *columns*, *signals* (dashboards, logs, traces, alerts with runbooks), an *error* definition, *develop* (run/test/debug/config per environment), *verification* (tests with what they cover, test data, known gaps, release checks) and an *assessment* (criteria scores with evidence and history).
3. **The knowledge graph.** Built at compile time from the above. It resolves every reference, propagates failure impact, indexes lineage in reverse (which responses does this column feed?), joins tests to the scenarios they cover, and computes knowledge gaps with the exact file and line to fix.

Everything renders statically. There is no server to run and nothing to keep in sync: the build fails if a reference is wrong.

## Views, not pages

| Question | View | Built from |
| --- | --- | --- |
| What is this thing? | **Dossier**: one page per entity, organised as lenses (Overview, Interface, Data, Dependencies, If it fails, Operate, Develop, Verify, Maturity) that appear only when there is something to say | All facets plus graph |
| How does this request work? | **Workbench**: compose a request, choose a situation, follow it through the pipeline with your values filled in, click any response field to trace it to its source | Interface facet, lineage, scenarios, tests |
| What breaks if X fails? | **Impact explorer**: fail any component and see endpoints and capabilities go down, degrade, delay or stay contained, each with its reason, path, errors, alerts and runbooks | Relations with failure behaviour |
| How is the system layered? | **Atlas**: capabilities down to tables; hovering any component lights the column of the system it connects to | Relations and lineage |
| What happens inside a request? | **Lifecycle**: one lane per component, step through warm, cold, expired, empty, stale, cache down, database down, slow database and concurrent misses, with the data at each step, the cache before and after, and whether each step was recorded, designed or predicted; compare two situations | Pipeline steps, anatomy, cache keys, runs |
| How do we know? | **Experiments**: the question, hypothesis, how to reproduce it, every recorded run, what it established and what it did not, and an illustrative model beside the runs | Experiments, runs, claims, simulation models |
| What needs attention? | **Knowledge health**: four questions first (what we know is wrong, what a change made uncertain, what we assume, what is being investigated), each ranked by what it reaches and with a next step; then computed gaps with the file, line and fix snippet | Claims, evidence, graph rules |
| Where is the thing I half-remember? | **Search** over documents, entities, response fields, columns, error codes, alerts, config keys, scenarios and tests | Everything |

The home page starts from questions rather than a table of contents, because that is how people arrive.

## Design principles

- **Connections are the product.** A chip for any entity previews it on hover and goes to its dossier. A field goes to its trace. An error goes to where it surfaces. Nothing is a dead end.
- **Computed, not asserted.** Figures on the page (coverage, verification age, impact) are derived from the model on every build. Nothing is typed in by hand to look good.
- **Show what is unknown.** Where behaviour was never recorded, impact assumes the worst and says so. Where a field has no lineage, the dossier says so and the health view lists it.
- **Density without clutter.** Ledger rows, hairline rules, monospace for identifiers, numbered lenses. No dashboards of cards, no decorative charts, no badges for their own sake.
- **Every fact has an edit link.** Each entity records the line of each key, so “Edit” opens the exact line in the repository.
- **Portable and verifiable.** YAML and MDX in git, validated by schemas, readable without Strata.

## Authoring

Knowledge is maintained where engineers already work: in the repository, reviewed in pull requests. The build tells you what is wrong and where. The health view turns gaps into small, specific tasks (“add a runbook to this alert”, “trace this field”), each with a snippet to paste. Verification is a field (`lastVerified`) with a policy, not a ritual.

## How Strata knows

A model is only useful if people can tell how much to trust it. Strata acquires structure from the artifacts engineering already maintains (API specs, migrations, alert rules, test reports, ownership files) into a generated layer that people annotate but never overwrite, and it labels every fact with where it came from: written by a person, derived from an artifact, observed in production, verified on purpose, or unknown. Coverage is measured by evidence (a current run that asserts what makes a situation distinct), not by the existence of a link. Designed failure behaviour, observed behaviour and predicted impact are kept apart, and when a drill contradicts a design the prediction follows what was seen.

Claims make the statements engineers rely on addressable. An experiment says how to test one, each run is an append-only file with its environment and version, and the claim's status, wording history and warnings (evidence from an older version, only local, too old) are computed from those files. A simulation can sit next to the runs to build intuition, but it is labelled as illustrative and never becomes evidence.

The same compiled model answers "what does this change reach?" before a pull request merges: `strata impact` traces a renamed column to the response field, capability, tests and runbooks that depend on it, with no service beyond the repository and CI.

## What comes next

- **Impact depth**: timeout budgets along a path (a retry policy that overruns the caller's deadline is exactly the disputed Halden case), partial outages by region or shard, recovery and backlog drain for queued work, conditional dependencies, and impact of changes to business rules and contracts across services.
- **Experiments at scale**: more simulation models (retry storms, queue backlog, timeout budgets), importers for other load and chaos tools' outputs, run records from CI, and lifecycle steps marked observed from OpenTelemetry traces.
- **Studio** as a local review workbench rather than a YAML editor: review an import's changes and drift, annotate a newly imported endpoint, record a drill or an experiment run, resolve an orphan, all writing the same files and showing the graph checks live.
- **Scale**: more importers (GraphQL, protobuf, Terraform, Kubernetes manifests, OpenTelemetry service graphs as observed relations), and federation of several repositories' `graph.json` into one model.
- **Cross-entity comparison** and **executable explanations**, as before.
