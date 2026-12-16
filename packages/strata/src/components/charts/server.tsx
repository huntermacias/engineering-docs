import path from "node:path";
import fs from "node:fs";
import type { MDXComponents } from "mdx/types";
import { parse as parseYaml } from "yaml";
import { ContentError, formatZodIssues } from "../../content/errors";
import { readDataFile, resolveDataPath, validateProps } from "../../content/data";
import { toRel } from "../../content/fs";
import { chartSpecSchema, prepareChart, type ChartSpec } from "../../viz/chart-spec";
import { datasetMetaSchema, type Row } from "../../viz/dataset";
import { dataContext, type RenderContext } from "../registry";
import { ChartView } from "./chart-view";

/** Loads a dataset and its required provenance sidecar (`<file>.meta.yaml`). */
export function loadDataset(ctx: RenderContext, ref: string, component: string) {
  const dc = dataContext(ctx, component);
  const abs = resolveDataPath(dc, ref);
  const rows = readDataFile(dc, ref);
  if (!Array.isArray(rows)) throw new ContentError(toRel(ctx.source.contentRoot, abs), `<${component}> expects tabular data (CSV, or a JSON/YAML array of objects)`);
  const metaPath = `${abs}.meta.yaml`;
  const metaRel = toRel(ctx.source.contentRoot, metaPath);
  if (!fs.existsSync(metaPath)) {
    throw new ContentError(
      ctx.doc.file,
      `<${component} data="${ref}">: the dataset has no provenance file`,
      `Create ${metaRel} with at least "title" and "provenance" (observed, modeled or illustrative). Charts must say where their numbers come from.`,
    );
  }
  const meta = datasetMetaSchema.safeParse(parseYaml(fs.readFileSync(metaPath, "utf8")));
  if (!meta.success) throw new ContentError(metaRel, `invalid dataset metadata\n${formatZodIssues(meta.error.issues)}`);
  return { rows: rows as Row[], meta: meta.data, path: path.relative(path.join(ctx.source.contentRoot, "data"), abs).split(path.sep).join("/") };
}

function renderChart(ctx: RenderContext, spec: ChartSpec, component: string) {
  const ds = loadDataset(ctx, spec.data, component);
  const columns = new Set(Object.keys(ds.rows[0] ?? {}));
  const yFields = typeof spec.y === "string" ? [spec.y] : spec.y;
  for (const f of [spec.x, ...yFields, ...(spec.series ? [spec.series] : [])]) {
    if (!columns.has(f)) throw new ContentError(ctx.doc.file, `<${component}>: column "${f}" is not in ${ds.path}`, `Available columns: ${[...columns].join(", ")}`);
  }
  return <ChartView spec={spec} data={prepareChart(spec, ds.rows, ds.meta.labels)} meta={ds.meta} dataPath={ds.path} />;
}

export function chartComponents(ctx: RenderContext): MDXComponents {
  /** General chart. Either inline props or `source` pointing at a chart definition file. */
  const Chart = (raw: Record<string, unknown>) => {
    const dc = dataContext(ctx, "Chart");
    if (typeof raw.source === "string") {
      const def = readDataFile(dc, raw.source);
      const spec = validateProps({ ...dc, component: `Chart source="${raw.source}"` }, def, chartSpecSchema);
      return renderChart(ctx, spec, "Chart");
    }
    return renderChart(ctx, validateProps(dc, raw, chartSpecSchema), "Chart");
  };

  /** Comparison of configurations across percentiles; a bar chart preset. */
  const BenchmarkChart = (raw: Record<string, unknown>) => {
    const dc = dataContext(ctx, "BenchmarkChart");
    const spec = validateProps(dc, { type: "bar", ...raw }, chartSpecSchema);
    return renderChart(ctx, spec, "BenchmarkChart");
  };

  return { Chart, BenchmarkChart };
}
