import path from "node:path";
import { isMap, isScalar, isSeq, LineCounter, parseDocument } from "yaml";
import { z } from "zod";
import type { EntityTypeConfig, SiteConfig } from "../config/schema";
import { ContentError, formatZodIssues } from "./errors";
import {
  assessmentSchema, columnSchema, developSchema, errorFacetSchema, type FailureBehaviour, failureSchema, interfaceSchema,
  signalSchema, verificationSchema,
} from "./facets";
import { readContentFile, toRel, walk } from "./fs";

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

export interface Entity extends EntityInput {
  file: string;
  url: string;
  typeConfig: EntityTypeConfig;
  outgoing: Relation[];
  incoming: Relation[];
  /** Documents that declare this entity in their frontmatter. Filled in by the source. */
  documentedIn: { title: string; url: string; kind: string }[];
  /** 1-based line of each top-level key in the source file, for precise edit links. */
  lines: Record<string, number>;
}

export interface Catalog {
  entities: Map<string, Entity>;
  types: EntityTypeConfig[];
  byType(type: string): Entity[];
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

export function loadCatalog(contentRoot: string, config: SiteConfig, basePath = ""): Catalog {
  const types = config.catalog.entityTypes;
  const typeById = new Map(types.map((t) => [t.id, t]));
  const relationTypes = config.catalog.relationTypes;
  const entities = new Map<string, Entity>();

  const files = walk(path.join(contentRoot, "catalog"), (f) => /\.ya?ml$/.test(f));
  for (const abs of files) {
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
    items.forEach((item, i) => {
      const result = entitySchema.safeParse(item);
      if (!result.success) {
        throw new ContentError(file, `invalid entity${items.length > 1 ? ` at index ${i}` : ""}\n${formatZodIssues(result.error.issues)}`);
      }
      const input = result.data;
      const typeConfig = typeById.get(input.type);
      if (!typeConfig) {
        throw new ContentError(file, `entity "${input.id}" has unknown type "${input.type}"`, `Configured types: ${types.map((t) => t.id).join(", ")}`);
      }
      if (entities.has(input.id)) {
        throw new ContentError(file, `duplicate entity id "${input.id}" (also defined in ${entities.get(input.id)!.file})`);
      }
      validateFields(input, typeConfig, file);
      entities.set(input.id, {
        ...input,
        file,
        url: `${basePath}/catalog/${input.type}/${input.id}/`,
        typeConfig,
        outgoing: [],
        incoming: [],
        documentedIn: [],
        lines: keyLines(i),
      });
    });
  }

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
    types,
    byType: (type) => [...entities.values()].filter((e) => e.type === type).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
