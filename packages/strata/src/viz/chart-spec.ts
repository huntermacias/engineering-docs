import { z } from "zod";

/** Portable chart definition, shared by MDX props, chart files and the Studio. */
export const chartSpecSchema = z
  .object({
    version: z.literal(1).default(1),
    type: z.enum(["bar", "line", "area"]).default("bar"),
    title: z.string().optional(),
    caption: z.string().optional(),
    /** Dataset path relative to content/data (or ./ relative to the document). */
    data: z.string(),
    x: z.string(),
    /** One or more numeric fields plotted as series. */
    y: z.union([z.string(), z.array(z.string()).min(1).max(8)]),
    /** Long-format data: split rows into series by this field (requires a single y field). */
    series: z.string().optional(),
    unit: z.string().optional(),
    xLabel: z.string().optional(),
    yLabel: z.string().optional(),
    logScale: z.boolean().default(false),
    horizontal: z.boolean().default(false),
    thresholds: z
      .array(z.object({ value: z.number(), label: z.string(), tone: z.enum(["danger", "warn", "neutral"]).default("neutral") }).strict())
      .max(4)
      .default([]),
    height: z.number().int().min(160).max(800).default(300),
  })
  .strict()
  .refine((s) => !s.series || typeof s.y === "string" || s.y.length === 1, { message: "series requires exactly one y field", path: ["series"] });

export type ChartSpec = z.output<typeof chartSpecSchema>;

export interface PreparedSeries {
  name: string;
  values: (number | null)[];
}

export interface PreparedChart {
  categories: (string | number)[];
  series: PreparedSeries[];
}

/** Turns rows into categories and series. Missing values stay null; nothing is interpolated. */
export function prepareChart(spec: ChartSpec, rows: Record<string, string | number | null>[], labels: Record<string, string> = {}): PreparedChart {
  const yFields = typeof spec.y === "string" ? [spec.y] : spec.y;
  const categories: (string | number)[] = [];
  const seen = new Set<string | number>();
  for (const r of rows) {
    const x = r[spec.x];
    if (x === null || x === undefined) continue;
    if (!seen.has(x)) {
      seen.add(x);
      categories.push(x);
    }
  }
  const index = new Map(categories.map((c, i) => [c, i]));
  if (spec.series) {
    const groups = new Map<string, (number | null)[]>();
    for (const r of rows) {
      const name = String(r[spec.series] ?? "—");
      if (!groups.has(name)) groups.set(name, new Array(categories.length).fill(null));
      const i = index.get(r[spec.x] as string | number);
      const v = r[yFields[0]!];
      if (i !== undefined) groups.get(name)![i] = typeof v === "number" ? v : null;
    }
    return { categories, series: [...groups.entries()].map(([name, values]) => ({ name, values })) };
  }
  return {
    categories,
    series: yFields.map((f) => {
      const values = new Array<number | null>(categories.length).fill(null);
      for (const r of rows) {
        const i = index.get(r[spec.x] as string | number);
        const v = r[f];
        if (i !== undefined) values[i] = typeof v === "number" ? v : null;
      }
      return { name: labels[f] ?? f, values };
    }),
  };
}
