# ADR 0011: Failure behaviour on relations, and how impact propagates

Status: accepted · 2026-12-16

## Context
Dependency maps show *that* A calls B, not what A does when B fails. Real systems are designed around that answer: fall back to a cache, degrade a field, queue work, or fail. Without it, an “impact” view either shows everything downstream as broken (useless) or nothing (dangerous).

## Decision
A relation may carry `failure: { onFailure, timeoutMs, retries, behaviour, sideEffect, error, circuitBreaker }` where `onFailure` is one of:

| Mode | Dependent becomes | Propagates further |
| --- | --- | --- |
| `fail` | down (or degraded if the failed node was only degraded) | yes |
| `fallback` | degraded | yes |
| `degrade` | degraded | yes |
| `isolate` | contained (only routes to the failed component fail) | no |
| `queue` | delayed | no |
| `ignore` | unaffected | no |

When a relation has no recorded behaviour, Strata **assumes** `fail` for synchronous and data edges and `queue` for asynchronous edges, marks the result as assumed, and lists the missing behaviour as a knowledge gap. Capabilities inherit the worst state of the endpoints that `support` them.

## Consequences
- The impact explorer and the dossier “If it fails” lens are honest about what is designed and what is guessed.
- `isolate` exists because gateways and routers would otherwise spread a single route's failure to every endpoint.
- The model is per relation, not per request type; behaviour that differs by request is described in the endpoint's scenarios.
