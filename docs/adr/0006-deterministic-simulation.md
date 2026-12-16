# ADR 0006: Deterministic discrete-event simulation in a worker

Status: accepted · 2026-12-16

## Decision
A dependency-free DES kernel in TypeScript: seeded xoshiro128** with forked streams, binary-heap event queue ordered by time then sequence, event and time budgets. Models are pure functions with Zod scenario schemas, documented assumptions and limitations, and invariant checks. Runs happen in a Web Worker with a timeout and a synchronous fallback. Traffic is generated before the run so compared configurations see identical arrivals.

## Consequences
- Same scenario and seed give identical results on every machine; scenarios can be shared as JSON.
- Engine correctness is tested against queueing theory (M/D/1, Little's Law).
- Models are simplified on purpose; the UI labels them "modeled" and shows their limits.
