import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { ContentError, formatZodIssues } from "./errors";

export const termSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    term: z.string(),
    aliases: z.array(z.string()).default([]),
    definition: z.string(),
    seeAlso: z.array(z.string()).default([]),
  })
  .strict();

export type Term = z.output<typeof termSchema>;

export function loadGlossary(contentRoot: string): Term[] {
  const file = path.join(contentRoot, "glossary.yaml");
  if (!fs.existsSync(file)) return [];
  const rel = "content/glossary.yaml";
  const raw = parseYaml(fs.readFileSync(file, "utf8"));
  const result = z.array(termSchema).safeParse(raw);
  if (!result.success) throw new ContentError(rel, `invalid glossary\n${formatZodIssues(result.error.issues)}`);
  const ids = new Set<string>();
  for (const t of result.data) {
    if (ids.has(t.id)) throw new ContentError(rel, `duplicate term id "${t.id}"`);
    ids.add(t.id);
  }
  for (const t of result.data) {
    for (const ref of t.seeAlso) if (!ids.has(ref)) throw new ContentError(rel, `term "${t.id}" references unknown term "${ref}" in seeAlso`);
  }
  return result.data.sort((a, b) => a.term.localeCompare(b.term));
}

export function findTerm(terms: Term[], key: string): Term | undefined {
  const k = key.toLowerCase();
  return terms.find((t) => t.id === k || t.term.toLowerCase() === k || t.aliases.some((a) => a.toLowerCase() === k));
}
