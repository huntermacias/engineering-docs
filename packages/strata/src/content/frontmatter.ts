import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { ContentError, formatZodIssues } from "./errors";

const isoDate = z
  .union([z.string(), z.date()])
  .transform((v, ctx) => {
    const s = v instanceof Date ? v.toISOString().slice(0, 10) : v;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      ctx.addIssue({ code: "custom", message: `Expected a date as YYYY-MM-DD, received "${s}"` });
      return z.NEVER;
    }
    return s;
  });

export const docKinds = ["guide", "concept", "reference", "runbook", "decision", "incident", "changelog", "overview"] as const;

export const frontmatterSchema = z
  .object({
    title: z.string().min(1, "title is required"),
    description: z.string().optional(),
    /** Shorter label used in the sidebar. */
    navTitle: z.string().optional(),
    kind: z.enum(docKinds).default("guide"),
    owner: z.string().optional(),
    lastVerified: isoDate.optional(),
    /** How many days a verification remains fresh before it is flagged. */
    verifyEvery: z.number().int().positive().default(180),
    status: z.enum(["draft", "stable", "deprecated"]).default("stable"),
    tags: z.array(z.string()).default([]),
    /** Catalog entity ids this document describes. Builds backlinks on entity pages. */
    entities: z.array(z.string()).default([]),
    /** Other documents, by path relative to the docs root (without extension). */
    related: z.array(z.string()).default([]),
    hidden: z.boolean().default(false),
    /** "wide" gives figures the full content width and moves the outline aside. */
    layout: z.enum(["default", "wide"]).default("default"),
    /** Decision records only. */
    decision: z
      .object({
        status: z.enum(["proposed", "accepted", "superseded", "rejected"]),
        date: isoDate,
        supersededBy: z.string().optional(),
        deciders: z.array(z.string()).default([]),
      })
      .optional(),
  })
  .strict();

export type Frontmatter = z.output<typeof frontmatterSchema>;

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export interface ParsedSource {
  data: unknown;
  body: string;
  /** Number of lines consumed by frontmatter, used to report body line numbers. */
  bodyLineOffset: number;
}

export function splitFrontmatter(source: string): ParsedSource {
  const match = FM_RE.exec(source);
  if (!match) return { data: {}, body: source, bodyLineOffset: 0 };
  return {
    data: parseYaml(match[1] ?? "") ?? {},
    body: source.slice(match[0].length),
    bodyLineOffset: match[0].split("\n").length - 1,
  };
}

export function parseFrontmatter(file: string, source: string): { frontmatter: Frontmatter; body: string; bodyLineOffset: number } {
  let parsed: ParsedSource;
  try {
    parsed = splitFrontmatter(source);
  } catch (error) {
    throw new ContentError(file, `frontmatter is not valid YAML: ${(error as Error).message}`);
  }
  const result = frontmatterSchema.safeParse(parsed.data);
  if (!result.success) {
    const unknownKeys = result.error.issues.some((i) => i.code === "unrecognized_keys");
    throw new ContentError(
      file,
      `invalid frontmatter\n${formatZodIssues(result.error.issues)}`,
      unknownKeys ? "Unknown keys are rejected so that typos do not silently drop metadata." : undefined,
    );
  }
  return { frontmatter: result.data, body: parsed.body, bodyLineOffset: parsed.bodyLineOffset };
}
