import type { Entity } from "./catalog";
import type { Claim, FailureBehaviour } from "./facets";

/**
 * Evidence is anything recorded that bears on a claim: an attestation (a
 * one-line record of a drill, incident or review) or a run of an experiment.
 * Both are normalised to EvidenceRecord so every view, the impact engine and
 * knowledge health read the same thing.
 */

export type Verdict = "supports" | "contradicts" | "inconclusive";
export type Mode = Exclude<FailureBehaviour["onFailure"], "unknown">;

export interface EvidenceRecord {
  /** Entity the claim belongs to. */
  entity: string;
  /** Claim id on that entity: a declared claim id, or failure:<target>. */
  claim: string;
  verdict: Verdict;
  method: "test" | "drill" | "incident" | "review" | "observation" | "experiment";
  on: string;
  by: string;
  environment?: "local" | "ci" | "staging" | "production";
  /** Where the record holds, e.g. "staging, 3 replicas". */
  scope?: string;
  caveat?: string;
  /** What was actually seen, when it differs from the claim. */
  observed?: string;
  observedOnFailure?: Mode;
  /** doc:…, run:<experiment>/<run> */
  record?: string;
  /** For runs: the experiment, its title and the run id. */
  experiment?: { id: string; name: string; run: string; url: string };
  version?: string;
  commit?: string;
  conditions?: Record<string, string | number | boolean>;
  synthetic: boolean;
}

/** claim:svc#id → { entity: svc, claim: id }. Also accepts svc#id. */
export function parseClaimRef(ref: string): { entity: string; claim: string } | null {
  const m = /^(?:claim:)?([a-z0-9][a-z0-9-]*)#(.+)$/.exec(ref);
  return m ? { entity: m[1]!, claim: m[2]! } : null;
}

export const claimKey = (entity: string, claim: string) => `${entity}#${claim}`;

export function collectEvidence(entities: Map<string, Entity>): Map<string, EvidenceRecord[]> {
  const out = new Map<string, EvidenceRecord[]>();
  const add = (r: EvidenceRecord) => {
    const k = claimKey(r.entity, r.claim);
    out.set(k, [...(out.get(k) ?? []), r]);
  };
  for (const e of entities.values()) {
    for (const a of e.attestations) {
      add({
        entity: e.id,
        claim: a.claim,
        verdict: a.contradicts ? "contradicts" : "supports",
        method: a.method,
        on: a.on,
        by: a.by,
        scope: a.scope,
        caveat: a.caveat,
        observed: a.contradicts?.observed,
        observedOnFailure: a.contradicts?.onFailure,
        record: a.record,
        synthetic: false,
      });
    }
    for (const run of e.runs) {
      for (const o of run.outcome) {
        const ref = parseClaimRef(o.claim);
        if (!ref) continue;
        add({
          entity: ref.entity,
          claim: ref.claim,
          verdict: o.verdict,
          method: e.experiment?.kind === "drill" ? "drill" : "experiment",
          on: run.date,
          by: run.by,
          environment: run.environment.kind,
          scope: run.environment.description,
          observed: o.note,
          observedOnFailure: o.observedOnFailure,
          record: `run:${e.id}/${run.id}`,
          experiment: { id: e.id, name: e.name, run: run.id, url: `${e.url}#run-${run.id}` },
          version: run.subject.version,
          commit: run.subject.commit,
          conditions: run.conditions,
          synthetic: run.synthetic,
        });
      }
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.on.localeCompare(b.on));
  return out;
}

export type ClaimState = "untested" | "supported" | "contradicted" | "inconclusive";

export interface ClaimStatus {
  ref: string;
  entity: string;
  id: string;
  text: string;
  kind: string;
  state: ClaimState;
  /** Decisive record that sets the state. */
  latest?: EvidenceRecord;
  /** Records about the current wording, oldest first. */
  current: EvidenceRecord[];
  /** Records about earlier wordings, with the wording they tested. */
  earlier: (EvidenceRecord & { wording: string })[];
  revisions: Claim["revisions"];
  /** The newest supporting record ran on a different version than the component runs now. */
  versionDrift?: { tested: string; running: string };
  /** Every supporting record is older than the freshness window. */
  aged?: number;
  /** All supporting records came from local or CI environments. */
  onlyLocal: boolean;
  headline: string;
}

const days = (a: Date, b: string) => Math.floor((a.getTime() - new Date(`${b}T00:00:00Z`).getTime()) / 86_400_000);

export function claimStatus(entity: Entity, claim: { id: string; text: string; kind?: string; revisions?: Claim["revisions"] }, records: EvidenceRecord[], asOf: Date, maxAgeDays: number): ClaimStatus {
  const revisions = claim.revisions ?? [];
  const cutoff = revisions[0]?.until;
  const current = cutoff ? records.filter((r) => r.on >= cutoff) : records;
  const earlier = cutoff
    ? records
        .filter((r) => r.on < cutoff)
        .map((r) => ({ ...r, wording: [...revisions].reverse().find((v) => r.on < v.until)?.text ?? claim.text }))
    : [];
  const decisive = current.filter((r) => r.verdict !== "inconclusive");
  const latest = decisive.at(-1) ?? current.at(-1);
  const state: ClaimState = !latest ? "untested" : latest.verdict === "supports" ? "supported" : latest.verdict === "contradicts" ? "contradicted" : "inconclusive";
  const supporting = current.filter((r) => r.verdict === "supports");
  const running = typeof entity.fields.version === "string" ? entity.fields.version : undefined;
  const tested = supporting.at(-1)?.version;
  const versionDrift = state === "supported" && running && tested && tested !== running ? { tested, running } : undefined;
  const age = supporting.length ? days(asOf, supporting.at(-1)!.on) : undefined;
  const aged = state === "supported" && age !== undefined && age > maxAgeDays ? age : undefined;
  const onlyLocal = supporting.length > 0 && supporting.every((r) => r.environment === "local" || r.environment === "ci");
  const where = (r: EvidenceRecord) => r.environment ?? r.scope ?? "";
  const when = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const headline =
    state === "untested"
      ? earlier.length
        ? "Reworded after earlier evidence; the current wording has not been checked."
        : "Nobody has checked this."
      : state === "contradicted"
        ? `Contradicted by ${latest!.experiment ? `a run of “${latest!.experiment.name}”` : `a ${latest!.method}`} on ${when(latest!.on)}${where(latest!) ? ` (${where(latest!)})` : ""}.`
        : state === "supported"
          ? `Supported by ${latest!.experiment ? "a recorded run" : `a ${latest!.method}`} on ${when(latest!.on)}${where(latest!) ? ` (${where(latest!)})` : ""}.`
          : "Checked, but the result did not settle it.";
  return { ref: `claim:${entity.id}#${claim.id}`, entity: entity.id, id: claim.id, text: claim.text, kind: claim.kind ?? "behaviour", state, latest, current, earlier, revisions, versionDrift, aged, onlyLocal, headline };
}
