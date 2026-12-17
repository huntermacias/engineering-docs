import type { SiteConfig } from "../config/schema";
import type { Catalog, Entity, Relation } from "./catalog";
import { ContentError } from "./errors";
import type { EvidenceRecord } from "./evidence";
import type { AnatomyPart, CacheKey, FieldDef, LineageHop, Scenario, Signal, TestDef } from "./facets";

/**
 * The knowledge graph built on top of the catalog: cross-reference
 * validation, reverse lineage, failure propagation, test coverage and
 * computed knowledge gaps. Everything here is derived; nothing is authored.
 */

export interface DocRef {
  title: string;
  url: string;
  kind: string;
  file: string;
  slug: string;
  entities: string[];
  lastVerified?: string;
  verifyEvery: number;
  owner?: string;
}

export type ResolvedRef =
  | { kind: "entity"; ref: string; entity: Entity; label: string; url: string }
  | { kind: "doc"; ref: string; doc: DocRef; label: string; url: string }
  | { kind: "test"; ref: string; test: TestDef; owner: Entity; label: string; url: string }
  | { kind: "signal"; ref: string; signal: Signal; owner: Entity; label: string; url: string }
  | { kind: "scenario"; ref: string; endpoint: Entity; scenario: Scenario; label: string; url: string }
  | { kind: "claim"; ref: string; entity: Entity; claim: string; label: string; url: string }
  | { kind: "run"; ref: string; experiment: Entity; run: Entity["runs"][number]; label: string; url: string }
  | { kind: "part"; ref: string; entity: Entity; part: AnatomyPart; label: string; url: string }
  | { kind: "key"; ref: string; entity: Entity; key: CacheKey; label: string; url: string };

export interface LineageUsage {
  endpoint: Entity;
  fieldPath: string;
  hop: LineageHop;
  /** Position of this hop in the field's lineage, 0 = closest to the response. */
  index: number;
  depth: number;
}

export type ImpactState = "down" | "degraded" | "delayed" | "contained";

export interface ImpactNode {
  id: string;
  state: ImpactState;
  /** Entity ids from the failed entity to this one. */
  path: string[];
  relation?: Relation;
  reason: string;
  /** True when no failure behaviour was recorded and a default was assumed. */
  assumed: boolean;
  /** Set when a drill, test or incident saw this step behave differently from its design. */
  disputed?: { designed: string; observed: string; method: string; on: string; by: string; note: string; record?: string; experiment?: { id: string; name: string; run: string; url: string } };
}

export type GapSeverity = "high" | "medium" | "low";
export type GapCategory = "ownership" | "behaviour" | "observability" | "verification" | "lineage" | "freshness" | "documentation" | "provenance";

export interface Gap {
  id: string;
  severity: GapSeverity;
  category: GapCategory;
  subject: { name: string; url: string; icon: string; type: string; id: string; owner?: string };
  message: string;
  file: string;
  line?: number;
  /** A snippet the author can paste to close the gap. */
  fix?: string;
}

export interface EvidenceFacts {
  alerts: number;
  alertsWithRunbook: number;
  signals: number;
  tests: number;
  testsByStatus: Record<string, number>;
  scenarios: number;
  scenariosCovered: number;
  fields: number;
  fieldsWithLineage: number;
  dependencies: number;
  dependenciesWithBehaviour: number;
  decisions: { title: string; url: string }[];
  daysSinceVerified?: number;
}

export interface Graph {
  /** Lineage hops that point at a column an import no longer provides. */
  brokenLineage: { endpoint: Entity; fieldPath: string; hop: LineageHop; source: string }[];
  tests: Map<string, { test: TestDef; owner: Entity }>;
  signals: Map<string, { signal: Signal; owner: Entity }>;
  lineageUsages: Map<string, LineageUsage[]>;
  resolve(ref: string): ResolvedRef | undefined;
  testsCovering(ref: string): { test: TestDef; owner: Entity }[];
  endpointsReturning(errorId: string): Entity[];
  relationsSurfacing(errorId: string): Relation[];
  signalsFor(ref: string): { signal: Signal; owner: Entity }[];
  impact(failedId: string): ImpactNode[];
  gaps(now?: Date): Gap[];
  evidence(entity: Entity, now?: Date): EvidenceFacts;
  docsFor(entityId: string): DocRef[];
}

/** Walks a field tree, yielding dotted paths. Arrays use `[]`, e.g. `media[].url`. */
export function walkFields(fields: FieldDef[], prefix = ""): { path: string; field: FieldDef; depth: number }[] {
  const out: { path: string; field: FieldDef; depth: number }[] = [];
  for (const f of fields) {
    const name = f.type.endsWith("[]") || f.type === "array" ? `${f.name}[]` : f.name;
    const path = prefix ? `${prefix}.${name}` : name;
    out.push({ path, field: f, depth: prefix ? prefix.split(".").length : 0 });
    if (f.fields.length) out.push(...walkFields(f.fields, path));
  }
  return out;
}

export function displayPath(path: string) {
  return path.replace(/\[\]/g, "[]");
}

function daysBetween(a: Date, b: Date) {
  return Math.floor((a.getTime() - b.getTime()) / 86_400_000);
}

const VERB: Record<string, string> = { fail: "fail", fallback: "fall back", degrade: "degrade", isolate: "isolate the failure", queue: "queue work", ignore: "carry on" };
const STATE_RANK: Record<ImpactState, number> = { contained: 0, delayed: 1, degraded: 2, down: 3 };

export function buildGraph(catalog: Catalog, docs: DocRef[], config: SiteConfig): Graph {
  const entities = catalog.entities;
  const docBySlug = new Map(docs.map((d) => [d.slug, d]));
  const tests = new Map<string, { test: TestDef; owner: Entity }>();
  const signals = new Map<string, { signal: Signal; owner: Entity }>();

  for (const e of entities.values()) {
    for (const t of e.verification?.tests ?? []) {
      if (tests.has(t.id)) throw new ContentError(e.file, `test id "${t.id}" is already declared by ${tests.get(t.id)!.owner.id}`);
      tests.set(t.id, { test: t, owner: e });
    }
    for (const s of e.signals) {
      if (signals.has(s.id)) throw new ContentError(e.file, `signal id "${s.id}" is already declared by ${signals.get(s.id)!.owner.id}`);
      signals.set(s.id, { signal: s, owner: e });
    }
  }

  const resolve = (ref: string): ResolvedRef | undefined => {
    if (ref.startsWith("doc:")) {
      const slug = ref.slice(4).replace(/^\/+|\/+$/g, "").replace(/\.mdx?$/, "");
      const doc = docBySlug.get(slug);
      return doc && { kind: "doc", ref, doc, label: doc.title, url: doc.url };
    }
    if (ref.startsWith("test:")) {
      const hit = tests.get(ref.slice(5));
      return hit && { kind: "test", ref, ...hit, label: hit.test.name, url: `${hit.owner.url}#test-${hit.test.id}` };
    }
    if (ref.startsWith("signal:")) {
      const hit = signals.get(ref.slice(7));
      return hit && { kind: "signal", ref, ...hit, label: hit.signal.title, url: `${hit.owner.url}#signal-${hit.signal.id}` };
    }
    if (ref.startsWith("claim:")) {
      const m = /^claim:([a-z0-9][a-z0-9-]*)#(.+)$/.exec(ref);
      const entity = m && entities.get(m[1]!);
      if (!entity) return undefined;
      const id = m![2]!;
      const declared = entity.claims.find((c) => c.id === id);
      const target = id.startsWith("failure:") ? id.slice(8) : undefined;
      if (!declared && !(target && entity.outgoing.some((r) => r.target === target && r.failure))) return undefined;
      return { kind: "claim", ref, entity, claim: id, label: declared?.text ?? `${entity.name} when ${entities.get(target!)?.name ?? target} fails`, url: `${entity.url}#claim-${id.replace(/[^a-z0-9-]/g, "-")}` };
    }
    if (ref.startsWith("run:")) {
      const [exp, runId] = ref.slice(4).split("/");
      const experiment = entities.get(exp!);
      const run = experiment?.runs.find((x) => x.id === runId);
      return run && { kind: "run", ref, experiment: experiment!, run, label: `${experiment!.name}, run ${run.id}`, url: `${experiment!.url}#run-${run.id}` };
    }
    if (ref.includes("/") && !ref.includes(":")) {
      // entity/part or cache/key
      const [eid, sub] = ref.split("/");
      const entity = entities.get(eid!);
      const part = entity?.anatomy?.parts.find((p) => p.id === sub);
      if (part) return { kind: "part", ref, entity: entity!, part, label: `${entity!.name} › ${part.name}`, url: `${entity!.url}#part-${part.id}` };
      const key = entity?.keys?.find((k) => k.id === sub);
      if (key) return { kind: "key", ref, entity: entity!, key, label: key.pattern, url: `${entity!.url}#key-${key.id}` };
      return undefined;
    }
    const [eid, scenarioId] = ref.split("#");
    const entity = entities.get(eid!);
    if (!entity) return undefined;
    if (scenarioId) {
      const scenario = entity.interface?.scenarios.find((s) => s.id === scenarioId);
      return scenario && { kind: "scenario", ref, endpoint: entity, scenario, label: `${entity.name} · ${scenario.label}`, url: `${entity.url}?scenario=${scenario.id}` };
    }
    return { kind: "entity", ref, entity, label: entity.name, url: entity.url };
  };

  const must = (file: string, ref: string, where: string, hint?: string) => {
    const r = resolve(ref);
    if (!r) throw new ContentError(file, `${where} refers to "${ref}", which does not exist`, hint ?? "Use an entity id, doc:path, test:id, signal:id or endpoint#scenario.");
    return r;
  };

  const mustError = (file: string, ref: string, where: string) => {
    const r = must(file, ref, where);
    if (r.kind !== "entity" || !r.entity.error) throw new ContentError(file, `${where} refers to "${ref}", which is not an error (it has no error facet)`);
    return r.entity;
  };

  // ── Validation ──────────────────────────────────────────────────────────
  const lineageUsages = new Map<string, LineageUsage[]>();
  const brokenLineage: Graph["brokenLineage"] = [];
  const addUsage = (key: string, usage: LineageUsage) => {
    const list = lineageUsages.get(key) ?? [];
    list.push(usage);
    lineageUsages.set(key, list);
  };

  for (const e of entities.values()) {
    const f = e.file;
    for (const r of e.outgoing) if (r.failure?.error) mustError(f, r.failure.error, `relation ${r.type} → ${r.target} failure.error`);

    if (e.columns) {
      const names = new Set<string>();
      for (const c of e.columns) {
        if (names.has(c.name)) throw new ContentError(f, `column "${c.name}" is declared twice`);
        names.add(c.name);
      }
    }

    for (const s of e.signals) {
      // An imported alert may point at a runbook outside this site; only check links into it.
      if (s.runbook && !/^https?:\/\//.test(s.runbook)) {
        const r = must(f, s.runbook.startsWith("doc:") ? s.runbook : `doc:${s.runbook}`, `signal "${s.id}" runbook`, "Use the document path below content/docs, e.g. doc:operations/runbooks/catalog-cache-stampede.");
        if (r.kind !== "doc") throw new ContentError(f, `signal "${s.id}" runbook must be a document`);
      }
      for (const d of s.diagnoses) must(f, d, `signal "${s.id}" diagnoses`);
      if (s.kind === "alert" && !s.severity) throw new ContentError(f, `alert "${s.id}" needs a severity (page, ticket or info)`);
    }

    if (e.error) for (const c of e.error.causes) if (c.at) must(f, c.at, `error cause "${c.text.slice(0, 40)}…"`);

    for (const c of e.develop?.config ?? []) for (const a of c.affects) must(f, a, `config "${c.key}" affects`);

    for (const t of e.verification?.tests ?? []) for (const c of t.covers) must(f, c, `test "${t.id}" covers`);

    if (e.assessment) {
      const criteria = new Map(config.assessment.criteria.map((c) => [c.id, c]));
      for (const [key, score] of Object.entries(e.assessment.scores)) {
        if (!criteria.has(key)) throw new ContentError(f, `assessment criterion "${key}" is not defined`, `Defined criteria: ${[...criteria.keys()].join(", ") || "(none; add assessment.criteria to strata.config)"}`);
        for (const ev of score.evidence) must(f, ev, `assessment "${key}" evidence`);
      }
    }
    for (const a of e.attestations) {
      if (a.record) must(f, a.record, `attestation "${a.claim}" record`);
      const m = /^failure:(.+)$/.exec(a.claim);
      if (m && !e.outgoing.some((r) => r.target === m[1])) throw new ContentError(f, `attestation claims the failure behaviour toward "${m[1]}", but ${e.id} has no relation to it`);
      const sc = /^(?:scenario:)?([a-z0-9-]+)#([a-z0-9-]+)$/.exec(a.claim);
      if (sc) must(f, `${sc[1]}#${sc[2]}`, `attestation "${a.claim}"`);
    }
    for (const t of e.verification?.tests ?? []) for (const x of t.injects) must(f, x, `test "${t.id}" injects`);

    // Anatomy, keys, claims, experiments.
    const partIds = new Set(e.anatomy?.parts.map((p) => p.id) ?? []);
    if (e.anatomy && partIds.size !== e.anatomy.parts.length) throw new ContentError(f, "anatomy.parts has duplicate ids");
    for (const p of e.anatomy?.parts ?? []) for (const c of p.calls) if (!partIds.has(c)) must(f, c, `anatomy part "${p.id}" calls`, "Use a part id of this entity, another entity id, or entity/part.");
    for (const k of e.keys ?? []) {
      must(f, k.writtenBy, `key "${k.id}" writtenBy`, "Use entity or entity/part.");
      for (const x of k.readBy) must(f, x, `key "${k.id}" readBy`);
      for (const x of k.backs) must(f, x, `key "${k.id}" backs`);
      if (k.sourceOfTruth) must(f, k.sourceOfTruth, `key "${k.id}" sourceOfTruth`);
    }
    const claimIds = new Set<string>();
    for (const c of e.claims) {
      if (claimIds.has(c.id)) throw new ContentError(f, `claim "${c.id}" is declared twice`);
      claimIds.add(c.id);
      for (const a of c.about) must(f, a, `claim "${c.id}" about`);
      for (let i = 1; i < c.revisions.length; i++) if (c.revisions[i]!.until > c.revisions[i - 1]!.until) throw new ContentError(f, `claim "${c.id}" revisions must be newest first`);
    }
    if (e.experiment) {
      const x = e.experiment;
      for (const c of x.tests) {
        const r = must(f, c, "experiment.tests", "Use claim:entity#claim-id, or claim:entity#failure:target for failure behaviour.");
        if (r.kind !== "claim") throw new ContentError(f, `experiment.tests lists "${c}", which is not a claim`);
      }
      for (const c of x.expect) if (!x.tests.includes(c.claim)) throw new ContentError(f, `experiment.expect names "${c.claim}", which is not in experiment.tests`);
      for (const i of x.involves) must(f, i, "experiment.involves");
      for (const u of x.followUps) if (u.experiment) {
        const r = must(f, u.experiment, "experiment.followUps");
        if (r.kind !== "entity" || !r.entity.experiment) throw new ContentError(f, `follow-up "${u.experiment}" is not an experiment`);
      }
      const measures = new Set(x.measures.map((m) => m.id));
      const variables = new Set(x.variables.map((v) => v.id));
      for (const run of e.runs) {
        for (const o of run.outcome) {
          if (!x.tests.includes(o.claim)) throw new ContentError(run.file, `run "${run.id}" reports on "${o.claim}", which experiment ${e.id} does not test`);
        }
        for (const k of Object.keys(run.results)) if (!measures.has(k)) throw new ContentError(run.file, `run "${run.id}" reports "${k}", which is not one of the experiment's measures`, `Measures: ${[...measures].join(", ")}`);
        for (const k of Object.keys(run.conditions)) if (!variables.has(k)) throw new ContentError(run.file, `run "${run.id}" sets condition "${k}", which is not one of the experiment's variables`, `Variables: ${[...variables].join(", ")}`);
        must(run.file, run.subject.entity, `run "${run.id}" subject`);
      }
    } else if (e.runs.length) {
      throw new ContentError(e.runs[0]!.file, `${e.id} has runs but no experiment facet`);
    }

    const api = e.interface;
    if (api) {
      const params = new Map(api.params.map((p) => [p.name, p]));
      if (params.size !== api.params.length) throw new ContentError(f, "interface.params has duplicate names");
      const scenarioIds = new Set(api.scenarios.map((s) => s.id));
      const ruleIds = new Set(api.rules.map((r) => r.id));
      for (const r of api.rules) if (r.at) must(f, r.at, `rule ${r.id}`);
      for (const err of api.errors) mustError(f, err, "interface.errors");
      for (const st of api.pipeline) {
        const at = must(f, st.at, `pipeline stage "${st.title}"`);
        if (st.part && (at.kind !== "entity" || !at.entity.anatomy?.parts.some((p) => p.id === st.part))) throw new ContentError(f, `pipeline stage "${st.title}" names part "${st.part}", which ${st.at} does not declare in anatomy.parts`);
        if (st.from) must(f, st.from, `pipeline stage "${st.title}" from`, "Use entity or entity/part.");
        if (st.observed) {
          const r = must(f, st.observed, `pipeline stage "${st.title}" observed`, "Use run:experiment/run-id.");
          if (r.kind !== "run") throw new ContentError(f, `pipeline stage "${st.title}" observed must be a run ref`);
        }
        if (st.cache && (at.kind !== "entity" || !at.entity.keys?.some((k) => k.id === st.cache!.key))) throw new ContentError(f, `pipeline stage "${st.title}" shows cache key "${st.cache.key}", which ${st.at} does not declare in keys`);
        for (const s of st.scenarios ?? []) if (!scenarioIds.has(s)) throw new ContentError(f, `pipeline stage "${st.title}" lists scenario "${s}", which is not declared`);
        for (const r of st.rules) if (!ruleIds.has(r)) throw new ContentError(f, `pipeline stage "${st.title}" applies rule "${r}", which is not declared in interface.rules`);
        for (const m of st.template?.matchAll(/\{([A-Za-z][\w-]*)\}/g) ?? []) {
          if (!params.has(m[1]!)) throw new ContentError(f, `pipeline stage "${st.title}" template uses {${m[1]}}, which is not a declared parameter`);
        }
      }
      for (const sc of api.scenarios) {
        if (sc.experiment) {
          const r = must(f, sc.experiment, `scenario "${sc.id}" experiment`);
          if (r.kind !== "entity" || !r.entity.experiment) throw new ContentError(f, `scenario "${sc.id}" experiment "${sc.experiment}" is not an experiment`);
        }
        for (const key of Object.keys(sc.params)) if (!params.has(key)) throw new ContentError(f, `scenario "${sc.id}" sets parameter "${key}", which is not declared`);
        if (sc.error) mustError(f, sc.error, `scenario "${sc.id}" error`);
        if (sc.status < 400 && sc.response !== undefined) checkExample(f, sc.id, sc.response, api.response.fields, "");
      }
      for (const { path, field, depth } of walkFields(api.response.fields)) {
        field.lineage.forEach((hop, index) => {
          const target = entities.get(hop.at);
          if (!target) throw new ContentError(f, `lineage of "${path}" refers to "${hop.at}", which does not exist`);
          if (hop.part && !target.anatomy?.parts.some((p) => p.id === hop.part)) throw new ContentError(f, `lineage of "${path}" names part "${hop.part}", which ${hop.at} does not declare`);
          if (hop.key && !target.keys?.some((k) => k.id === hop.key)) throw new ContentError(f, `lineage of "${path}" names key "${hop.key}", which ${hop.at} does not declare`);
          if (hop.field && target.columns && !target.columns.some((c) => c.name === hop.field)) {
            // When the columns come from an import (migrations), a missing column is the
            // schema moving under the documentation: report it, do not break the build.
            if ([...target.provenance.derived.keys()].some((k) => k.startsWith("columns["))) {
              const origin = [...target.provenance.derived.values()][0]!;
              brokenLineage.push({ endpoint: e, fieldPath: path, hop, source: origin.source });
              return;
            }
            throw new ContentError(f, `lineage of "${path}" refers to column "${hop.field}" on ${hop.at}, which has no such column`, `Columns: ${target.columns.map((c) => c.name).join(", ")}`);
          }
          const usage: LineageUsage = { endpoint: e, fieldPath: path, hop, index, depth };
          addUsage(hop.at, usage);
          if (hop.field) addUsage(`${hop.at}.${hop.field}`, usage);
        });
      }
    }
  }
  for (const e of entities.values()) {
    for (const c of e.columns ?? []) {
      if (!c.references) continue;
      const [table, col] = c.references.split(".");
      const t = entities.get(table!);
      if (!t?.columns?.some((x) => x.name === col)) throw new ContentError(e.file, `column "${c.name}" references "${c.references}", which does not exist`, "Use table-entity-id.column.");
    }
  }

  function checkExample(file: string, scenario: string, value: unknown, fields: FieldDef[], prefix: string) {
    if (Array.isArray(value)) {
      for (const item of value) checkExample(file, scenario, item, fields, prefix);
      return;
    }
    if (value === null || typeof value !== "object") return;
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      const def = fields.find((x) => x.name === key);
      const path = prefix ? `${prefix}.${key}` : key;
      if (!def) throw new ContentError(file, `scenario "${scenario}" response contains "${path}", which is not declared in response.fields`, "Declare the field (with lineage) or remove it from the example.");
      if (v === null && !def.nullable) throw new ContentError(file, `scenario "${scenario}" response sets "${path}" to null, but the field is not nullable`);
      if (def.fields.length) checkExample(file, scenario, v, def.fields, path);
    }
  }

  // ── Derived lookups ─────────────────────────────────────────────────────
  const testsCovering = (ref: string) => [...tests.values()].filter(({ test }) => test.covers.includes(ref));
  const endpointsReturning = (errorId: string) =>
    [...entities.values()].filter((e) => e.interface && (e.interface.errors.includes(errorId) || e.interface.scenarios.some((s) => s.error === errorId)));
  const relationsSurfacing = (errorId: string) => [...entities.values()].flatMap((e) => e.outgoing.filter((r) => r.failure?.error === errorId));
  const signalsFor = (ref: string) => [...signals.values()].filter(({ signal, owner }) => owner.id === ref || signal.diagnoses.includes(ref));
  const docsFor = (entityId: string) => docs.filter((d) => d.entities.includes(entityId));

  // ── Failure propagation ─────────────────────────────────────────────────
  const capabilityRelation = config.catalog.capabilityRelation;
  function impact(failedId: string): ImpactNode[] {
    const start = entities.get(failedId);
    if (!start) return [];
    const result = new Map<string, ImpactNode>();
    result.set(failedId, { id: failedId, state: "down", path: [failedId], reason: `${start.name} is unavailable.`, assumed: false });
    const queue = [failedId];
    while (queue.length) {
      const id = queue.shift()!;
      const node = result.get(id)!;
      if (node.state === "delayed" || node.state === "contained") continue;
      const entity = entities.get(id)!;
      const edges: { dependent: string; relation: Relation; viaCapability: boolean }[] = [];
      for (const r of entity.incoming) {
        if (r.type === config.catalog.membershipRelation || r.type === capabilityRelation) continue;
        if (r.edge === "none" && !r.failure) continue;
        edges.push({ dependent: r.source, relation: r, viaCapability: false });
      }
      for (const r of entity.outgoing) if (r.type === capabilityRelation) edges.push({ dependent: r.target, relation: r, viaCapability: true });

      for (const { dependent, relation, viaCapability } of edges) {
        let next: ImpactState | null;
        let reason: string;
        let assumed = false;
        const dep = entities.get(dependent)!;
        let contra: EvidenceRecord | undefined;
        if (viaCapability) {
          next = node.state;
          reason = node.state === "down" ? `Relies on ${entity.name}, which is unavailable.` : `Relies on ${entity.name}, which is ${node.state}.`;
        } else {
          const behaviour = relation.failure;
          const declared = behaviour?.onFailure;
          // The latest check that contradicts the design wins: predict what was seen, not what was planned.
          // The latest record about this failure decides: if it contradicts the design, predict what was seen.
          const latest = (catalog.evidence.get(`${dependent}#failure:${id}`) ?? []).filter((r) => r.verdict !== "inconclusive").at(-1);
          contra = latest?.verdict === "contradicts" && latest.observedOnFailure ? latest : undefined;
          const designedMode = declared && declared !== "unknown" ? declared : relation.edge === "async" ? "queue" : "fail";
          const mode = contra?.observedOnFailure ?? designedMode;
          assumed = !contra && (!behaviour || declared === "unknown");
          if (mode === "ignore") continue;
          if (mode === "isolate") next = "contained";
          else if (mode === "queue") next = "delayed";
          else if (mode === "fallback" || mode === "degrade") next = "degraded";
          else next = node.state;
          reason =
            mode === "fail" && node.state === "degraded"
              ? `${entity.name} is degraded: ${node.reason}`
              : declared === "unknown"
                ? `Nobody knows what happens when ${entity.name} fails; assumed to ${mode === "queue" ? "queue" : "fail"}.${behaviour?.behaviour ? ` ${behaviour.behaviour}` : ""}`
                : (behaviour?.behaviour ?? (mode === "queue" ? `Work for ${entity.name} waits until it recovers (assumed).` : `Fails when ${entity.name} fails (assumed: no failure behaviour recorded).`));
        }
        const existing = result.get(dependent);
        if (existing && STATE_RANK[existing.state] >= STATE_RANK[next]) continue;
        const disputed = !viaCapability && contra
          ? { designed: relation.failure?.onFailure ?? "fail", observed: contra.observedOnFailure!, method: contra.method === "experiment" ? "run" : contra.method, on: contra.on, by: contra.by, note: contra.observed ?? "", record: contra.record, experiment: contra.experiment }
          : undefined;
        if (disputed) reason = `Designed to ${VERB[disputed.designed] ?? disputed.designed}, but a ${disputed.method} on ${disputed.on} saw it ${VERB[disputed.observed] ?? disputed.observed}. ${disputed.note}`;
        result.set(dependent, { id: dependent, state: next, path: [...node.path, dependent], relation, reason, assumed, ...(disputed && { disputed }) });
        queue.push(dependent);
      }
    }
    return [...result.values()];
  }

  // ── Evidence and gaps ───────────────────────────────────────────────────
  function evidence(e: Entity, now = new Date()): EvidenceFacts {
    const alerts = e.signals.filter((s) => s.kind === "alert");
    const own = e.verification?.tests ?? [];
    const byStatus: Record<string, number> = {};
    for (const t of own) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
    const endpoints = e.interface ? [e] : e.incoming.filter((r) => r.type === "servedBy").map((r) => entities.get(r.source)!).filter((x) => x.interface);
    let scenarios = 0;
    let covered = 0;
    let fields = 0;
    let withLineage = 0;
    for (const ep of endpoints) {
      for (const s of ep.interface!.scenarios) {
        scenarios++;
        if (testsCovering(`${ep.id}#${s.id}`).length) covered++;
      }
      for (const { field } of walkFields(ep.interface!.response.fields)) {
        if (field.fields.length) continue;
        fields++;
        if (field.lineage.length) withLineage++;
      }
    }
    const deps = e.outgoing.filter((r) => r.edge === "sync" || r.edge === "data");
    return {
      alerts: alerts.length,
      alertsWithRunbook: alerts.filter((a) => a.runbook).length,
      signals: e.signals.length,
      tests: own.length,
      testsByStatus: byStatus,
      scenarios,
      scenariosCovered: covered,
      fields,
      fieldsWithLineage: withLineage,
      dependencies: deps.length,
      dependenciesWithBehaviour: deps.filter((r) => r.failure).length,
      decisions: docsFor(e.id).filter((d) => d.kind === "decision").map((d) => ({ title: d.title, url: d.url })),
      daysSinceVerified: e.lastVerified ? daysBetween(now, new Date(e.lastVerified)) : undefined,
    };
  }

  const importInputs = new Map(catalog.imports.map((i) => [i.id, i.inputs.length === 1 ? i.inputs[0]! : i.inputs[0]!.replace(/\/[^/]+$/, "/")]));

  function gaps(now = new Date()): Gap[] {
    const out: Gap[] = [];
    const subject = (e: Entity) => ({ name: e.name, url: e.url, icon: e.typeConfig.icon, type: e.typeConfig.label, id: e.id, owner: e.owner });
    const operational = (e: Entity) => ["service", "gateway", "worker"].includes(e.typeConfig.diagramKind ?? "");
    for (const e of entities.values()) {
      if (!e.owner) out.push({ id: `${e.id}:owner`, severity: "high", category: "ownership", subject: subject(e), message: "No owner. Nobody is accountable for keeping this accurate.", file: e.file, line: e.lines._start, fix: "owner: <team name>" });
      if (operational(e)) {
        if (!e.purpose) out.push({ id: `${e.id}:purpose`, severity: "low", category: "documentation", subject: subject(e), message: "No purpose statement. Readers cannot tell why it exists.", file: e.file, line: e.lines.summary ?? e.lines._start, fix: "purpose: <why this exists, in one or two sentences>" });
        if (!e.signals.length) out.push({ id: `${e.id}:signals`, severity: "medium", category: "observability", subject: subject(e), message: "No dashboards, logs or alerts recorded. An on-call engineer would not know where to look.", file: e.file, line: e.lines._start, fix: "signals:\n  - { id: <id>, kind: dashboard, title: <title>, where: <navigation path> }" });
        if (!e.documentedIn.length) out.push({ id: `${e.id}:docs`, severity: "low", category: "documentation", subject: subject(e), message: "Not referenced by any document.", file: e.file, line: e.lines._start });
        for (const r of e.outgoing) {
          if ((r.edge === "sync" || r.edge === "data") && !r.failure) {
            const t = entities.get(r.target)!;
            out.push({
              id: `${e.id}:failure:${r.target}`,
              severity: "medium",
              category: "behaviour",
              subject: subject(e),
              message: `What happens when ${t.name} fails is not recorded. Impact analysis assumes ${e.name} fails too.`,
              file: e.file,
              line: e.lines.relations,
              fix: `failure: { onFailure: fail | fallback | degrade, timeoutMs: <ms>, behaviour: "<what ${e.name} does>" }`,
            });
          }
        }
      }
      for (const s of e.signals) {
        if (s.kind === "alert" && !s.runbook) {
          // An imported alert is fixed in its rule file, not in the catalog.
          const origin = e.provenance.derived.get(`signals[${s.id}].kind`);
          const rules = origin ? importInputs.get(origin.source) : undefined;
          out.push({ id: `${e.id}:runbook:${s.id}`, severity: s.severity === "page" ? "high" : "medium", category: "observability", subject: subject(e), message: `Alert "${s.title}" has no runbook. Whoever is paged starts from nothing.`, file: rules ?? e.file, line: rules ? undefined : e.lines.signals, fix: rules ? "annotations:\n  runbook_url: <docs URL of the runbook>" : `runbook: doc:operations/runbooks/<slug>` });
        }
      }
      if (e.interface) {
        for (const { path, field } of walkFields(e.interface.response.fields)) {
          if (!field.fields.length && !field.lineage.length) out.push({ id: `${e.id}:lineage:${path}`, severity: "low", category: "lineage", subject: subject(e), message: `Response field ${path} has no recorded origin.`, file: e.file, line: e.lines.interface, fix: "lineage:\n  - { at: <entity>, field: <column or field>, op: read }" });
        }
      }
      for (const t of e.verification?.tests ?? []) {
        if (t.status === "flaky" || t.status === "failing") out.push({ id: `${e.id}:status:${t.id}`, severity: t.status === "failing" ? "high" : "medium", category: "verification", subject: subject(e), message: `Test "${t.name}" is ${t.status}.`, file: e.file, line: e.lines.verification });
      }
      for (const g of e.verification?.gaps ?? []) out.push({ id: `${e.id}:declared:${g.text.slice(0, 24)}`, severity: g.severity, category: "verification", subject: subject(e), message: g.text, file: e.file, line: e.lines.verification });
      if (e.lastVerified) {
        const age = daysBetween(now, new Date(e.lastVerified));
        if (age > config.verifyAfterDays) out.push({ id: `${e.id}:stale`, severity: "medium", category: "freshness", subject: subject(e), message: `Last verified ${age} days ago (policy: ${config.verifyAfterDays}).`, file: e.file, line: e.lines.lastVerified, fix: `lastVerified: ${now.toISOString().slice(0, 10)}` });
      } else if (operational(e)) {
        out.push({ id: `${e.id}:unverified`, severity: "low", category: "freshness", subject: subject(e), message: "Never verified.", file: e.file, line: e.lines._start, fix: `lastVerified: ${now.toISOString().slice(0, 10)}` });
      }
    }
    for (const d of docs) {
      if (!d.lastVerified) continue;
      const age = daysBetween(now, new Date(d.lastVerified));
      if (age > d.verifyEvery) out.push({ id: `${d.slug}:stale`, severity: "medium", category: "freshness", subject: { name: d.title, url: d.url, icon: "file", type: "Document", id: d.slug, owner: d.owner }, message: `Last verified ${age} days ago (policy: ${d.verifyEvery}).`, file: d.file, line: 1, fix: `lastVerified: ${now.toISOString().slice(0, 10)}` });
    }
    const order: Record<GapSeverity, number> = { high: 0, medium: 1, low: 2 };
    return out.sort((a, b) => order[a.severity] - order[b.severity] || a.subject.name.localeCompare(b.subject.name));
  }

  return { brokenLineage, tests, signals, lineageUsages, resolve, testsCovering, endpointsReturning, relationsSurfacing, signalsFor, impact, gaps, evidence, docsFor };
}
