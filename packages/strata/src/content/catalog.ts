import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isMap, isScalar, isSeq, LineCounter, parseDocument } from "yaml";
import { z } from "zod";
import type { EntityTypeConfig, SiteConfig } from "../config/schema";
import { ContentError, formatZodIssues } from "./errors";
import {
  anatomySchema, assessmentSchema, attestationSchema, cacheKeySchema, claimSchema, columnSchema, unknownSchema, developSchema, errorFacetSchema, experimentSchema,
  type FailureBehaviour, failureSchema, interfaceSchema, type Run, runSchema, signalSchema, verificationSchema,
} from "./facets";
import { collectEvidence, type EvidenceRecord } from "./evidence";
import { readContentFile, toRel, walk } from "./fs";
import { type Drift, type ImportOrigin, mergeEntity, type Override, type Raw } from "./merge";

export const entitySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "ids are lowercase kebab-case"),
    type: z.string(),
    name: z.string(),
    summary: z.string().default(""),
    owner: z.string().optional(),
    lifecycle: z.enum(["production", "beta", "experimental", "deprecated", "retired"]).optional(),
    tags: z.array(z.string()).default([]),
    /** Why this exists, in a sentence or two. */
    purpose: z.string().optional(),
    responsibilities: z.array(z.string()).default([]),
    nonGoals: z.array(z.string()).default([]),
    lastVerified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").optional(),
    fields: z.record(z.string(), z.union([z.string(), z.number(), z.array(z.string())])).default({}),
    relations: z
      .array(
        z
          .object({
            type: z.string(),
            target: z.string(),
            label: z.string().max(32).optional(),
            note: z.string().optional(),
            failure: failureSchema.optional(),
          })
          .strict(),
      )
      .default([]),
    links: z.array(z.object({ label: z.string(), href: z.string() }).strict()).default([]),
    interface: interfaceSchema.optional(),
    columns: z.array(columnSchema).optional(),
    signals: z.array(signalSchema).default([]),
    error: errorFacetSchema.optional(),
    develop: developSchema.optional(),
    verification: verificationSchema.optional(),
    assessment: assessmentSchema.optional(),
    /** Independent confirmations of facts on this entity. */
    attestations: z.array(attestationSchema).default([]),
    /** Things someone looked into and nobody knows. Different from simply missing. */
    unknowns: z.array(unknownSchema).default([]),
    /** Implementation boundaries inside the component. */
    anatomy: anatomySchema.optional(),
    /** For caches: the keys it holds and who reads and writes them. */
    keys: z.array(cacheKeySchema).default([]),
    /** Checkable statements people rely on. */
    claims: z.array(claimSchema).default([]),
    /** For experiment entities. */
    experiment: experimentSchema.optional(),
  })
  .strict();

export type EntityInput = z.output<typeof entitySchema>;

export interface Relation {
  type: string;
  label: string;
  source: string;
  target: string;
  /** Short edge label for diagrams, e.g. "gRPC". */
  edgeLabel?: string;
  note?: string;
  failure?: FailureBehaviour;
  /** Topology edge kind of the relation type. */
  edge: "sync" | "async" | "data" | "none";
}

/** Where an entity's knowledge came from. */
export interface EntityProvenance {
  /** The file a person maintains for this entity, if any. */
  authoredFile?: string;
  /** Import sources that contributed to this entity. */
  imports: ImportOrigin[];
  /** Leaf paths that came from an import. */
  derived: Map<string, ImportOrigin>;
  /** Leaf paths a person wrote. */
  declared: Set<string>;
  overrides: Override[];
  drift: Drift[];
}

export interface Entity extends EntityInput {
  /** The authored file, or where one would go if a person annotates this entity. */
  file: string;
  provenance: EntityProvenance;
  url: string;
  typeConfig: EntityTypeConfig;
  outgoing: Relation[];
  incoming: Relation[];
  /** Documents that declare this entity in their frontmatter. Filled in by the source. */
  documentedIn: { title: string; url: string; kind: string }[];
  /** 1-based line of each top-level key in the source file, for precise edit links. */
  lines: Record<string, number>;
  /** For experiments: recorded runs, oldest first. */
  runs: (Run & { file: string })[];
}

export interface CatalogOrphan {
  file: string;
  line?: number;
  entityId: string;
  path: string;
  what: string;
}

export interface ImportSourceInfo {
  id: string;
  importer: string;
  file: string;
  inputs: string[];
  /** Date the source's content last changed, from strata.lock. */
  asOf?: string;
  /** The source files changed after the last import: the model is behind its sources. */
  stale: boolean;
}

export interface Catalog {
  entities: Map<string, Entity>;
  /** Authored annotations whose imported subject no longer exists. */
  orphans: CatalogOrphan[];
  /** Import sources present in the catalog. */
  imports: ImportSourceInfo[];
  types: EntityTypeConfig[];
  byType(type: string): Entity[];
  /** Attestations and experiment runs, keyed "entity#claim", oldest first. */
  evidence: Map<string, EvidenceRecord[]>;
}

function validateFields(entity: EntityInput, type: EntityTypeConfig, file: string) {
  for (const field of type.fields) {
    const value = entity.fields[field.key];
    if (value === undefined) {
      if (field.required) throw new ContentError(file, `entity "${entity.id}" is missing required field "${field.key}" for type "${type.id}"`);
      continue;
    }
    if (field.kind === "enum" && field.options && !field.options.includes(String(value))) {
      throw new ContentError(file, `field "${field.key}" must be one of ${field.options.join(", ")}; received "${value}"`);
    }
    if (field.kind === "number" && typeof value !== "number") {
      throw new ContentError(file, `field "${field.key}" must be a number`);
    }
  }
  const known = new Set(type.fields.map((f) => f.key));
  for (const key of Object.keys(entity.fields)) {
    if (!known.has(key)) {
      throw new ContentError(file, `field "${key}" is not defined for entity type "${type.id}"`, `Declare it in strata.config under catalog.entityTypes, or remove it. Known fields: ${[...known].join(", ") || "(none)"}`);
    }
  }
}

export const GENERATED_DIR = path.join("catalog", ".imported");
export const LOCK_FILE = "strata.lock";

export interface LockEntry {
  importer: string;
  inputs: string[];
  inputDigest: string;
  outputDigest: string;
  importerVersion: number;
  asOf: string;
}

export interface LockFile {
  version: 1;
  sources: Record<string, LockEntry>;
}

export function sha256(text: string) {
  return `sha256:${createHash("sha256").update(text).digest("hex")}`;
}

export function readLock(projectRoot: string): LockFile | undefined {
  const file = path.join(projectRoot, LOCK_FILE);
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as LockFile;
  } catch {
    throw new ContentError(LOCK_FILE, "is not valid JSON", "Re-run `strata import` to regenerate it.");
  }
}

interface ParsedFile {
  file: string;
  items: unknown[];
  keyLines(i: number): Record<string, number>;
}

function parseYamlFile(contentRoot: string, abs: string): ParsedFile & { doc: unknown } {
  const file = toRel(contentRoot, abs);
  const text = readContentFile(contentRoot, abs);
  const counter = new LineCounter();
  const doc = parseDocument(text, { lineCounter: counter, prettyErrors: true });
  if (doc.errors.length) {
    const err = doc.errors[0]!;
    const line = err.linePos?.[0]?.line;
    throw new ContentError(file, `not valid YAML${line ? ` at line ${line}` : ""}: ${err.message.split("\n")[0]}`);
  }
  const raw: unknown = doc.toJS();
  const items = Array.isArray(raw) ? raw : [raw];
  const nodes = isSeq(doc.contents) ? doc.contents.items : [doc.contents];
  const keyLines = (i: number): Record<string, number> => {
    const node = nodes[i];
    const out: Record<string, number> = {};
    if (isMap(node)) {
      for (const pair of node.items) {
        if (isScalar(pair.key) && pair.key.range) out[String(pair.key.value)] = counter.linePos(pair.key.range[0]).line;
      }
      if (node.range) out._start = counter.linePos(node.range[0]).line;
    }
    return out;
  };
  return { file, items, keyLines, doc: raw };
}

const generatedHeaderSchema = z
  .object({
    source: z.string(),
    importer: z.string(),
    inputs: z.array(z.string()).default([]),
    entities: z.array(z.record(z.string(), z.unknown())).default([]),
  })
  .strict();

/** Reads generated files and checks each against strata.lock, so a hand edit cannot pass silently. */
function loadGenerated(contentRoot: string, projectRoot: string) {
  const dir = path.join(contentRoot, GENERATED_DIR);
  const fragments = new Map<string, { value: Raw; origin: ImportOrigin }[]>();
  const imports: ImportSourceInfo[] = [];
  if (!fs.existsSync(dir)) return { fragments, imports };
  const lock = readLock(projectRoot);
  const files = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort();
  for (const name of files) {
    const abs = path.join(dir, name);
    const file = toRel(contentRoot, abs);
    const text = readContentFile(contentRoot, abs);
    const parsed = parseYamlFile(contentRoot, abs);
    const header = generatedHeaderSchema.safeParse(parsed.doc);
    if (!header.success) throw new ContentError(file, `is not a valid generated file\n${formatZodIssues(header.error.issues)}`, "Generated files are written by `strata import`. Do not edit them.");
    const entry = lock?.sources[header.data.source];
    if (!entry) throw new ContentError(file, `source "${header.data.source}" is not in ${LOCK_FILE}`, "Run `strata import` to regenerate generated files and the lock file together.");
    if (entry.outputDigest !== sha256(text)) {
      throw new ContentError(file, "was changed by hand: it no longer matches strata.lock", "Generated files are overwritten on every import. Put your change in an authored file with the same entity id, then run `strata import`.");
    }
    const origin: ImportOrigin = { source: header.data.source, importer: header.data.importer, file };
    // Cheap staleness check: have the inputs changed since they were imported?
    const current = header.data.inputs.map((i) => {
      const p = path.join(projectRoot, i);
      return `${i}\0${fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""}`;
    });
    const stale = sha256(current.join("\0")) !== entry.inputDigest;
    imports.push({ id: header.data.source, importer: header.data.importer, file, inputs: header.data.inputs, asOf: entry.asOf, stale });
    for (const value of header.data.entities) {
      const id = String(value.id ?? "");
      if (!id) throw new ContentError(file, "contains an entity without an id");
      const list = fragments.get(id) ?? [];
      list.push({ value: value as Raw, origin });
      fragments.set(id, list);
    }
  }
  return { fragments, imports };
}

export function loadCatalog(contentRoot: string, config: SiteConfig, basePath = "", projectRoot = path.dirname(contentRoot)): Catalog {
  const types = config.catalog.entityTypes;
  const typeById = new Map(types.map((t) => [t.id, t]));
  const relationTypes = config.catalog.relationTypes;
  const entities = new Map<string, Entity>();
  const orphans: CatalogOrphan[] = [];

  const { fragments, imports } = loadGenerated(contentRoot, projectRoot);

  // Authored entities, keyed by id. Generated files live in a dot folder that walk() skips.
  const authored = new Map<string, { raw: Raw; file: string; lines: Record<string, number>; index: number; count: number }>();
  for (const abs of walk(path.join(contentRoot, "catalog"), (f) => /\.ya?ml$/.test(f))) {
    const parsed = parseYamlFile(contentRoot, abs);
    parsed.items.forEach((item, i) => {
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        throw new ContentError(parsed.file, `invalid entity${parsed.items.length > 1 ? ` at index ${i}` : ""}: expected a mapping`);
      }
      const raw = item as Raw;
      const id = String(raw.id ?? "");
      if (!id) throw new ContentError(parsed.file, `invalid entity${parsed.items.length > 1 ? ` at index ${i}` : ""}\n  id: Required`);
      if (authored.has(id)) throw new ContentError(parsed.file, `duplicate entity id "${id}" (also defined in ${authored.get(id)!.file})`);
      authored.set(id, { raw, file: parsed.file, lines: parsed.keyLines(i), index: i, count: parsed.items.length });
    });
  }

  const typeDir = (type: string) => (typeById.get(type)?.plural ?? `${type}s`).toLowerCase().replace(/[^a-z0-9]+/g, "-");

  for (const id of new Set([...fragments.keys(), ...authored.keys()])) {
    const imported = fragments.get(id) ?? [];
    const own = authored.get(id);
    if (own && !imported.length && own.raw.type === undefined && own.raw.name === undefined) {
      // An annotation whose imported subject is gone (or was never there).
      orphans.push({ file: own.file, line: own.lines._start, entityId: id, path: "", what: `entity "${id}"` });
      continue;
    }
    const merged = mergeEntity(imported, own?.raw);
    if (!own && merged.value.type === undefined) {
      // Imported facts (alerts, tests, owners) for an id no entity has.
      orphans.push({ file: imported[0]!.origin.file, entityId: id, path: "", what: `imported facts for "${id}", which no catalog entity has` });
      continue;
    }
    const file = own?.file ?? imported[0]!.origin.file;
    const result = entitySchema.safeParse(merged.value);
    if (!result.success) {
      throw new ContentError(file, `invalid entity${own && own.count > 1 ? ` at index ${own.index}` : ""}${imported.length ? ` "${id}" (after merging imports)` : ""}\n${formatZodIssues(result.error.issues)}`);
    }
    const input = result.data;
    const typeConfig = typeById.get(input.type);
    if (!typeConfig) {
      throw new ContentError(file, `entity "${input.id}" has unknown type "${input.type}"`, `Configured types: ${types.map((t) => t.id).join(", ")}`);
    }
    validateFields(input, typeConfig, file);
    for (const o of merged.orphans) orphans.push({ file: own!.file, line: own!.lines.interface ?? own!.lines[o.path.split(/[.[]/)[0]!] ?? own!.lines._start, entityId: id, path: o.path, what: o.what });
    const origins = [...new Map(imported.map((f) => [f.origin.source, f.origin])).values()];
    entities.set(input.id, {
      ...input,
      file: own?.file ?? `content/catalog/${typeDir(input.type)}/${input.id}.yaml`,
      provenance: { authoredFile: own?.file, imports: origins, derived: merged.derived, declared: merged.declared, overrides: merged.overrides, drift: merged.drift },
      url: `${basePath}/catalog/${input.type}/${input.id}/`,
      typeConfig,
      outgoing: [],
      incoming: [],
      documentedIn: [],
      lines: own?.lines ?? {},
      runs: [],
    });
  }

  // Recorded runs: content/evidence/<experiment>/<run>.json, append-only.
  const evidenceDir = path.join(contentRoot, "evidence");
  for (const abs of walk(evidenceDir, (f) => f.endsWith(".json"))) {
    const file = toRel(contentRoot, abs);
    let json: unknown;
    try {
      json = JSON.parse(readContentFile(contentRoot, abs));
    } catch (e) {
      throw new ContentError(file, `is not valid JSON: ${(e as Error).message}`);
    }
    const parsed = runSchema.safeParse(json);
    if (!parsed.success) throw new ContentError(file, `invalid run record\n${formatZodIssues(parsed.error.issues)}`);
    const run = parsed.data;
    const exp = entities.get(run.experiment);
    if (!exp?.experiment) throw new ContentError(file, `run "${run.id}" belongs to experiment "${run.experiment}", which is not an experiment in the catalog`);
    if (path.basename(path.dirname(abs)) !== run.experiment) throw new ContentError(file, `run files live in content/evidence/${run.experiment}/`);
    if (exp.runs.some((x) => x.id === run.id)) throw new ContentError(file, `duplicate run id "${run.id}" in experiment "${run.experiment}"`);
    exp.runs.push({ ...run, file });
  }
  for (const e of entities.values()) e.runs.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  for (const entity of entities.values()) {
    for (const rel of entity.relations) {
      const relType = relationTypes[rel.type];
      if (!relType) {
        throw new ContentError(entity.file, `relation type "${rel.type}" is not configured`, `Configured relation types: ${Object.keys(relationTypes).join(", ")}`);
      }
      const target = entities.get(rel.target);
      if (!target) {
        throw new ContentError(entity.file, `entity "${entity.id}" relates to "${rel.target}", which does not exist in the catalog`);
      }
      const relation: Relation = {
        type: rel.type,
        label: relType.label,
        source: entity.id,
        target: rel.target,
        edgeLabel: rel.label,
        note: rel.note,
        failure: rel.failure,
        edge: relType.edge,
      };
      entity.outgoing.push(relation);
      target.incoming.push({ ...relation, label: relType.inverse });
    }
  }

  return {
    entities,
    orphans,
    imports,
    types,
    evidence: collectEvidence(entities),
    byType: (type) => [...entities.values()].filter((e) => e.type === type).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
