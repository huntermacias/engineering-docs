# ADR 0017: A simulation illustrates; it is never evidence

Status: accepted · 2026-12-17

## Context
Interactive models are the fastest way to build intuition about concurrency: drag the load duration and watch the queries multiply. They are also the easiest way to mislead. A model's output looks like a measurement, a screenshot of it travels without its caveats, and a team can come to "know" something nobody has run. The cache stampede case shows the risk well: an artificial delay is not pool contention, H2 on a laptop is not a production database, and one instance is not a distributed system.

## Decision
- Models live in the framework (`sim/models/`), are deterministic and are pure functions of their parameters. The first is `stampede`: a discrete-event model of concurrent misses on one key with strategies none, ttl-jitter, local-lock, double-checked, single-flight, distributed-lock, stale-while-revalidate and refresh-ahead, replicas, arrival spread, load duration, connection pool and whether the delay holds a connection.
- An experiment may declare `simulation: { model, defaults }`. Its page shows the model under a permanent "Illustrative, not evidence" label, with each strategy's assumptions and what it does not protect against.
- **Simulation output never enters `catalog.evidence`.** There is no code path from a model to a verdict. Claim status, health questions and change impact read only runs, attestations and test runs.
- Where runs exist, the page puts **recorded runs next to the model** for the same conditions (mapped from run conditions to model parameters) and shows the difference. A model that disagrees with a run is a finding about the model.
- Each run states its environment, and the experiment states what it does not establish. For the stampede: a sleep outside the JDBC call holds no connection; local results say nothing about production database capacity; single flight is per instance.

## Consequences
- The stampede model reproduces the Halden runs (1 query sequentially, about 100 in a burst with a 500 ms load, 1 with single flight, 3 with single flight on three replicas, 1 with a distributed lock) and shows the pool exhaustion case only when the delay holds a connection, which no run has measured. Tests pin these results.
- Run conditions are mapped to model parameters per model; today only `stampede` has a mapping. Adding a model means adding the mapping and its notes.
- Predictions in the lifecycle view (ADR 0016) follow the same rule: labelled predicted, linked to the experiment that would settle them, and never counted as evidence.
