import { z } from "zod";

/**
 * Site configuration contract. Everything an adopting team customizes lives
 * here or in their content directory, never in framework source.
 */

const hexOrOklch = z
  .string()
  .regex(/^(#[0-9a-fA-F]{6}|oklch\([^)]+\))$/, "Use a 6-digit hex color or an oklch() value");

export const navLinkSchema = z.object({
  label: z.string().min(1),
  href: z.string().min(1),
  external: z.boolean().optional(),
});

export const relationTypeSchema = z.object({
  /** Verb used from the source entity, e.g. "depends on". */
  label: z.string(),
  /** Verb used from the target entity, e.g. "depended on by". */
  inverse: z.string(),
  /**
   * How the relation appears in topology diagrams derived from the catalog.
   * Arrows always point from the dependent entity to its dependency.
   */
  edge: z.enum(["sync", "async", "data", "none"]).default("none"),
});

export const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(["text", "url", "code", "enum", "number", "list"]).default("text"),
  options: z.array(z.string()).optional(),
  required: z.boolean().default(false),
});

export const entityTypeSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  label: z.string(),
  plural: z.string(),
  /** Lucide icon name rendered for this entity type. */
  icon: z.string().default("box"),
  description: z.string().optional(),
  /** Shape used when entities of this type appear in topology diagrams. */
  diagramKind: z
    .enum(["client", "gateway", "service", "worker", "database", "cache", "queue", "topic", "external", "storage"])
    .optional(),
  /** Whether entities of this type appear in catalog-derived topologies. */
  inTopology: z.boolean().default(true),
  fields: z.array(fieldSchema).default([]),
});

const sourceId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "source ids are lowercase kebab-case");
const pathOrPaths = z.union([z.string(), z.array(z.string()).min(1)]);
const strMap = z.record(z.string(), z.string());

export const importSourceSchema = z.discriminatedUnion("importer", [
  z.object({
    id: sourceId,
    importer: z.literal("openapi"),
    path: z.string(),
    options: z
      .object({
        system: z.string().optional(),
        servedBy: z.string().optional(),
        servedByTag: strMap.optional(),
        match: strMap.optional(),
        auth: z.record(z.string(), z.enum(["none", "session", "service"])).optional(),
        endpointType: z.string().optional(),
        errorType: z.string().optional(),
      })
      .strict()
      .default({}),
  }).strict(),
  z.object({
    id: sourceId,
    importer: z.literal("postgres"),
    /** A migrations directory (applied in file-name order), or SQL files. */
    path: pathOrPaths,
    options: z
      .object({ database: z.string().optional(), tableType: z.string().optional(), match: strMap.optional(), exclude: z.array(z.string()).optional() })
      .strict()
      .default({}),
  }).strict(),
  z.object({
    id: sourceId,
    importer: z.literal("prometheus"),
    path: pathOrPaths,
    options: z
      .object({
        entityLabel: z.string().optional(),
        match: strMap.optional(),
        severity: z.record(z.string(), z.enum(["page", "ticket", "info"])).optional(),
        docsBaseUrl: z.string().optional(),
      })
      .strict()
      .default({}),
  }).strict(),
  z.object({
    id: sourceId,
    importer: z.literal("junit"),
    /** The latest report first; earlier reports after it provide history. */
    path: pathOrPaths,
    options: z
      .object({
        suites: strMap.optional(),
        kind: z.enum(["unit", "contract", "integration", "e2e", "load", "chaos", "synthetic"]).optional(),
        runs: z.enum(["every-change", "nightly", "pre-release", "manual", "continuous"]).optional(),
      })
      .strict()
      .default({}),
  }).strict(),
  z.object({
    id: sourceId,
    importer: z.literal("codeowners"),
    path: z.string(),
    options: z.object({ entities: strMap, teams: strMap.optional() }).strict(),
  }).strict(),
]);

export type ImportSourceConfig = z.output<typeof importSourceSchema>;

export const siteConfigSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  /** Relative to the consumer's public directory. Optional; falls back to a wordmark. */
  logo: z
    .object({ light: z.string(), dark: z.string().optional(), alt: z.string().optional() })
    .optional(),
  theme: z
    .object({
      accent: hexOrOklch.default("oklch(0.62 0.15 255)"),
      defaultMode: z.enum(["dark", "light", "system"]).default("system"),
    })
    .default({ accent: "oklch(0.62 0.15 255)", defaultMode: "system" }),
  /** Header links shown next to search. */
  links: z.array(navLinkSchema).default([]),
  /** Content root relative to the project directory. */
  contentDir: z.string().default("content"),
  /** Repository URL used to build "Edit this page" links. Optional. */
  editUrl: z.string().url().optional(),
  /** Where the built site is published, used to link from `strata impact` comments. */
  siteUrl: z.string().url().optional(),
  features: z
    .object({
      catalog: z.boolean().default(true),
      simulations: z.boolean().default(true),
      studio: z.boolean().default(true),
      glossary: z.boolean().default(true),
    })
    .default({ catalog: true, simulations: true, studio: true, glossary: true }),
  catalog: z
    .object({
      entityTypes: z.array(entityTypeSchema).default([]),
      relationTypes: z.record(z.string(), relationTypeSchema).default({}),
      /** Relation type that expresses membership of a system, used by <ServiceTopology system="…">. */
      membershipRelation: z.string().default("partOf"),
      /** Relation from a service or endpoint to the business capability it supports. */
      capabilityRelation: z.string().default("supports"),
      /** Entity type used for business capabilities, if any. */
      capabilityType: z.string().default("capability"),
    })
    .default({ entityTypes: [], relationTypes: {}, membershipRelation: "partOf", capabilityRelation: "supports", capabilityType: "capability" }),
  /** Maturity rubric used by assessment facets. */
  assessment: z
    .object({
      criteria: z
        .array(
          z.object({
            id: z.string(),
            label: z.string(),
            description: z.string(),
            /** What each level 0–3 means for this criterion. */
            levels: z.tuple([z.string(), z.string(), z.string(), z.string()]),
          }),
        )
        .default([]),
    })
    .default({ criteria: [] }),
  /**
   * Engineering artifacts to import with `strata import`. Paths are relative to
   * the project directory. Imported facts go to generated files; people's files
   * are never touched.
   */
  imports: z.array(importSourceSchema).default([]),
  /** Test results and drills older than this many days no longer count as current evidence. */
  evidenceMaxAgeDays: z.number().int().positive().default(14),
  /**
   * The date knowledge is judged against (freshness, evidence age). Defaults to
   * the build date. Set it to make a build reproducible, as the demo handbook does.
   */
  /** Experiment runs older than this many days stop counting as current support for a claim. */
  experimentMaxAgeDays: z.number().int().positive().default(90),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").optional(),
  /** Knowledge older than this many days is flagged as needing verification. */
  verifyAfterDays: z.number().int().positive().default(180),
  search: z
    .object({
      /** Extra terms that should be treated as one token, e.g. product identifiers. */
      synonyms: z.record(z.string(), z.array(z.string())).default({}),
    })
    .default({ synonyms: {} }),
  footer: z.string().optional(),
});

export type SiteConfigInput = z.input<typeof siteConfigSchema>;
export type SiteConfig = z.output<typeof siteConfigSchema>;
export type EntityTypeConfig = z.output<typeof entityTypeSchema>;
