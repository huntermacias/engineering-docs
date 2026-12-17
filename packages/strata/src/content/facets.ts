import { z } from "zod";

/**
 * Facets are structured, framework-understood knowledge that any entity type
 * can carry. Entity types and relation types stay project configuration; facets
 * give the framework enough meaning to render interfaces, trace data, reason
 * about failure and compute knowledge gaps.
 *
 * References inside facets are plain strings so they stay pleasant to write:
 *   catalog-cache            an entity
 *   doc:operations/runbooks/x a document (path below content/docs)
 *   test:get-product-contract a test declared in any verification facet
 *   signal:catalog-hit-ratio  a signal declared in any signals facet
 *   get-product#hit           a scenario of an endpoint
 */
export const refString = z.string().min(1);

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "ids are lowercase kebab-case");

// ── Lineage ────────────────────────────────────────────────────────────────

export const lineageHopSchema = z
  .object({
    /** Entity where this step happens. */
    at: z.string(),
    /** Field, column, message field or key at that entity. Validated against `columns` when the entity has them. */
    field: z.string().optional(),
    /** What happens to the value at this step. */
    op: z.enum(["source", "read", "cache", "transform", "compute", "join", "default", "copy"]).default("copy"),
    note: z.string().optional(),
    /** A short expression or code excerpt, shown in monospace. */
    code: z.string().optional(),
  })
  .strict();

export type LineageHop = z.output<typeof lineageHopSchema>;

// ── Interface ──────────────────────────────────────────────────────────────

export const paramSchema = z
  .object({
    name: z.string(),
    in: z.enum(["path", "query", "header", "body", "cookie"]),
    type: z.enum(["string", "integer", "number", "boolean", "enum", "object", "array"]).default("string"),
    required: z.boolean().default(false),
    description: z.string().default(""),
    example: z.union([z.string(), z.number(), z.boolean()]).optional(),
    default: z.union([z.string(), z.number(), z.boolean()]).optional(),
    values: z.array(z.string()).optional(),
    pattern: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
  })
  .strict();

export type Param = z.output<typeof paramSchema>;

export interface FieldDef {
  name: string;
  type: string;
  description: string;
  nullable: boolean;
  /** Explains when the value is null or omitted. */
  nullWhen?: string;
  lineage: LineageHop[];
  fields: FieldDef[];
}

export const fieldDefSchema: z.ZodType<FieldDef, unknown> = z.lazy(() =>
  z
    .object({
      name: z.string(),
      type: z.string().default("string"),
      description: z.string().default(""),
      nullable: z.boolean().default(false),
      nullWhen: z.string().optional(),
      lineage: z.array(lineageHopSchema).default([]),
      fields: z.array(fieldDefSchema).default([]),
    })
    .strict(),
);

export const stageSchema = z
  .object({
    at: z.string(),
    kind: z.enum(["receive", "validate", "authenticate", "route", "transform", "enrich", "fetch", "cache", "compute", "persist", "publish", "respond"]),
    title: z.string(),
    detail: z.string().optional(),
    /** Code or message template. `{param}` placeholders are filled from the composed request. */
    template: z.string().optional(),
    /** Only applies to these scenarios. Omit for every scenario. */
    scenarios: z.array(z.string()).optional(),
    /** Business rule ids applied at this stage. */
    rules: z.array(z.string()).default([]),
  })
  .strict();

export type Stage = z.output<typeof stageSchema>;

export const scenarioSchema = z
  .object({
    id,
    label: z.string(),
    /** One sentence: what is true about the system when this scenario happens. */
    when: z.string(),
    params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
    status: z.number().int(),
    /** Error entity returned, if any. */
    error: z.string().optional(),
    response: z.unknown().optional(),
    /** Typical end-to-end latency, illustrative. */
    latencyMs: z.number().optional(),
    note: z.string().optional(),
    /** This scenario is what a request with invalid parameters produces. */
    invalidParams: z.boolean().default(false),
    /**
     * What makes this scenario distinctive: response field paths and rule ids a
     * test must assert to count as testing it. Derived when omitted.
     */
    expects: z.array(z.string()).optional(),
    /** The scenario represents this entity failing. A test must inject that failure to fully exercise it. */
    failureOf: z.string().optional(),
  })
  .strict();

export type Scenario = z.output<typeof scenarioSchema>;

export const interfaceSchema = z
  .object({
    protocol: z.enum(["http", "grpc", "event"]).default("http"),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
    path: z.string(),
    /** Internal operation this endpoint is translated to, e.g. a gRPC method. */
    operation: z.string().optional(),
    auth: z.enum(["none", "session", "service"]).default("none"),
    idempotent: z.boolean().optional(),
    params: z.array(paramSchema).default([]),
    rules: z.array(z.object({ id: z.string(), text: z.string(), at: z.string().optional() }).strict()).default([]),
    pipeline: z.array(stageSchema).default([]),
    response: z.object({ fields: z.array(fieldDefSchema).default([]) }).strict().default({ fields: [] }),
    scenarios: z.array(scenarioSchema).default([]),
    errors: z.array(z.string()).default([]),
  })
  .strict();

export type InterfaceFacet = z.output<typeof interfaceSchema>;

// ── Data ───────────────────────────────────────────────────────────────────

export const columnSchema = z
  .object({
    name: z.string(),
    type: z.string(),
    key: z.enum(["primary", "foreign", "unique"]).optional(),
    /** For foreign keys: table-entity-id.column */
    references: z.string().optional(),
    nullable: z.boolean().default(false),
    description: z.string().default(""),
    pii: z.boolean().default(false),
  })
  .strict();

export type Column = z.output<typeof columnSchema>;

// ── Failure behaviour on relations ─────────────────────────────────────────

export const failureSchema = z
  .object({
    timeoutMs: z.number().positive().optional(),
    retries: z.number().int().min(0).default(0),
    /**
     * fail     the dependent fails too
     * fallback the dependent uses an alternative path and keeps working
     * degrade  the dependent keeps working with reduced function or data
     * isolate  the dependent stays healthy; only the operations that need this
     *          dependency fail, and those are modelled at the endpoint level
     * queue    work is delayed, not lost (asynchronous)
     * ignore   no effect on the dependent's behaviour
     * unknown  someone looked and nobody knows; impact assumes the worst and says so
     */
    onFailure: z.enum(["fail", "fallback", "degrade", "isolate", "queue", "ignore", "unknown"]),
    behaviour: z.string(),
    /** Secondary consequence worth knowing, e.g. load moving elsewhere. */
    sideEffect: z.string().optional(),
    /** Error entity surfaced to callers when this dependency fails. */
    error: z.string().optional(),
    circuitBreaker: z.string().optional(),
  })
  .strict();

export type FailureBehaviour = z.output<typeof failureSchema>;

// ── Signals ────────────────────────────────────────────────────────────────

export const signalSchema = z
  .object({
    id,
    kind: z.enum(["dashboard", "logs", "trace", "metric", "alert", "query", "tool"]),
    title: z.string(),
    description: z.string().default(""),
    /** Where to find it, as navigation text, e.g. "Dashboards › Catalog › Overview". */
    where: z.string().optional(),
    href: z.string().optional(),
    query: z.string().optional(),
    language: z.string().optional(),
    /** Alerts only. */
    severity: z.enum(["page", "ticket", "info"]).optional(),
    condition: z.string().optional(),
    runbook: z.string().optional(),
    /** Errors or failure modes this signal helps diagnose. */
    diagnoses: z.array(z.string()).default([]),
  })
  .strict();

export type Signal = z.output<typeof signalSchema>;

// ── Errors ─────────────────────────────────────────────────────────────────

export const errorFacetSchema = z
  .object({
    code: z.string(),
    status: z.number().int().optional(),
    grpc: z.string().optional(),
    retryable: z.boolean().default(false),
    meaning: z.string(),
    causes: z.array(z.object({ text: z.string(), at: z.string().optional() }).strict()).default([]),
    handling: z.string().optional(),
    clientAction: z.string().optional(),
    example: z.unknown().optional(),
  })
  .strict();

export type ErrorFacet = z.output<typeof errorFacetSchema>;

// ── Develop ────────────────────────────────────────────────────────────────

const commandSchema = z.object({ label: z.string(), command: z.string(), note: z.string().optional() }).strict();

export const developSchema = z
  .object({
    environments: z.array(z.string()).default(["local", "staging", "production"]),
    run: z.array(commandSchema).default([]),
    test: z.array(commandSchema).default([]),
    debug: z.array(z.object({ title: z.string(), text: z.string(), command: z.string().optional() }).strict()).default([]),
    config: z
      .array(
        z
          .object({
            key: z.string(),
            description: z.string(),
            default: z.string().optional(),
            env: z.record(z.string(), z.string()).default({}),
            secret: z.boolean().default(false),
            affects: z.array(z.string()).default([]),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

export type DevelopFacet = z.output<typeof developSchema>;

// ── Verification ───────────────────────────────────────────────────────────

export const testSchema = z
  .object({
    id,
    name: z.string(),
    kind: z.enum(["unit", "contract", "integration", "e2e", "load", "chaos", "synthetic"]),
    /** Scenario refs (endpoint#scenario), error ids or failure-mode descriptions this test exercises. */
    covers: z.array(z.string()).default([]),
    location: z.string().optional(),
    command: z.string().optional(),
    status: z.enum(["passing", "flaky", "failing", "planned"]).default("passing"),
    runs: z.enum(["every-change", "nightly", "pre-release", "manual", "continuous"]).optional(),
    note: z.string().optional(),
    /** Response field paths and rule ids this test actually checks. */
    asserts: z.array(z.string()).default([]),
    /** Entities whose failure the test injects for real (not mocked). */
    injects: z.array(z.string()).default([]),
    /** Latest recorded result, usually imported from a test report. */
    lastRun: z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        result: z.enum(["passed", "failed", "skipped"]),
        durationMs: z.number().optional(),
        /** Runs in the report history, and how many of them failed. */
        runs: z.number().int().optional(),
        failures: z.number().int().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type TestDef = z.output<typeof testSchema>;

export const verificationSchema = z
  .object({
    tests: z.array(testSchema).default([]),
    data: z.array(z.object({ name: z.string(), description: z.string(), command: z.string().optional() }).strict()).default([]),
    gaps: z.array(z.object({ text: z.string(), severity: z.enum(["high", "medium", "low"]).default("medium") }).strict()).default([]),
    release: z.array(z.string()).default([]),
  })
  .strict();

export type VerificationFacet = z.output<typeof verificationSchema>;

// ── Attestations and unknowns ──────────────────────────────────────────────

export const attestationSchema = z
  .object({
    /** What was confirmed: a path into this entity, e.g. "relations[pricing-service].failure", or a short sentence. */
    claim: z.string(),
    method: z.enum(["test", "drill", "incident", "review", "observation"]),
    by: z.string(),
    on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD"),
    /** A doc, test or signal ref recording it. */
    record: z.string().optional(),
    /** Where the confirmation holds, e.g. "EU region only". */
    scope: z.string().optional(),
    caveat: z.string().optional(),
    /**
     * Set when the check found the system behaving differently from its
     * design. Only meaningful for `failure:<target>` claims. Impact analysis
     * then predicts with the observed behaviour, and marks the step disputed.
     */
    contradicts: z
      .object({
        onFailure: z.enum(["fail", "fallback", "degrade", "isolate", "queue", "ignore"]),
        observed: z.string(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type Attestation = z.output<typeof attestationSchema>;

export const unknownSchema = z.object({ about: z.string(), note: z.string().optional() }).strict();

// ── Assessment ─────────────────────────────────────────────────────────────

export const assessmentSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    by: z.string(),
    scores: z.record(
      z.string(),
      z
        .object({
          level: z.number().int().min(0).max(3),
          note: z.string(),
          evidence: z.array(z.string()).default([]),
        })
        .strict(),
    ),
    previous: z
      .array(z.object({ date: z.string(), scores: z.record(z.string(), z.number().int().min(0).max(3)) }).strict())
      .default([]),
  })
  .strict();

export type AssessmentFacet = z.output<typeof assessmentSchema>;
