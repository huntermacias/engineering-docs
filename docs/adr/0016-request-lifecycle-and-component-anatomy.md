# ADR 0016: Request lifecycle, component anatomy and cache keys

Status: accepted · 2026-12-17

## Context
The endpoint workbench (ADR 0010) explains what a request returns. Engineers debugging or changing a read path need something else: what happens inside, step by step, in each situation (warm, cold, expired, empty, stale, cache down, database down, slow database, concurrent misses), what data passes between steps, how the cache changes, and which parts of that picture are recorded, which are designed and which are guesses. A sequence diagram drawn once in a wiki shows only the happy path and drifts from the code.

## Decision
- **Anatomy** is a facet of a service: the stack and its `parts` (controller, service, repository, client, config, …), each with file, what it does, which parts it calls and an excerpt of code. Parts are referenced as `<entity>/<part>`.
- **Cache keys** are a facet of a data store: pattern, type, encoding, TTL, who writes and reads, source of truth, endpoints it backs, invalidation, what happens with empty values, size. Keys are referenced as `<entity>/<key>`, so claims and pipeline steps can be about one key rather than the whole cluster.
- **Pipeline steps carry what the lifecycle needs**: `part` and `from` (which part acts and which part calls it), `decision` (the branch taken), `ms`, `data` (the HTTP request, query, value or code at that step), `cache: { key, before, after }`, and `observed` or `predicted` with a source. A step with neither is *designed*: someone wrote it from the design or the code.
- **Scenarios** gain `group` (normal, data, failure, load) and `experiment` (the investigation that explores them).
- **The lifecycle view** (`/catalog/<type>/<id>/lifecycle/`) is built at compile time from these facts. One lane per component, a sequence of steps for the chosen situation, an inspector with data, cache before and after, and provenance, a "where the time goes" bar, and a comparison of two situations that marks where they diverge. Keyboard: ↑ ↓ or j k to step, Home and End, Play. The situation, step and comparison are in the URL.
- Provenance is shown on every step with words and shape, not only colour: *recorded* (a run observed it), *designed* (written by a person), *predicted* (inferred, not run). Predicted steps link to the experiment that would settle them where one exists.

## Consequences
- The Halden `list-categories` endpoint shows ten situations. The cache-down path is predicted from the code (the exception reaches the controller although the design says it falls back) and links to the planned outage drill; the concurrent path links to the stampede experiment.
- The lifecycle is authored per endpoint. Strata does not derive it from traces; an OpenTelemetry importer that marks steps as observed is a natural extension and is deferred.
- Long code and data stay readable on a phone: values wrap, lanes collapse into a single track, and tests check for horizontal overflow at 390 px.
