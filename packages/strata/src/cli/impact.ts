import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { StrataProject } from "../config";
import { getSource } from "../content/source";
import { runImports } from "../import/run";
import { analyseImpact, formatImpactMarkdown } from "../model/impact";
import { exportModel, type ModelJson } from "../model/export";
import { loadProject } from "./main";

/**
 * `strata impact`: compiles the model at a base ref and in the working tree,
 * then reports what the difference reaches. Both sides are compiled from
 * copies under <project>/.strata/impact, with their importers re-run, so the
 * report reflects the sources even when generated files were not committed.
 * The base is compiled by the working tree's framework, so a framework change
 * in the same pull request is not itself reported.
 */

const SKIP = new Set(["node_modules", ".next", "out", "test-results", "playwright-report", ".strata", ".turbo"]);

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

/** Compiles the project in `dir` to its model, re-running its importers first. */
export async function compileModel(dir: string, opts: { reimport?: boolean } = {}): Promise<ModelJson> {
  const project = await loadProject(dir);
  if (opts.reimport !== false && project.config.imports.length) runImports(project.root, project.config);
  return exportModel(getSource(project));
}

export function copyProject(from: string, to: string) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  // Entry by entry: `to` may sit inside `from` (under .strata), which cpSync refuses as a whole.
  for (const name of fs.readdirSync(from)) {
    if (!SKIP.has(name)) fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });
  }
}

function extractRef(projectRoot: string, ref: string, to: string): string {
  const git = (...a: string[]) => execFileSync("git", a, { cwd: projectRoot, encoding: "utf8", maxBuffer: 1 << 28 }).trim();
  const top = git("rev-parse", "--show-toplevel");
  const prefix = path.relative(top, projectRoot).split(path.sep).join("/");
  git("rev-parse", "--verify", `${ref}^{commit}`);
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  const tar = execFileSync("git", ["archive", "--format=tar", ref, ...(prefix ? [prefix] : [])], { cwd: top, maxBuffer: 1 << 30 });
  execFileSync("tar", ["-x", "-C", to], { input: tar });
  return path.join(to, prefix);
}

/** Compares two project directories. Exposed for tests and for tools that already have both trees. */
export async function compareProjects(baseDir: string, headDir: string) {
  const base = await compileModel(baseDir);
  const head = await compileModel(headDir);
  return { base, head, report: analyseImpact(base, head) };
}

export async function impactCommand(project: StrataProject, args: string[]): Promise<number> {
  const ref = flag(args, "--base");
  const baseModelFile = flag(args, "--base-model");
  const format = flag(args, "--format") ?? "md";
  const out = flag(args, "--out");
  const failOn = flag(args, "--fail-on");
  if (!ref && !baseModelFile) {
    console.error("strata impact needs --base <git-ref> or --base-model <graph.json>.");
    return 1;
  }
  if (format !== "md" && format !== "json") {
    console.error(`Unknown --format "${format}". Use md or json.`);
    return 1;
  }

  const work = path.join(project.root, ".strata", "impact");
  let base: ModelJson;
  if (baseModelFile) {
    base = JSON.parse(fs.readFileSync(path.resolve(baseModelFile), "utf8")) as ModelJson;
    if (base.format !== "strata-model") throw new Error(`${baseModelFile} is not a Strata model (graph.json).`);
  } else {
    base = await compileModel(extractRef(project.root, ref!, path.join(work, "base")));
  }
  const headDir = path.join(work, "head");
  copyProject(project.root, headDir);
  const head = await compileModel(headDir);
  const report = analyseImpact(base, head);

  const siteUrl = flag(args, "--site-url") ?? project.config.siteUrl;
  const text = format === "json" ? `${JSON.stringify(report, null, 2)}\n` : formatImpactMarkdown(report, { ...base, entities: { ...base.entities, ...head.entities } }, { siteUrl, base: ref ?? baseModelFile });
  if (out) fs.writeFileSync(out, text);
  else process.stdout.write(text);
  if (!args.includes("--keep")) fs.rmSync(work, { recursive: true, force: true });

  if (failOn === "breaking" && report.totals.breaking) return 1;
  if (failOn === "behaviour" && report.totals.breaking + report.totals.behaviour) return 1;
  return 0;
}
