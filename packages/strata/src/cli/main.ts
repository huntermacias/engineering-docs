import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { StrataProject } from "../config";
import { ContentError } from "../content/errors";
import { formatImportSummary, runImports } from "../import/run";
import { ImportError } from "../import/util";

const HELP = `strata <command>

  import [--check] [--summary <file>]
      Run every importer in strata.config. Writes generated files under
      content/catalog/.imported/ and strata.lock. Never touches authored files.
      --check     write nothing; exit 1 if an import is due (for CI)
      --summary   also write the Markdown change summary to <file>

  impact --base <git-ref> | --base-model <graph.json>
         [--format md|json] [--out <file>] [--fail-on breaking|behaviour]
      Compare the model at <git-ref> (or a published graph.json) with the
      working tree and report what the changes reach: response fields,
      endpoints, capabilities, tests, documents and owners.
      --fail-on   exit 1 when there is a change of that severity or worse

  model [--out <file>]
      Print the compiled system model as JSON (the site's graph.json).

  explain <entity-id> [<path>]
      Show where an entity's facts come from: declared, imported, drift.

Run from the directory that holds strata.config.tsx, or pass --project <dir>.`;

export async function loadProject(dir: string): Promise<StrataProject> {
  const file = ["strata.config.tsx", "strata.config.ts", "strata.config.mjs", "strata.config.js"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (!file) throw new Error(`no strata.config.* in ${dir}`);
  const mod = (await import(pathToFileURL(file).href)) as { default: StrataProject };
  return { ...mod.default, root: dir };
}

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

export async function main(argv: string[]): Promise<number> {
  const [command, ...args] = argv;
  if (!command || command === "--help" || command === "-h") {
    console.log(HELP);
    return command ? 0 : 1;
  }
  try {
    const project = await loadProject(path.resolve(flag(args, "--project") ?? process.cwd()));
    if (command === "import") {
      const check = args.includes("--check");
      const result = runImports(project.root, project.config, { check });
      const summary = formatImportSummary(result);
      console.log(summary);
      const out = flag(args, "--summary");
      if (out) fs.writeFileSync(out, `${summary}\n`);
      if (check && result.changed) {
        console.error("\nImports are out of date. Run `strata import` and commit the generated files and strata.lock.");
        return 1;
      }
      return 0;
    }
    if (command === "explain") {
      const { explain } = await import("./explain");
      console.log(explain(project, args[0], args[1]));
      return 0;
    }
    if (command === "model") {
      const { compileModel } = await import("./impact");
      const text = `${JSON.stringify(await compileModel(project.root, { reimport: false }), null, 2)}\n`;
      const out = flag(args, "--out");
      if (out) fs.writeFileSync(out, text);
      else process.stdout.write(text);
      return 0;
    }
    if (command === "impact") {
      const { impactCommand } = await import("./impact");
      return impactCommand(project, args);
    }
    console.error(`Unknown command "${command}".\n\n${HELP}`);
    return 1;
  } catch (error) {
    if (error instanceof ContentError || error instanceof ImportError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}
