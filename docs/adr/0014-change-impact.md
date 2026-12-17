# ADR 0014: Change impact from a semantic diff of the compiled model

Status: accepted · 2026-12-17

## Context
The most valuable moment to consult a system model is before a change merges. Reviewers see a migration or a spec edit; they do not see the response field, capability, test and runbook that depend on it. A text diff of YAML cannot answer that, and a hosted service would break the principle that Strata runs from a repository with no backend.

## Decision
- The compiled model has a stable JSON form (`exportModel`, format `strata-model` v1): entities with relations and failure behaviour, interface (params, fields with lineage, scenarios, errors, rules), columns, signals, tests and predicted failure impact, plus docs. Everything is keyed or sorted, so formatting, prose and file moves produce identical output. The site publishes it as `/graph.json`; `strata model` prints it.
- `diffModels(base, head)` produces semantic changes with a subject (column, field, param, scenario, error, rule, relation, failure, signal, test, owner, entity), a kind (added, removed, changed, renamed) and a severity (breaking, behaviour, info). A column removed and one of the same type added in the same table is a rename.
- `analyseImpact` traces each change: through field lineage to response fields and endpoints, from endpoints to the capabilities they support, to the tests that assert or only exercise them, to the documents about them, to their owners, and, for failure-behaviour changes, to the entities whose predicted state changes. Removals are traced in the base model, additions in the head.
- `strata impact --base <git-ref>` compiles both sides from copies (re-running importers, so uncommitted generated files do not hide a change) and prints a Markdown pull request comment or JSON. `--base-model graph.json` compares against a published model instead of git history. `--fail-on breaking|behaviour` turns it into a gate.
- CI integration is a documented workflow (`docs/ci/strata-impact.yml`) that runs `strata import --check` and posts or updates one comment with `gh api`. No Strata service is involved.

## Consequences
- The fixture in `apps/handbook/fixtures/rename-default-title` (renaming `products.default_title`) produces a comment naming the `title` field of Get a product, the Product discovery capability, three asserting tests, the annotation file to update and three documents. Reformatting YAML produces "No change to the system model". Both are tested.
- The base is compiled by the head's framework code; a framework change in the same pull request is not itself reported.
- Impact is only as good as lineage and relations. Where they are missing, the report is silent, and Knowledge health is where that gap is visible.
