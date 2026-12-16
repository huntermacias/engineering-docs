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
