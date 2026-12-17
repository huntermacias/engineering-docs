import { parse } from "yaml";
import { clean, ImportError, kebab, type Raw } from "./util";

export interface OpenApiOptions {
  /** Entity the endpoints are part of (membership relation), e.g. an API entity. */
  system?: string;
  /** Service that serves every operation, unless a tag maps elsewhere. */
  servedBy?: string;
  /** Tag → service id, for specs that span services. */
  servedByTag?: Record<string, string>;
  /** "METHOD /path" or operationId → entity id, for ids the default rule gets wrong. */
  match?: Record<string, string>;
  /** Security scheme name → auth kind. Defaults to "session" for any scheme. */
  auth?: Record<string, "none" | "session" | "service">;
  endpointType?: string;
  errorType?: string;
  membershipRelation?: string;
  servedByRelation?: string;
}

const METHODS = ["get", "post", "put", "patch", "delete"] as const;
const PARAM_TYPES = new Set(["string", "integer", "number", "boolean", "object", "array"]);

/**
 * OpenAPI 3.0 and 3.1 (YAML or JSON) → endpoint entities with an interface
 * facet (parameters, response fields, scenarios from examples) and error
 * entities from `x-error-codes` or example bodies. Only local `$ref`s are
 * followed. Lineage, rules and failure behaviour are left to people.
 */
export function importOpenApi(file: string, text: string, opts: OpenApiOptions = {}): Raw[] {
  let doc: Raw;
  try {
    doc = parse(text) as Raw;
  } catch (e) {
    throw new ImportError(file, `is not valid YAML or JSON: ${(e as Error).message.split("\n")[0]}`);
  }
  const version = String(doc.openapi ?? "");
  if (!/^3\.[01]\./.test(version)) throw new ImportError(file, `is not an OpenAPI 3.0 or 3.1 document (openapi: "${version}")`);

  const resolve = (node: unknown, seen = new Set<string>()): Raw => {
    if (!node || typeof node !== "object") return {};
    const ref = (node as Raw).$ref;
    if (typeof ref !== "string") return node as Raw;
    if (!ref.startsWith("#/")) throw new ImportError(file, `uses an external $ref "${ref}"`, "Only local references (#/components/…) are supported.");
    if (seen.has(ref)) return {};
    seen.add(ref);
    let cur: unknown = doc;
    for (const part of ref.slice(2).split("/")) cur = (cur as Raw | undefined)?.[part.replace(/~1/g, "/").replace(/~0/g, "~")];
    if (cur === undefined) throw new ImportError(file, `$ref "${ref}" does not resolve`);
    return resolve(cur, seen);
  };

  const typeOf = (schema: Raw): { base: string; nullable: boolean } => {
    let t = schema.type;
    let nullable = schema.nullable === true;
    if (Array.isArray(t)) {
      nullable ||= t.includes("null");
      t = t.find((x) => x !== "null");
    }
    if (!t && Array.isArray(schema.oneOf ?? schema.anyOf)) {
      const opts = ((schema.oneOf ?? schema.anyOf) as unknown[]).map((s) => resolve(s));
      nullable ||= opts.some((o) => o.type === "null");
      const real = opts.find((o) => o.type !== "null");
      if (real) return { base: typeOf(real).base, nullable };
    }
    if (!t && schema.properties) t = "object";
    return { base: String(t ?? "string"), nullable };
  };

  const fieldType = (schema: Raw): string => {
    const { base } = typeOf(schema);
    if (Array.isArray(schema.enum)) return `enum (${schema.enum.filter((v) => v !== null).join(" | ")})`;
    if (base === "array") return `${fieldType(resolve(schema.items))}[]`;
    if (base === "string" && schema.format === "date-time") return "string (RFC 3339)";
    if (base === "string" && schema.format === "date") return "string (date)";
    return base;
  };

  const fields = (schema: Raw, depth = 0): Raw[] => {
    if (depth > 8) return [];
    const s = resolve(schema);
    const props = (typeOf(s).base === "array" ? resolve(s.items).properties : s.properties) as Record<string, unknown> | undefined;
    if (!props) return [];
    return Object.entries(props).map(([name, raw]) => {
      const p = resolve(raw);
      const { nullable } = typeOf(p);
      const inner = typeOf(p).base === "array" ? resolve(p.items) : p;
      return clean({
        name,
        type: fieldType(p),
        description: typeof p.description === "string" ? p.description.trim() : undefined,
        nullable,
        fields: inner.properties ? fields(p, depth + 1) : undefined,
      });
    });
  };

  const param = (raw: unknown): Raw => {
    const p = resolve(raw);
    const s = resolve(p.schema);
    const { base } = typeOf(s);
    const isEnum = Array.isArray(s.enum);
    return clean({
      name: String(p.name),
      in: String(p.in),
      type: isEnum ? "enum" : PARAM_TYPES.has(base) ? base : "string",
      required: p.required === true || p.in === "path" || undefined,
      description: typeof p.description === "string" ? p.description.trim() : undefined,
      example: (p.example ?? s.example) as string | undefined,
      default: s.default as string | undefined,
      values: isEnum ? (s.enum as unknown[]).map(String) : undefined,
      pattern: typeof s.pattern === "string" ? s.pattern : undefined,
      min: typeof s.minimum === "number" ? s.minimum : undefined,
      max: typeof s.maximum === "number" ? s.maximum : undefined,
    });
  };

  const endpointType = opts.endpointType ?? "endpoint";
  const errorType = opts.errorType ?? "error";
  const errors = new Map<string, Raw>();
  const endpoints: Raw[] = [];
  const globalSecurity = doc.security as unknown[] | undefined;

  const paths = (doc.paths ?? {}) as Record<string, Raw>;
  for (const [route, item] of Object.entries(paths)) {
    for (const method of METHODS) {
      const op = item[method] as Raw | undefined;
      if (!op) continue;
      const M = method.toUpperCase();
      const opId = typeof op.operationId === "string" ? op.operationId : undefined;
      const id = opts.match?.[`${M} ${route}`] ?? (opId && opts.match?.[opId]) ?? kebab(opId ?? `${M} ${route}`);

      const params = [...((item.parameters as unknown[]) ?? []), ...((op.parameters as unknown[]) ?? [])].map(param);
      const body = resolve(op.requestBody);
      const bodySchema = resolve((body.content as Raw | undefined)?.["application/json"] && ((body.content as Raw)["application/json"] as Raw).schema);
      const required = new Set((bodySchema.required as string[] | undefined) ?? []);
      for (const [name, raw] of Object.entries((bodySchema.properties ?? {}) as Record<string, unknown>)) {
        const s = resolve(raw);
        const { base } = typeOf(s);
        params.push(
          clean({
            name,
            in: "body",
            type: Array.isArray(s.enum) ? "enum" : PARAM_TYPES.has(base) ? base : "string",
            required: required.has(name) || undefined,
            description: typeof s.description === "string" ? s.description.trim() : undefined,
            example: s.example as string | undefined,
            values: Array.isArray(s.enum) ? s.enum.map(String) : undefined,
            min: typeof s.minimum === "number" ? s.minimum : undefined,
            max: typeof s.maximum === "number" ? s.maximum : undefined,
            pattern: typeof s.pattern === "string" ? s.pattern : undefined,
          }),
        );
      }

      const responses = (op.responses ?? {}) as Record<string, unknown>;
      const ok = Object.keys(responses).filter((c) => /^2\d\d$/.test(c)).sort()[0];
      const okSchema = ok ? resolve(((resolve(responses[ok]).content as Raw | undefined)?.["application/json"] as Raw | undefined)?.schema) : {};
      const scenarios: Raw[] = [];
      const opErrors: string[] = [];
      for (const [code, rawResp] of Object.entries(responses)) {
        const resp = resolve(rawResp);
        const status = Number(code);
        if (!Number.isInteger(status)) continue;
        const media = (resp.content as Raw | undefined)?.["application/json"] as Raw | undefined;
        // x-error-codes: ["CODE", …] or [{ code, summary }, …]
        const codes = new Set<string>();
        const summaries = new Map<string, string>();
        for (const c of Array.isArray(resp["x-error-codes"]) ? (resp["x-error-codes"] as unknown[]) : []) {
          if (typeof c === "string") codes.add(c);
          else if (c && typeof (c as Raw).code === "string") {
            codes.add((c as Raw).code as string);
            if (typeof (c as Raw).summary === "string") summaries.set((c as Raw).code as string, ((c as Raw).summary as string).trim());
          }
        }
        for (const [key, rawEx] of Object.entries((media?.examples ?? {}) as Record<string, unknown>)) {
          const ex = resolve(rawEx);
          const value = ex.value as Raw | undefined;
          const errCode = (value?.error as Raw | undefined)?.code;
          if (status >= 400 && typeof errCode === "string") codes.add(errCode);
          scenarios.push(
            clean({
              id: kebab(key),
              label: typeof ex.summary === "string" ? ex.summary : key,
              // The schema needs a "when"; fall back to the response description, then the label.
              when: [ex.description, resp.description, ex.summary, key].find((v): v is string => typeof v === "string" && v.trim() !== "")!.trim(),
              status,
              error: status >= 400 && typeof errCode === "string" ? kebab(errCode) : undefined,
              response: value,
            }),
          );
        }
        if (status >= 400) {
          for (const c of codes) {
            const eid = kebab(c);
            opErrors.push(eid);
            if (!errors.has(eid)) {
              const summary = summaries.get(c) ?? (typeof resp.description === "string" ? resp.description.trim() : undefined);
              errors.set(eid, clean({ id: eid, type: errorType, name: c, summary, error: clean({ code: c, status, meaning: summary ?? c }) }));
            }
          }
        }
      }

      const security = (op.security ?? globalSecurity) as Raw[] | undefined;
      const scheme = security?.flatMap((s) => Object.keys(s))[0];
      const auth = security && security.length === 0 ? "none" : scheme ? (opts.auth?.[scheme] ?? "session") : undefined;
      const tag = (op.tags as string[] | undefined)?.find((t) => opts.servedByTag?.[t]);
      const servedBy = (tag && opts.servedByTag?.[tag]) || opts.servedBy;

      endpoints.push(
        clean({
          id,
          type: endpointType,
          name: typeof op.summary === "string" ? op.summary : (opId ?? `${M} ${route}`),
          summary: typeof op.description === "string" ? op.description.trim() : undefined,
          relations: [
            ...(opts.system ? [{ type: opts.membershipRelation ?? "partOf", target: opts.system }] : []),
            ...(servedBy ? [{ type: opts.servedByRelation ?? "servedBy", target: servedBy }] : []),
          ],
          interface: clean({
            protocol: "http",
            method: M,
            path: route,
            auth,
            idempotent: typeof op["x-idempotent"] === "boolean" ? op["x-idempotent"] : undefined,
            params,
            response: clean({ fields: fields(okSchema) }),
            scenarios,
            errors: [...new Set(opErrors)],
          }),
        }),
      );
    }
  }
  return [...endpoints, ...[...errors.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)))];
}
