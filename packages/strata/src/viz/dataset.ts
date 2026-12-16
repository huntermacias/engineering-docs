import { z } from "zod";

/**
 * Every dataset used by a chart declares where its numbers came from. Charts
 * display this, so readers can always tell measurements from models and
 * illustrations.
 */
export const datasetMetaSchema = z
  .object({
    title: z.string(),
    provenance: z.enum(["observed", "modeled", "illustrative"]),
    /** True for invented example data, such as the demonstration handbook. */
    synthetic: z.boolean().default(false),
    description: z.string().optional(),
    method: z.string().optional(),
    source: z.string().optional(),
    collected: z.string().optional(),
    units: z.record(z.string(), z.string()).default({}),
    labels: z.record(z.string(), z.string()).default({}),
  })
  .strict();

export type DatasetMeta = z.output<typeof datasetMetaSchema>;

export type Row = Record<string, string | number | null>;

export interface Dataset {
  meta: DatasetMeta;
  rows: Row[];
  /** Path relative to content/data, for display. */
  path: string;
}

export const provenanceText: Record<DatasetMeta["provenance"], string> = {
  observed: "Observed",
  modeled: "Modeled",
  illustrative: "Illustrative",
};
