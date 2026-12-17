import { walkFields } from "../content/graph";
import type { Source } from "../content/source";

/**
 * The compiled model as plain JSON: what `graph.json` publishes and what
 * `strata impact` compares. Every collection is keyed or sorted, so two exports
 * of the same knowledge are byte-identical however the YAML was formatted.
 */

export interface ModelJson {
  format: "strata-model";
  version: 1;
  site: string;
  asOf: string;
  entities: Record<string, EntityJson>;
  docs: DocJson[];
}

export interface DocJson {
  slug: string;
  title: string;
  url: string;
  kind: string;
  entities: string[];
}

export interface RelationJson {
  type: string;
  target: string;
  onFailure?: string;
  timeoutMs?: number;
  error?: string;
}

export interface FieldJson {
  path: string;
  type: string;
  nullable: boolean;
  /** "entity.field" for every hop, closest first. */
  lineage: string[];
}

export interface EntityJson {
  id: string;
  type: string;
  name: string;
  url: string;
  owner?: string;
  tier?: string;
  file: string;
  relations: RelationJson[];
  interface?: {
    method?: string;
    path: string;
    params: { name: string; in: string; type: string; required: boolean; values?: string[] }[];
    fields: FieldJson[];
    scenarios: { id: string; label: string; status: number; error?: string; failureOf?: string }[];
    errors: string[];
    rules: { id: string; text: string }[];
  };
  columns?: { name: string; type: string; nullable: boolean; key?: string; references?: string }[];
  signals: { id: string; kind: string; title: string; runbook?: string; diagnoses: string[] }[];
  tests: { id: string; name: string; kind: string; status: string; covers: string[]; asserts: string[]; injects: string[] }[];
  /** For operational entities: what fails, degrades or is delayed when this entity fails. */
  failureImpact?: { id: string; state: string; assumed: boolean }[];
  /** The version that runs now (fields.version), which evidence is compared against. */
  version?: string;
  /** Declared claims with what the evidence says, including records about earlier wordings. */
  claims?: ClaimJson[];
}

export interface ClaimJson {
  id: string;
  kind: string;
  text: string;
  state: string;
  evidence: { record: string; verdict: string; on: string; version?: string; environment?: string; synthetic: boolean }[];
}

const byKey = <T>(xs: T[], key: (x: T) => string) => [...xs].sort((a, b) => key(a).localeCompare(key(b)));

export function exportModel(source: Source): ModelJson {
  const entities: Record<string, EntityJson> = {};
  const ids = [...source.catalog.entities.keys()].sort();
  for (const id of ids) {
    const e = source.catalog.entities.get(id)!;
    const api = e.interface;
    const operational = ["service", "gateway", "worker", "database", "cache", "topic", "external", "client"].includes(e.typeConfig.diagramKind ?? "");
    entities[id] = {
      id,
      type: e.type,
      name: e.name,
      url: e.url,
      owner: e.owner,
      tier: typeof e.fields.tier === "string" ? e.fields.tier : undefined,
      file: e.file,
      relations: byKey(
        e.outgoing.map((r) => ({ type: r.type, target: r.target, onFailure: r.failure?.onFailure, timeoutMs: r.failure?.timeoutMs, error: r.failure?.error })),
        (r) => `${r.type}:${r.target}`,
      ),
      interface: api && {
        method: api.method,
        path: api.path,
        params: byKey(
          api.params.map((p) => ({ name: p.name, in: p.in, type: p.type, required: !!p.required, values: p.values })),
          (p) => `${p.in}:${p.name}`,
        ),
        fields: byKey(
          walkFields(api.response.fields).map(({ path, field }) => ({ path, type: field.type, nullable: !!field.nullable, lineage: field.lineage.map((h) => (h.field ? `${h.at}.${h.field}` : h.at)) })),
          (f) => f.path,
        ),
        scenarios: byKey(
          api.scenarios.map((s) => ({ id: s.id, label: s.label, status: s.status, error: s.error, failureOf: s.failureOf })),
          (s) => s.id,
        ),
        errors: [...api.errors].sort(),
        rules: byKey(api.rules.map((r) => ({ id: r.id, text: r.text })), (r) => r.id),
      },
      columns: e.columns && byKey(e.columns.map((c) => ({ name: c.name, type: c.type, nullable: !!c.nullable, key: c.key, references: c.references })), (c) => c.name),
      signals: byKey(e.signals.map((s) => ({ id: s.id, kind: s.kind, title: s.title, runbook: s.runbook, diagnoses: [...s.diagnoses].sort() })), (s) => s.id),
      tests: byKey(
        (e.verification?.tests ?? []).map((t) => ({ id: t.id, name: t.name, kind: t.kind, status: t.status, covers: [...t.covers].sort(), asserts: [...t.asserts].sort(), injects: [...t.injects].sort() })),
        (t) => t.id,
      ),
      failureImpact: operational && e.incoming.length ? byKey(source.graph.impact(id).filter((n) => n.id !== id).map((n) => ({ id: n.id, state: n.state, assumed: n.assumed })), (n) => n.id) : undefined,
      version: typeof e.fields.version === "string" ? e.fields.version : undefined,
      claims: e.claims.length
        ? byKey(
            source.knowledge.claims(e).map((c) => ({
              id: c.id,
              kind: c.kind,
              text: c.text,
              state: c.state,
              evidence: [...c.earlier, ...c.current].map((r) => ({ record: r.record ?? `${r.method}:${r.on}`, verdict: r.verdict, on: r.on, version: r.version, environment: r.environment, synthetic: r.synthetic })),
            })),
            (c) => c.id,
          )
        : undefined,
    };
  }
  return {
    format: "strata-model",
    version: 1,
    site: source.project.config.name,
    asOf: source.asOf.toISOString().slice(0, 10),
    entities: JSON.parse(JSON.stringify(entities)) as Record<string, EntityJson>,
    docs: byKey(
      source.docs.map((d) => ({ slug: d.slug.join("/"), title: d.frontmatter.title, url: d.url, kind: d.frontmatter.kind, entities: [...d.frontmatter.entities].sort() })),
      (d) => d.slug,
    ),
  };
}
