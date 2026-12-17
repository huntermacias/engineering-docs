import path from "node:path";
import type { StrataProject } from "../config";
import { loadCatalog } from "../content/catalog";

/** Prints where each fact of an entity comes from. */
export function explain(project: StrataProject, id: string | undefined, prefix = ""): string {
  if (!id) return "Usage: strata explain <entity-id> [<path>]";
  const catalog = loadCatalog(path.resolve(project.root, project.config.contentDir), project.config, "", project.root);
  const e = catalog.entities.get(id);
  if (!e) return `No entity "${id}".`;
  const p = e.provenance;
  const lines = [`${e.name} (${e.type} ${e.id})`, ""];
  lines.push(`Authored file: ${p.authoredFile ?? "none (imported only)"}`);
  lines.push(`Imported from: ${p.imports.map((o) => `${o.source} [${o.importer}]`).join(", ") || "nothing"}`);
  const rows = [
    ...[...p.declared].map((k) => [k, "declared"] as const),
    ...[...p.derived].map(([k, o]) => [k, `imported · ${o.source}`] as const),
  ]
    .filter(([k]) => k.startsWith(prefix))
    .sort(([a], [b]) => a.localeCompare(b));
  if (rows.length) {
    lines.push("");
    const w = Math.min(64, Math.max(...rows.map(([k]) => k.length)));
    for (const [k, v] of rows) lines.push(`  ${k.padEnd(w)}  ${v}`);
  }
  for (const d of p.drift.filter((x) => x.path.startsWith(prefix))) {
    lines.push("", `Drift at ${d.path}: authored ${JSON.stringify(d.authored)}, ${d.origin.source} says ${JSON.stringify(d.imported)}`);
  }
  const orphans = catalog.orphans.filter((o) => o.entityId === id);
  for (const o of orphans) lines.push("", `Orphaned annotation: ${o.what} (${o.file}:${o.line ?? 1}) matches nothing imported.`);
  return lines.join("\n");
}
