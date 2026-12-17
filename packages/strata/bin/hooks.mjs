// Lets Node run the framework's TypeScript sources directly, with no build step
// and no dependencies: extensionless relative imports resolve to .ts files, and
// .tsx files without JSX (such as strata.config.tsx) have their types stripped.
import { existsSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

// Hooks run on their own thread, so the CLI's warning filter does not reach here.
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = (warning, ...rest) => {
  const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type;
  if (type === "ExperimentalWarning" || warning?.name === "ExperimentalWarning") return;
  emitWarning(warning, ...rest);
};

export async function resolve(specifier, context, next) {
  if ((specifier.startsWith(".") || specifier.startsWith("/")) && !/\.[cm]?[jt]sx?$|\.json$/.test(specifier) && context.parentURL?.startsWith("file:")) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const url = new URL(specifier + ext, context.parentURL);
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.startsWith("file:") && url.endsWith(".tsx")) {
    const source = readFileSync(fileURLToPath(url), "utf8");
    try {
      return { format: "module", source: stripTypeScriptTypes(source, { mode: "strip" }), shortCircuit: true };
    } catch (error) {
      throw new Error(`${fileURLToPath(url)}: the strata CLI can read TypeScript but not JSX. Keep JSX out of strata.config.tsx (import components from another file).\n${error.message}`);
    }
  }
  return next(url, context);
}
