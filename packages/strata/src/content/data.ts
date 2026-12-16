import path from "node:path";
import Papa from "papaparse";
import { parse as parseYaml } from "yaml";
import type { z } from "zod";
import { ContentError, formatZodIssues } from "./errors";
import { assertInside, readContentFile, toRel } from "./fs";

export interface DataContext {
  contentRoot: string;
  /** Absolute path of the document requesting the data. */
  fromFile: string;
  /** Component name, used in error messages. */
  component: string;
}

/** Upper bound on rows read from a CSV source, protecting the build and the browser. */
export const MAX_CSV_ROWS = 200_000;

/**
 * Resolves a data reference. "./x.json" and "../x.json" are relative to the
 * document; anything else is relative to content/data.
 */
export function resolveDataPath(ctx: DataContext, ref: string): string {
  const abs = ref.startsWith("./") || ref.startsWith("../")
    ? path.resolve(path.dirname(ctx.fromFile), ref)
    : path.resolve(ctx.contentRoot, "data", ref);
  assertInside(ctx.contentRoot, abs);
  return abs;
}

export function readDataFile(ctx: DataContext, ref: string): unknown {
  const abs = resolveDataPath(ctx, ref);
  const docFile = toRel(ctx.contentRoot, ctx.fromFile);
  let text: string;
  try {
    text = readContentFile(ctx.contentRoot, abs);
  } catch (error) {
    if (error instanceof ContentError) {
      throw new ContentError(docFile, `<${ctx.component} source="${ref}"> could not be read: ${error.message}`, "Paths are relative to content/data unless they start with ./ or ../");
    }
    throw error;
  }
  const ext = path.extname(abs).toLowerCase();
  try {
    if (ext === ".json") return JSON.parse(text);
    if (ext === ".yaml" || ext === ".yml") return parseYaml(text);
    if (ext === ".csv") return parseCsv(text);
  } catch (error) {
    throw new ContentError(toRel(ctx.contentRoot, abs), `could not be parsed as ${ext.slice(1).toUpperCase()}: ${(error as Error).message}`, `Referenced by <${ctx.component}> in ${docFile}`);
  }
  throw new ContentError(docFile, `<${ctx.component} source="${ref}">: unsupported file type "${ext}"`, "Supported: .json, .yaml, .yml, .csv");
}

/**
 * Parses CSV into rows of strings and numbers. Empty cells become null so
 * missing measurements stay visibly missing instead of turning into zero.
 */
export function parseCsv(text: string): Record<string, string | number | null>[] {
  const result = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true });
  if (result.errors.length) {
    const e = result.errors[0]!;
    throw new Error(`row ${(e.row ?? 0) + 2}: ${e.message}`);
  }
  if (result.data.length > MAX_CSV_ROWS) throw new Error(`${result.data.length} rows exceeds the ${MAX_CSV_ROWS} row limit`);
  return result.data.map((row) => {
    const out: Record<string, string | number | null> = {};
    for (const [k, v] of Object.entries(row)) {
      const s = (v ?? "").trim();
      if (s === "" || s.toLowerCase() === "na" || s.toLowerCase() === "null") out[k.trim()] = null;
      else if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s)) out[k.trim()] = Number(s);
      else out[k.trim()] = s;
    }
    return out;
  });
}

/** Reads and validates a data source against a component's schema. */
export function loadValidated<S extends z.ZodType>(ctx: DataContext, ref: string, schema: S): z.output<S> {
  const raw = readDataFile(ctx, ref);
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ContentError(
      toRel(ctx.contentRoot, resolveDataPath(ctx, ref)),
      `does not match the <${ctx.component}> data contract\n${formatZodIssues(result.error.issues)}`,
      `Referenced from ${toRel(ctx.contentRoot, ctx.fromFile)}`,
    );
  }
  return result.data;
}

/** Validates inline component props, reporting the document and component on failure. */
export function validateProps<S extends z.ZodType>(ctx: DataContext, props: unknown, schema: S): z.output<S> {
  const result = schema.safeParse(props);
  if (!result.success) {
    throw new ContentError(toRel(ctx.contentRoot, ctx.fromFile), `invalid props on <${ctx.component}>\n${formatZodIssues(result.error.issues)}`);
  }
  return result.data;
}
