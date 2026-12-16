import type { MDXComponents } from "mdx/types";
import path from "node:path";
import { z } from "zod";
import { loadValidated, validateProps } from "../../content/data";
import { cacheScenarioSchema } from "../../sim/models/cache";
import { dataContext, type RenderContext } from "../registry";
import { CacheSimulator as CacheSimulatorView, type Preset } from "./cache-simulator";

const props = z
  .object({
    scenario: z.string(),
    presets: z.array(z.string()).max(8).optional(),
    compareWith: z.string().optional(),
    title: z.string().optional(),
  })
  .strict();

export function simulationComponents(ctx: RenderContext): MDXComponents {
  const CacheSimulator = (raw: Record<string, unknown>) => {
    const dc = dataContext(ctx, "CacheSimulator");
    const p = validateProps(dc, raw, props);
    const initial = loadValidated(dc, p.scenario, cacheScenarioSchema);
    const presets: Preset[] = (p.presets ?? [p.scenario]).map((ref) => {
      const scenario = loadValidated(dc, ref, cacheScenarioSchema);
      return { id: ref, label: scenario.title ?? path.basename(ref, ".json"), description: scenario.description, scenario };
    });
    const compareWith = p.compareWith ? loadValidated(dc, p.compareWith, cacheScenarioSchema) : undefined;
    return <CacheSimulatorView initial={initial} presets={presets} title={p.title} compareWith={compareWith} />;
  };
  return { CacheSimulator };
}
