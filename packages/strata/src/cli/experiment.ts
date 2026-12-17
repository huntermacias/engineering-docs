import fs from "node:fs";
import path from "node:path";
import type { StrataProject } from "../config";
import { ContentError } from "../content/errors";
import { runSchema, type Run } from "../content/facets";
import { getSource } from "../content/source";

/**
 * `strata new experiment` and `strata record`: the two repository-native
 * steps of an investigation. Both write plain files for review in a pull
 * request; neither talks to a server.
 */

function all(args: string[], name: string): string[] {
  const out: string[] = [];
  args.forEach((a, i) => {
    if (a === name && args[i + 1] !== undefined) out.push(args[i + 1]!);
  });
  return out;
}

function one(args: string[], name: string): string | undefined {
  return all(args, name).at(-1);
}

function scalar(v: string): string | number | boolean {
  if (v === "true") return true;
  if (v === "false") return false;
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) ? n : v;
}

function pairs(list: string[], what: string): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const p of list) {
    const i = p.indexOf("=");
    if (i <= 0) throw new ContentError("(command line)", `${what} "${p}" must look like key=value`);
    out[p.slice(0, i)] = scalar(p.slice(i + 1));
  }
  return out;
}

const yamlString = (s: string) => JSON.stringify(s);

export function newExperiment(project: StrataProject, args: string[]): string {
  const id = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
  if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new ContentError("(command line)", "usage: strata new experiment <id> [--tests claim:<entity>#<claim>]... [--kind <kind>] [--question <text>] [--owner <team>]");
  const source = getSource(project);
  if (source.catalog.entities.has(id)) throw new ContentError("(command line)", `an entity called "${id}" already exists`);
  const typeId = source.catalog.types.find((t) => t.id === "experiment")?.id;
  if (!typeId) throw new ContentError("strata.config", 'no entity type "experiment" is configured', 'Add { id: "experiment", label: "Experiment", plural: "Experiments", icon: "flask", inTopology: false } to catalog.entityTypes.');
  const tests = all(args, "--tests");
  for (const ref of tests) if (!source.knowledge.claim(ref)) throw new ContentError("(command line)", `"${ref}" is not a claim in the catalog`, "Use claim:<entity>#<claim-id>, or claim:<entity>#failure:<dependency> for designed failure behaviour.");
  const involves = [...new Set(tests.map((t) => t.replace(/^claim:/, "").split("#")[0]!))];
  const owner = one(args, "--owner") ?? (involves[0] ? source.catalog.entities.get(involves[0])?.owner : undefined) ?? "TODO";
  const claimTexts = tests.map((t) => `  #   ${t}: ${source.knowledge.claim(t)!.text}`);
  const dir = path.join(project.root, project.config.contentDir, "catalog", "experiments");
  const file = path.join(dir, `${id}.yaml`);
  if (fs.existsSync(file)) throw new ContentError(path.relative(project.root, file), "already exists");
  const text = `id: ${id}
type: ${typeId}
name: ${yamlString(one(args, "--name") ?? "TODO: the question, in a few words")}
summary: "TODO: one sentence on what is run and what is counted."
owner: ${yamlString(owner)}
experiment:
  kind: ${one(args, "--kind") ?? "exploratory"}
  status: planned
  question: ${yamlString(one(args, "--question") ?? "TODO: one question a run can answer")}
  hypothesis: "TODO: what you expect, and the mechanism behind it. Make it something a run could prove wrong."
  why: "TODO: the decision or risk that depends on the answer."
${claimTexts.length ? `  # Claims under test:\n${claimTexts.join("\n")}\n` : ""}  tests: [${tests.map(yamlString).join(", ")}]
  involves: [${involves.join(", ")}]
  prerequisites: []
  reproduce:
    - { label: "TODO: first step", command: "TODO" }
  variables:
    # - { id: replicas, label: "Instances", values: [1, 3] }
  measures:
    # - { id: requests, label: "Requests", how: "k6 http_reqs." }
  controlled: []
  expect:
${tests.map((t) => `    - { claim: ${yamlString(t)}, text: "TODO: what a run shows if the claim holds" }`).join("\n") || "    []"}
  doesNotEstablish:
    - "TODO: what this experiment cannot tell you, even if it succeeds."
`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, text.replace("  expect:\n    []", "  expect: []").replace("  variables:\n    # -", "  variables: []\n    # -").replace("  measures:\n    # -", "  measures: []\n    # -"));
  return `Wrote ${path.relative(project.root, file)}. Fill in the TODOs, then open a pull request. The claims it tests will show it as an investigation.`;
}

/** Reads the parts of a k6 --summary-export file that map onto common measure ids. */
export function fromK6(summary: unknown): { results: Record<string, number>; tool: { name: string } } {
  const m = (summary as { metrics?: Record<string, Record<string, number>> }).metrics ?? {};
  const r: Record<string, number> = {};
  const round = (n: number) => Math.round(n * 10) / 10;
  if (m.http_reqs?.count !== undefined) r.requests = m.http_reqs.count;
  const d = m.http_req_duration;
  if (d) {
    if (d.med !== undefined) r.p50_ms = round(d.med);
    if (d["p(90)"] !== undefined) r.p90_ms = round(d["p(90)"]);
    if (d["p(95)"] !== undefined) r.p95_ms = round(d["p(95)"]);
    if (d["p(99)"] !== undefined) r.p99_ms = round(d["p(99)"]);
    if (d.max !== undefined) r.max_ms = round(d.max);
  }
  // In k6's export, a Rate metric's "passes" counts true values: failed requests.
  if (m.http_req_failed?.passes !== undefined) r.errors = m.http_req_failed.passes;
  return { results: r, tool: { name: "k6" } };
}

export function recordRun(project: StrataProject, args: string[], today = new Date()): string {
  const experimentId = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
  const usage = "usage: strata record <experiment> --env <local|ci|staging|production> [--version <v>] [--commit <sha>] [--k6 summary.json] [--queries <n>] [--result key=value]... [--condition key=value]... [--verdict <claim>=<supports|contradicts|inconclusive>[:note]]... [--by <team>] [--id <run-id>] [--date YYYY-MM-DD] [--synthetic] [--dry-run]";
  if (!experimentId) throw new ContentError("(command line)", usage);
  const source = getSource(project);
  const exp = source.catalog.entities.get(experimentId);
  if (!exp?.experiment) throw new ContentError("(command line)", `"${experimentId}" is not an experiment in the catalog`, usage);
  const x = exp.experiment;
  const env = one(args, "--env");
  if (!env || !["local", "ci", "staging", "production"].includes(env)) throw new ContentError("(command line)", "--env is required: local, ci, staging or production", usage);

  const measures = new Set(x.measures.map((m) => m.id));
  const results: Record<string, number | string> = {};
  const k6 = one(args, "--k6");
  let tool: Run["tool"];
  if (k6) {
    const parsed = fromK6(JSON.parse(fs.readFileSync(path.resolve(k6), "utf8")));
    for (const [key, v] of Object.entries(parsed.results)) if (measures.has(key)) results[key] = v;
    tool = parsed.tool;
  }
  const queries = one(args, "--queries");
  if (queries !== undefined) results.db_queries = Number(queries);
  for (const [key, v] of Object.entries(pairs(all(args, "--result"), "--result"))) results[key] = typeof v === "boolean" ? String(v) : v;
  const conditions = pairs(all(args, "--condition"), "--condition");

  const outcome: Run["outcome"] = all(args, "--verdict").map((v) => {
    const m = /^(.+?)=(supports|contradicts|inconclusive)(?::(.*))?$/.exec(v);
    if (!m) throw new ContentError("(command line)", `--verdict "${v}" must look like claim:<entity>#<claim>=supports[:note]`);
    const claim = m[1]!.startsWith("claim:") ? m[1]! : `claim:${m[1]}`;
    return { claim, verdict: m[2] as "supports" | "contradicts" | "inconclusive", ...(m[3] ? { note: m[3] } : {}) };
  });

  const date = one(args, "--date") ?? today.toISOString().slice(0, 10);
  const subjectEntity = one(args, "--entity") ?? x.tests[0]?.replace(/^claim:/, "").split("#")[0] ?? x.involves[0];
  if (!subjectEntity) throw new ContentError("(command line)", "--entity is required: the experiment tests no claim to take it from");
  const slug = [date, env, ...Object.entries(conditions).map(([k, v]) => `${k}-${v}`)].join("-").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").slice(0, 60).replace(/-$/, "");
  const id = one(args, "--id") ?? slug;

  const run: Run = runSchema.parse({
    format: "strata-run",
    version: 1,
    experiment: exp.id,
    id,
    date,
    by: one(args, "--by") ?? exp.owner ?? "unknown",
    environment: { kind: env, ...(one(args, "--env-description") ? { description: one(args, "--env-description") } : {}) },
    subject: { entity: subjectEntity, ...(one(args, "--version") ? { version: one(args, "--version") } : {}), ...(one(args, "--commit") ? { commit: one(args, "--commit") } : {}) },
    conditions,
    results,
    outcome,
    ...(tool ? { tool } : {}),
    ...(one(args, "--notes") ? { notes: one(args, "--notes") } : {}),
    synthetic: args.includes("--synthetic"),
  });
  const text = `${JSON.stringify(run, null, 2)}\n`;
  if (args.includes("--dry-run")) return text;

  const dir = path.join(project.root, project.config.contentDir, "evidence", exp.id);
  const file = path.join(dir, `${id}.json`);
  if (fs.existsSync(file)) throw new ContentError(path.relative(project.root, file), "already exists. Runs are append-only: record a new run with another --id instead of changing this one.");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, text);
  // Validate against the whole catalog (measures, variables, claims); remove the file if it does not fit.
  try {
    getSource(project);
  } catch (error) {
    fs.rmSync(file);
    throw error;
  }
  const notes: string[] = [`Wrote ${path.relative(project.root, file)}.`];
  const unmapped = Object.keys(results).filter((k) => !measures.has(k));
  if (unmapped.length) notes.push(`Results not defined as measures: ${unmapped.join(", ")}.`);
  if (!outcome.length) notes.push("No verdict recorded, so no claim changes. Add --verdict <claim>=supports|contradicts|inconclusive to say what the run showed.");
  notes.push("Open a pull request: the strata impact comment lists the claims this run changes.");
  return notes.join("\n");
}
