import { z } from "zod";

/**
 * A request journey: an ordered sequence of interactions between
 * participants. Participant ids match topology node ids so a journey can
 * drive highlighting in a linked <ServiceTopology>.
 */
export const journeyStepSchema = z
  .object({
    from: z.string(),
    to: z.string(),
    label: z.string(),
    kind: z.enum(["request", "response", "async", "internal"]).default("request"),
    /** Time attributed to this step, in milliseconds. */
    durationMs: z.number().min(0).max(600_000).optional(),
    detail: z.string().optional(),
    /** A short technical identifier shown in monospace, such as an endpoint or query. */
    code: z.string().optional(),
  })
  .strict();

export const journeySchema = z
  .object({
    version: z.literal(1).default(1),
    title: z.string(),
    description: z.string().optional(),
    /** How step durations were obtained. Shown with the waterfall. */
    timings: z.enum(["observed", "modeled", "illustrative"]).default("illustrative"),
    timingsNote: z.string().optional(),
    participants: z
      .array(z.object({ id: z.string(), label: z.string(), kind: z.string().optional() }).strict())
      .min(2)
      .max(16),
    scenarios: z
      .array(
        z
          .object({ id: z.string(), label: z.string(), summary: z.string().optional(), steps: z.array(journeyStepSchema).min(1).max(80) })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict()
  .superRefine((j, ctx) => {
    const ids = new Set(j.participants.map((p) => p.id));
    j.scenarios.forEach((s, si) =>
      s.steps.forEach((st, i) => {
        for (const k of ["from", "to"] as const) {
          if (!ids.has(st[k])) ctx.addIssue({ code: "custom", path: ["scenarios", si, "steps", i, k], message: `unknown participant "${st[k]}"` });
        }
      }),
    );
  });

export type JourneySpec = z.output<typeof journeySchema>;
export type JourneyStep = z.output<typeof journeyStepSchema>;
