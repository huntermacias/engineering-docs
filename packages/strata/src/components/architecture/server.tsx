import type { MDXComponents } from "mdx/types";
import { z } from "zod";
import { ContentError } from "../../content/errors";
import { loadValidated, validateProps } from "../../content/data";
import { dataContext, type RenderContext } from "../registry";
import { topologyFromCatalog } from "./from-catalog";
import { topologySchema, type TopologySpec } from "./spec";
import { TopologyView } from "./topology-view";
import { journeySchema } from "./journey-spec";
import { JourneyView } from "./journey-view";

const topologyProps = z
  .object({
    source: z.string().optional(),
    from: z.literal("catalog").optional(),
    system: z.string().optional(),
    focus: z.string().optional(),
    depth: z.number().int().min(1).max(4).optional(),
    include: z.array(z.string()).min(1).max(200).optional(),
    groupByType: z.boolean().optional(),
    title: z.string().optional(),
    caption: z.string().optional(),
    direction: z.enum(["LR", "TB"]).optional(),
    height: z.number().int().min(200).max(1200).optional(),
    id: z.string().optional(),
  })
  .strict()
  .refine((p) => !!p.source !== (p.from === "catalog"), { message: 'set exactly one of source="file.json" or from="catalog"' });

function entityUrls(ctx: RenderContext) {
  return Object.fromEntries([...ctx.source.catalog.entities.values()].map((e) => [e.id, e.url]));
}

/** Validates that nodes referencing catalog entities point at real entities. */
function checkEntities(ctx: RenderContext, spec: TopologySpec, origin: string) {
  for (const n of spec.nodes) {
    if (n.entity && !ctx.source.catalog.entities.has(n.entity)) {
      throw new ContentError(origin, `topology node "${n.id}" references unknown catalog entity "${n.entity}"`);
    }
  }
}

export function architectureComponents(ctx: RenderContext): MDXComponents {
  const ServiceTopology = (raw: Record<string, unknown>) => {
    const dc = dataContext(ctx, "ServiceTopology");
    const props = validateProps(dc, raw, topologyProps);
    let spec: TopologySpec;
    if (props.from === "catalog") {
      if (props.system && !ctx.source.catalog.entities.has(props.system)) throw new ContentError(ctx.doc.file, `<ServiceTopology system="${props.system}">: no such catalog entity`);
      for (const id of props.include ?? []) {
        if (!ctx.source.catalog.entities.has(id)) throw new ContentError(ctx.doc.file, `<ServiceTopology include>: "${id}" is not a catalog entity`);
      }
      if (props.focus && !ctx.source.catalog.entities.has(props.focus)) throw new ContentError(ctx.doc.file, `<ServiceTopology focus="${props.focus}">: no such catalog entity`);
      spec = topologyFromCatalog(ctx.source.catalog, ctx.source.project.config, props);
      if (!spec.nodes.length) throw new ContentError(ctx.doc.file, "<ServiceTopology> selected no catalog entities");
    } else {
      spec = loadValidated(dc, props.source!, topologySchema);
      if (props.title) spec = { ...spec, title: props.title };
      if (props.direction) spec = { ...spec, direction: props.direction };
      checkEntities(ctx, spec, ctx.doc.file);
    }
    return <TopologyView spec={spec} linkId={props.id} height={props.height} caption={props.caption} entityUrls={entityUrls(ctx)} />;
  };

  const RequestJourney = (raw: Record<string, unknown>) => {
    const dc = dataContext(ctx, "RequestJourney");
    const props = validateProps(dc, raw, z.object({ source: z.string(), linkTo: z.string().optional() }).strict());
    const spec = loadValidated(dc, props.source, journeySchema);
    return <JourneyView spec={spec} linkTo={props.linkTo} />;
  };

  return { ServiceTopology, RequestJourney };
}
