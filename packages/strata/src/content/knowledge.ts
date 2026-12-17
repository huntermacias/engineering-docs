import type { SiteConfig } from "../config/schema";
import type { Catalog, Entity, ImportSourceInfo, Relation } from "./catalog";
import type { Graph } from "./graph";
import type { Attestation, Scenario, TestDef } from "./facets";
import type { Drift, ImportOrigin } from "./merge";

/**
 * Provenance and verification: for any fact in the model, where it came from,
 * how old it is, and what — if anything — independently confirms it.
 *
 * Five states, weakest to strongest claim on reality:
 *   unknown   someone looked and recorded that nobody knows
 *   declared  a person wrote it
 *   derived   an importer read it from an engineering artifact (a spec, a migration)
 *   observed  production showed it (an incident, an observation)
 *   verified  a current test or drill checked it on purpose
 *
 * A link from a scenario to a test is a claim, not evidence. Evidence is a
 * recent passing run that asserts what makes the scenario distinct.
 */

export type FactState = "unknown" | "declared" | "derived" | "observed" | "verified";

export interface Provenance {
  state: FactState;
  /** Short human label: "storefront-api (OpenAPI)", "get-product.yaml". */
  source: string;
  file?: string;
  /** Date the source last changed (import) or was last verified (authored). */
  asOf?: string;
  age?: number;
  drift?: Drift;
}

export interface TestEvidence {
  test: TestDef;
  owner: Entity;
  /** A run was recorded (imported from a report), not just declared. */
  observed: boolean;
  passing: boolean;
  age?: number;
  fresh: boolean;
  /** Counts as current evidence: observed, passing and fresh. */
  current: boolean;
  /** One line: "passed 1 day ago", "last passed 21 days ago", "never run". */
  summary: string;
}

export interface Coverage {
  level: number;
  /** 4 when the scenario is a dependency failure (injection is possible), otherwise 3. */
  max: number;
  /** One line explaining the level. */
  headline: string;
  /** What would move it up one level. */
  next?: string;
  tests: TestEvidence[];
  expects: string[];
  asserted: string[];
  missing: string[];
  failureOf?: string;
  injectedBy?: string;
  caveats: string[];
}

export const COVERAGE_LABELS = ["Untested", "Claimed", "Exercised", "Asserted", "Failure injected"] as const;

export type BehaviourState = "assumed" | "unknown" | "disputed" | "designed" | "observed" | "verified";

export interface BehaviourEvidence {
  state: BehaviourState;
  headline: string;
  evidence: { label: string; date?: string; ref?: string; kind: "test" | "attestation" }[];
}

export interface SectionSource {
  imports: (ImportOrigin & { asOf?: string; stale: boolean; label: string })[];
  declared: boolean;
  authoredFile?: string;
}

export interface Knowledge {
  asOf: Date;
  maxAgeDays: number;
  testEvidence(test: TestDef, owner: Entity): TestEvidence;
  coverage(endpoint: Entity, scenario: Scenario): Coverage;
  behaviour(relation: Relation): BehaviourEvidence;
  provenance(entity: Entity, path: string): Provenance;
  section(entity: Entity, prefix: string): SectionSource;
  attestationsFor(entity: Entity, claim: string): Attestation[];
  importInfo(sourceId: string): ImportSourceInfo | undefined;
}

const IMPORTER_LABEL: Record<string, string> = { openapi: "OpenAPI", postgres: "migrations", prometheus: "alert rules", junit: "test reports", codeowners: "CODEOWNERS" };

export function importerLabel(importer: string) {
  return IMPORTER_LABEL[importer] ?? importer;
}

function days(now: Date, date: string) {
  return Math.floor((now.getTime() - new Date(`${date}T00:00:00Z`).getTime()) / 86_400_000);
}

function ago(n: number) {
  return n <= 0 ? "today" : n === 1 ? "1 day ago" : `${n} days ago`;
}

/** "R2" → "rule R2"; error ids and field names as they are. */
function describe(x: string) {
  return /^[A-Z]\d+$/.test(x) ? `rule ${x}` : x;
}

function list(xs: string[]) {
  if (xs.length <= 1) return xs.join("");
  if (xs.length > 4) return `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more`;
  return `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
}

const JSON_EQ = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function buildKnowledge(catalog: Catalog, graph: Graph, config: SiteConfig, asOf: Date): Knowledge {
  const maxAge = config.evidenceMaxAgeDays;
  const importsById = new Map(catalog.imports.map((i) => [i.id, i]));

  function testEvidence(test: TestDef, owner: Entity): TestEvidence {
    const run = test.lastRun;
    if (!run) {
      const summary = test.status === "planned" ? "planned, never run" : `declared ${test.status}, no run recorded`;
      return { test, owner, observed: false, passing: false, fresh: false, current: false, summary };
    }
    const age = days(asOf, run.date);
    const passing = run.result === "passed" && test.status !== "failing";
    const fresh = age <= maxAge;
    const summary =
      run.result === "failed" ? `failed ${ago(age)}` : run.result === "skipped" ? `skipped ${ago(age)}` : fresh ? `passed ${ago(age)}` : `last passed ${ago(age)}`;
    return { test, owner, observed: true, passing, age, fresh, current: passing && fresh, summary };
  }

  function attestationsFor(entity: Entity, claim: string) {
    return entity.attestations.filter((a) => a.claim === claim || a.claim === claim.replace(/^scenario:/, ""));
  }

  /** What makes a scenario distinct, and so what a test must check to cover it. */
  function expectations(endpoint: Entity, s: Scenario): string[] {
    if (s.expects?.length) return s.expects;
    const api = endpoint.interface!;
    const baseline = api.scenarios.find((x) => x.status < 400) ?? api.scenarios[0]!;
    const onPath = (id: string) => api.pipeline.filter((st) => !st.scenarios || st.scenarios.includes(id));
    const baseSteps = new Set(onPath(baseline.id));
    const exclusiveRules = s.id === baseline.id ? [] : [...new Set(onPath(s.id).filter((st) => !baseSteps.has(st)).flatMap((st) => st.rules ?? []))];
    if (s.status >= 400) return [...new Set([...(s.error ? [s.error] : []), ...exclusiveRules])];
    if (s.id === baseline.id) return api.response.fields.map((f) => f.name);
    const base = (baseline.response ?? {}) as Record<string, unknown>;
    const mine = (s.response ?? {}) as Record<string, unknown>;
    const differing = api.response.fields.map((f) => f.name).filter((n) => !JSON_EQ(base[n], mine[n]));
    return [...new Set([...differing, ...exclusiveRules])];
  }

  function coverage(endpoint: Entity, s: Scenario): Coverage {
    const ref = `${endpoint.id}#${s.id}`;
    const tests = graph.testsCovering(ref).map(({ test, owner }) => testEvidence(test, owner));
    const expects = expectations(endpoint, s);
    const failureOf = s.failureOf;
    const max = failureOf ? 4 : 3;
    const caveats: string[] = [];
    const drills = attestationsFor(endpoint, ref).filter((a) => (a.method === "drill" || a.method === "test") && days(asOf, a.on) <= maxAge);
    const base = { max, tests, expects, failureOf, caveats };
    if (!tests.length) {
      return { ...base, level: 0, headline: "No test claims this situation.", next: `Add covers: [${ref}] to a test that exercises it.`, asserted: [], missing: expects };
    }
    for (const t of tests) {
      if (t.test.status === "flaky" || (t.test.lastRun?.failures ?? 0) > 0) {
        const r = t.test.lastRun;
        caveats.push(r?.runs ? `${t.test.name} failed ${r.failures} of the last ${r.runs} runs.` : `${t.test.name} is marked flaky.`);
      }
    }
    const current = tests.filter((t) => t.current);
    if (!current.length) {
      const best = tests.find((t) => t.observed) ?? tests[0]!;
      return {
        ...base,
        level: 1,
        headline: `Claimed by ${best.test.name}, ${best.summary}. No current evidence.`,
        next: best.observed ? `A passing run in the last ${maxAge} days.` : "A recorded run: import the test report that runs it.",
        asserted: [],
        missing: expects,
      };
    }
    const asserted = new Set<string>();
    for (const t of current) {
      for (const a of t.test.asserts) asserted.add(a);
      // A contract test checks status and error body by definition.
      if (t.test.kind === "contract" && s.error) asserted.add(s.error);
    }
    const missing = expects.filter((x) => !asserted.has(x) && !asserted.has(x.replace(/\[\]$/, "")));
    const exercisedBy = current.map((t) => t.test.name).join(", ");
    if (missing.length) {
      return {
        ...base,
        level: 2,
        headline: `Exercised by ${exercisedBy}, but ${missing.length === expects.length ? "none of what makes it distinct is asserted" : `it never asserts ${list(missing.map(describe))}`}.`,
        next: `Assert ${list(missing.map(describe))}: add them to the test's @asserts tag or asserts list.`,
        asserted: [...asserted].filter((a) => expects.includes(a)),
        missing,
      };
    }
    const injector = failureOf ? current.find((t) => t.test.injects.includes(failureOf)) : undefined;
    if (failureOf && (injector || drills.length)) {
      const by = injector ? injector.test.name : `${drills[0]!.method} on ${drills[0]!.on}`;
      return { ...base, level: 4, headline: `Asserted, and the ${failureOf} failure is injected for real by ${by}.`, asserted: expects, missing: [], injectedBy: by };
    }
    return {
      ...base,
      level: 3,
      headline: expects.length ? `Exercised and asserted by ${exercisedBy}.` : `Exercised by ${exercisedBy}. Nothing distinguishes its response from the main situation.`,
      next: failureOf ? `Inject a real ${failureOf} failure (a test with injects: [${failureOf}], or a drill).` : undefined,
      asserted: expects,
      missing: [],
    };
  }

  function behaviour(r: Relation): BehaviourEvidence {
    const source = catalog.entities.get(r.source)!;
    const target = catalog.entities.get(r.target);
    const name = target?.name ?? r.target;
    if (!r.failure) return { state: "assumed", headline: `Nobody recorded what happens when ${name} fails. Impact analysis assumes the worst.`, evidence: [] };
    if (r.failure.onFailure === "unknown") return { state: "unknown", headline: `Someone looked: nobody knows what happens when ${name} fails.`, evidence: [] };
    const evidence: BehaviourEvidence["evidence"] = [];
    // Tests owned by the dependent that inject the dependency's failure.
    for (const t of source.verification?.tests ?? []) {
      if (!t.injects.includes(r.target)) continue;
      const ev = testEvidence(t, source);
      evidence.push({ kind: "test", label: `${t.name}, ${ev.summary}`, date: t.lastRun?.date, ref: `test:${t.id}` });
    }
    const atts = attestationsFor(source, `failure:${r.target}`);
    for (const a of atts) evidence.push({ kind: "attestation", label: `${a.method === "incident" ? "Seen in an incident" : a.method === "observation" ? "Observed in production" : a.method === "drill" ? "Drill" : a.method === "review" ? "Reviewed" : "Test"} by ${a.by}${a.contradicts ? `: behaved differently. ${a.contradicts.observed}` : ""}${a.caveat ? ` (${a.caveat})` : ""}`, date: a.on, ref: a.record });
    // A contradiction newer than every confirmation means the design is not what runs.
    const contra = atts.filter((a) => a.contradicts).sort((a, b) => b.on.localeCompare(a.on))[0];
    const lastConfirm = atts.filter((a) => !a.contradicts).map((a) => a.on).sort().at(-1);
    if (contra && (!lastConfirm || contra.on >= lastConfirm)) {
      return { state: "disputed", headline: `Designed to ${r.failure.onFailure}, but a ${contra.method} saw it ${contra.contradicts!.onFailure}. Impact analysis predicts what was seen.`, evidence };
    }
    const confirming = atts.filter((a) => !a.contradicts);
    const currentTest = (source.verification?.tests ?? []).some((t) => t.injects.includes(r.target) && testEvidence(t, source).current);
    const drill = confirming.some((a) => (a.method === "drill" || a.method === "test") && days(asOf, a.on) <= Math.max(maxAge, 90));
    if (currentTest || drill) return { state: "verified", headline: `Designed, and checked on purpose by injecting a real ${name} failure.`, evidence };
    if (confirming.some((a) => a.method === "incident" || a.method === "observation")) return { state: "observed", headline: `Designed, and seen to behave this way in production.`, evidence };
    return { state: "designed", headline: "Designed and written down, not yet confirmed by a test, drill or incident.", evidence };
  }

  function section(entity: Entity, prefix: string): SectionSource {
    const p = entity.provenance;
    const under = (path: string) => path === prefix || path.startsWith(`${prefix}.`) || path.startsWith(`${prefix}[`);
    const seen = new Map<string, SectionSource["imports"][number]>();
    for (const [path, origin] of p.derived) {
      if (!under(path) || seen.has(origin.source)) continue;
      const info = importsById.get(origin.source);
      seen.set(origin.source, { ...origin, asOf: info?.asOf, stale: info?.stale ?? false, label: `${origin.source} (${importerLabel(origin.importer)})` });
    }
    const declared = [...p.declared].some(under);
    return { imports: [...seen.values()], declared, authoredFile: p.authoredFile };
  }

  function provenance(entity: Entity, path: string): Provenance {
    const p = entity.provenance;
    const drift = p.drift.find((d) => d.path === path);
    const origin = p.derived.get(path);
    if (origin) {
      const info = importsById.get(origin.source);
      return { state: "derived", source: `${origin.source} (${importerLabel(origin.importer)})`, file: info?.inputs[0], asOf: info?.asOf, age: info?.asOf ? days(asOf, info.asOf) : undefined };
    }
    const file = p.authoredFile ?? entity.file;
    return { state: "declared", source: file.split("/").at(-1)!, file, asOf: entity.lastVerified, age: entity.lastVerified ? days(asOf, entity.lastVerified) : undefined, drift };
  }

  return { asOf, maxAgeDays: maxAge, testEvidence, coverage, behaviour, provenance, section, attestationsFor, importInfo: (id) => importsById.get(id) };
}
