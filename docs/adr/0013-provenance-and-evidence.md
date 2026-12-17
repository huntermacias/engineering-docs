# ADR 0013: Provenance states, evidence levels and disputed behaviour

Status: accepted · 2026-12-17

## Context
A valid reference proves that two things are connected in the model, not that the model matches the system. A scenario with a linked test is not necessarily tested; a documented fallback is not necessarily what runs. A knowledge base that cannot say how it knows something invites exactly the false confidence it was meant to remove.

## Decision
- **Fact states.** Every fact is one of: `declared` (a person wrote it), `derived` (an importer read it from an artifact, with source and date), `observed` (seen in production: an incident or observation), `verified` (checked on purpose: a current test or drill) or `unknown` (someone looked and nobody knows, recorded with `unknowns` or `onFailure: unknown`). One visual vocabulary renders them everywhere: filled dot, half dot, solid ring, plain ring, question mark.
- **Situation coverage, levels 0–4.** For each endpoint scenario: 0 untested, 1 claimed (a linked test with no current run), 2 exercised (a current run covers it), 3 asserted (a current run asserts what makes this situation distinct: its error, its differing fields or its exclusive rules, or the `expects` list), 4 failure injected (for scenarios with `failureOf`, a current test that `injects` that dependency, or a recent drill). Runs older than `evidenceMaxAgeDays` do not count.
- **Failure behaviour evidence.** Each relation's behaviour is `assumed` (nothing recorded), `unknown`, `designed` (written down), `observed` or `verified`, from tests that inject the target and from `attestations` on the dependent entity.
- **Disputed.** An attestation may carry `contradicts: { onFailure, observed }` when a drill, test or incident saw the system behave differently from its design. If it is newer than every confirmation, the behaviour is `disputed`: impact analysis predicts with the observed mode, the step is marked, and Knowledge health lists a high-severity gap with the file and line.
- **Assessments are checked against evidence.** A maturity score that cites a test or drill which is no longer current is flagged "weaker since the review".
- The judgement date is the config `asOf` when set (for reproducible demos and tests), otherwise the build date.

## Consequences
- Knowledge health measures evidence, not completeness: how many situations reach each level, how many failure behaviours have ever been seen or tested, which imports are stale.
- Authors add evidence in the places it already lives: test reports (imported), `asserts`/`injects` on tests, and one-line attestations after a drill or incident.
- "Designed", "observed" and "predicted" stay distinct: designed is what the YAML says, observed is what attestations recorded, predicted is what the impact engine concludes from both.
