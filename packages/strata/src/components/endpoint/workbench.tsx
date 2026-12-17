"use client";

import { ArrowLeft, CircleAlert, CornerDownRight, X } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { EntityChip, type EntityPreview } from "../../app/entity/chip";
import type { FieldDef, InterfaceFacet, LineageHop, Param, Scenario, Stage } from "../../content/facets";
import { CoverageMeter } from "../../app/entity/evidence";
import { cn } from "../../ui/cn";
import { emitTopologyHighlight } from "../architecture/topology-view";
import { CopyButton } from "../code/copy-button";

export interface WorkbenchError {
  id: string;
  code: string;
  status?: number;
  meaning: string;
  example?: unknown;
  url: string;
}

export interface WorkbenchProps {
  endpointId: string;
  baseUrl: string;
  iface: InterfaceFacet;
  previews: Record<string, EntityPreview>;
  errors: Record<string, WorkbenchError>;
  /** Maps entities that are not drawn in the topology (tables) to the entity that is (their database). */
  drawnAs: Record<string, string>;
  /** Other endpoint fields fed by the same entity field, keyed by "entity.field". */
  alsoFeeds: Record<string, { label: string; url: string; key: string }[]>;
  coverage: Record<string, WorkbenchCoverage>;
  linkId?: string;
}

type Values = Record<string, string>;

const opLabel: Record<LineageHop["op"], string> = { source: "Source", read: "Read", cache: "Cached", transform: "Transform", compute: "Compute", join: "Joined", default: "Default", copy: "Passed through" };
const kindLabel: Record<Stage["kind"], string> = {
  receive: "Receive", validate: "Validate", authenticate: "Session", route: "Route", transform: "Transform", enrich: "Enrich", fetch: "Fetch", cache: "Cache", compute: "Compute", persist: "Persist", publish: "Publish", respond: "Respond",
};

export interface WorkbenchCoverage {
  level: number;
  max: number;
  label: string;
  headline: string;
  next?: string;
  caveats: string[];
  missing: string[];
  tests: { name: string; url: string; summary: string; current: boolean }[];
}

function initialValues(iface: InterfaceFacet, scenario?: Scenario): Values {
  const v: Values = {};
  for (const p of iface.params) {
    const s = scenario?.params[p.name];
    v[p.name] = String(s ?? p.example ?? p.default ?? (p.values?.[0] ?? ""));
  }
  return v;
}

function validate(p: Param, raw: string): string | null {
  if (!raw) return p.required ? "Required" : null;
  if (p.type === "enum" && p.values && !p.values.includes(raw)) return `One of ${p.values.join(", ")}`;
  if (p.type === "integer" || p.type === "number") {
    const n = Number(raw);
    if (!Number.isFinite(n) || (p.type === "integer" && !Number.isInteger(n))) return "Must be a whole number";
    if (p.min !== undefined && n < p.min) return `At least ${p.min}`;
    if (p.max !== undefined && n > p.max) return `At most ${p.max}`;
  }
  if (p.pattern && !new RegExp(p.pattern).test(raw)) return `Must match ${p.pattern}`;
  return null;
}

function findField(fields: FieldDef[], path: string): FieldDef | undefined {
  const parts = path.split(".");
  let list = fields;
  let found: FieldDef | undefined;
  for (const part of parts) {
    found = list.find((f) => f.name === part.replace(/\[\]$/, ""));
    if (!found) return undefined;
    list = found.fields;
  }
  return found;
}

function stagesFor(iface: InterfaceFacet, scenario: Scenario) {
  return iface.pipeline.filter((s) => !s.scenarios || s.scenarios.includes(scenario.id));
}

/** Renders a template with {param} placeholders filled and highlighted. */
function Filled({ template, values }: { template: string; values: Values }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of template.matchAll(/\{([A-Za-z][\w-]*)\}/g)) {
    parts.push(template.slice(last, m.index));
    parts.push(
      <mark key={m.index} className="rounded-[2px] bg-accent-soft px-0.5 text-accent-text">
        {values[m[1]!] ?? m[0]}
      </mark>,
    );
    last = m.index! + m[0].length;
  }
  parts.push(template.slice(last));
  return <>{parts}</>;
}

function fill(template: string, values: Values) {
  return template.replace(/\{([A-Za-z][\w-]*)\}/g, (_, k: string) => values[k] ?? `{${k}}`);
}

export function Workbench(props: WorkbenchProps) {
  const { iface, previews, errors, linkId } = props;
  const firstOk = iface.scenarios.find((s) => s.status < 400) ?? iface.scenarios[0];
  const [scenarioId, setScenarioId] = useState(firstOk?.id ?? "");
  const [values, setValues] = useState<Values>(() => initialValues(iface, firstOk));
  const [field, setField] = useState<string | null>(null);
  const [view, setView] = useState<"example" | "schema">("example");

  // Deep links: ?scenario=…&field=…
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const sc = iface.scenarios.find((s) => s.id === q.get("scenario"));
    if (sc) {
      setScenarioId(sc.id);
      setValues(initialValues(iface, sc));
    }
    const f = q.get("field");
    if (f && findField(iface.response.fields, f)) setField(f);
  }, [iface]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.set("scenario", scenarioId);
    if (field) q.set("field", field);
    else q.delete("field");
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}${window.location.hash}`);
  }, [scenarioId, field]);

  const problems = useMemo(() => {
    const out: Record<string, string> = {};
    for (const p of iface.params) {
      const err = validate(p, values[p.name] ?? "");
      if (err) out[p.name] = err;
    }
    return out;
  }, [iface.params, values]);
  const invalid = Object.keys(problems).length > 0;
  const invalidScenario = iface.scenarios.find((s) => s.invalidParams);
  const chosen = iface.scenarios.find((s) => s.id === scenarioId) ?? firstOk!;
  const scenario = invalid && invalidScenario && !chosen.invalidParams ? invalidScenario : chosen;
  const stages = stagesFor(iface, scenario);
  const err = scenario.error ? errors[scenario.error] : undefined;

  const selectScenario = (s: Scenario) => {
    setScenarioId(s.id);
    setValues(initialValues(iface, s));
  };

  // Topology: highlight the scenario path, or the selected field's lineage.
  useEffect(() => {
    if (!linkId) return;
    const drawn = (id: string) => props.drawnAs[id] ?? id;
    let ids: string[];
    let label: string;
    if (field) {
      const def = findField(iface.response.fields, field);
      ids = (def?.lineage ?? []).map((h) => drawn(h.at));
      label = `Origin of ${field}`;
    } else {
      ids = stages.map((s) => drawn(s.at));
      label = scenario.label;
    }
    const uniq = [...new Set(ids)];
    const edges: [string, string][] = [];
    for (let i = 1; i < ids.length; i++) if (ids[i - 1] !== ids[i]) edges.push([ids[i - 1]!, ids[i]!]);
    emitTopologyHighlight({ linkId, nodes: uniq, edges, label });
  }, [linkId, field, scenario, stages, iface.response.fields, props.drawnAs]);

  const pathParams = iface.params.filter((p) => p.in === "path");
  const otherParams = iface.params.filter((p) => p.in !== "path");
  const curl = useMemo(() => {
    let url = props.baseUrl + iface.path.replace(/\{([\w-]+)\}/g, (_, k: string) => encodeURIComponent(values[k] ?? ""));
    const query = otherParams.filter((p) => p.in === "query" && values[p.name]).map((p) => `${p.name}=${encodeURIComponent(values[p.name]!)}`);
    if (query.length) url += `?${query.join("&")}`;
    const lines = [`curl -X ${iface.method ?? "GET"} '${url}'`];
    for (const p of otherParams.filter((x) => x.in === "header" && values[x.name])) lines.push(`  -H '${p.name}: ${values[p.name]}'`);
    const body = otherParams.filter((p) => p.in === "body");
    if (body.length) {
      const obj = Object.fromEntries(body.map((p) => [p.name, p.type === "integer" || p.type === "number" ? Number(values[p.name]) : values[p.name]]));
      lines.push(`  -H 'Content-Type: application/json'`, `  -d '${JSON.stringify(obj)}'`);
    }
    return lines.join(" \\\n");
  }, [props.baseUrl, iface.path, iface.method, otherParams, values]);

  const body = scenario.status < 400 ? scenario.response : (err?.example ?? { error: { code: err?.code ?? "ERROR" } });

  return (
    <div className="not-prose overflow-hidden rounded-lg border border-line bg-bg" data-component="workbench">
      {/* Request composer */}
      <div className="border-b border-line bg-inset/60 px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 font-mono text-[0.875rem]">
          <span className="font-semibold text-accent-text">{iface.method}</span>
          <span className="flex flex-wrap items-center text-fg">
            {iface.path.split(/(\{[\w-]+\})/).map((part, i) => {
              const m = /^\{([\w-]+)\}$/.exec(part);
              const p = m ? pathParams.find((x) => x.name === m[1]) : undefined;
              if (!p) return <span key={i}>{part}</span>;
              return (
                <input
                  key={i}
                  aria-label={`${p.name} (path parameter)`}
                  value={values[p.name] ?? ""}
                  size={Math.max(6, (values[p.name] ?? "").length + 1)}
                  onChange={(ev) => setValues((v) => ({ ...v, [p.name]: ev.target.value }))}
                  spellCheck={false}
                  className={cn(
                    "mx-0.5 rounded-[4px] border bg-bg px-1.5 py-0.5 font-mono text-[0.85rem] outline-none transition-colors focus:border-accent",
                    problems[p.name] ? "border-danger text-danger" : "border-line-strong text-accent-text",
                  )}
                />
              );
            })}
          </span>
          <span className="ml-auto flex items-center gap-1 font-sans">
            <span className="text-2xs text-subtle">curl</span>
            <CopyButton text={curl} label="Copy as curl" />
          </span>
        </div>
        {otherParams.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2.5">
            {otherParams.map((p) => (
              <label key={p.name} className="flex items-center gap-2 text-xs">
                <span className="text-subtle">{p.in}</span>
                <span className="font-mono text-fg" title={p.description}>
                  {p.name}
                  {p.required && <span className="text-subtle">*</span>}
                </span>
                {p.values ? (
                  <select
                    value={values[p.name] ?? ""}
                    onChange={(ev) => setValues((v) => ({ ...v, [p.name]: ev.target.value }))}
                    className="h-7 rounded-[4px] border border-line-strong bg-bg px-1.5 font-mono text-xs text-accent-text outline-none focus:border-accent"
                  >
                    {p.values.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={values[p.name] ?? ""}
                    onChange={(ev) => setValues((v) => ({ ...v, [p.name]: ev.target.value }))}
                    inputMode={p.type === "integer" ? "numeric" : undefined}
                    size={Math.max(4, Math.min(28, (values[p.name] ?? "").length + 1))}
                    spellCheck={false}
                    aria-invalid={!!problems[p.name]}
                    className={cn("h-7 rounded-[4px] border bg-bg px-1.5 font-mono text-xs outline-none focus:border-accent", problems[p.name] ? "border-danger text-danger" : "border-line-strong text-accent-text")}
                  />
                )}
              </label>
            ))}
          </div>
        )}
        {invalid && (
          <p className="mt-3 flex items-start gap-2 text-xs text-danger" role="status">
            <CircleAlert size={13} className="mt-px shrink-0" aria-hidden />
            <span>
              {Object.entries(problems)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ")}
              {invalidScenario && <span className="text-muted"> — this request is rejected before it reaches a service.</span>}
            </span>
          </p>
        )}
      </div>

      {/* Situations */}
      <div className="border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Situation">
          <span className="mr-1.5 text-xs text-subtle">Situation</span>
          {iface.scenarios.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={scenario.id === s.id}
              onClick={() => selectScenario(s)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors",
                scenario.id === s.id ? "border-fg bg-raised text-fg" : "border-line text-muted hover:border-line-strong hover:text-fg",
              )}
            >
              <span className={cn("font-mono text-2xs tabular-nums", s.status >= 500 ? "text-danger" : s.status >= 400 ? "text-warn" : "text-ok")}>{s.status}</span>
              {s.label}
              {props.coverage[s.id] && <CoverageMeter coverage={props.coverage[s.id]!} className="ml-0.5" />}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">{scenario.when}</p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* Left: request path or field trace */}
        <div className="min-w-0 border-b border-line lg:border-b-0 lg:border-r">
          {field ? (
            <Trace {...props} path={field} onClose={() => setField(null)} />
          ) : (
            <div className="px-4 py-4">
              <div className="mb-3 flex items-baseline justify-between">
                <h3 className="text-xs font-medium text-subtle">Request path</h3>
                <span className="text-2xs text-subtle">{stages.length} steps · select a response field to trace it</span>
              </div>
              <ol className="relative">
                {stages.map((st, i) => {
                  const terminal = scenario.status >= 400 && i === stages.length - 1;
                  return (
                    <li key={`${st.at}-${st.title}-${i}`} className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 pb-4 last:pb-0">
                      <span className="relative flex justify-center">
                        <span className={cn("mt-1.5 size-2 rounded-full border", terminal ? "border-danger bg-danger" : "border-line-strong bg-bg")} />
                        {i < stages.length - 1 && <span className="absolute bottom-[-0.5rem] top-4 w-px bg-line" aria-hidden />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono text-2xs uppercase tracking-wide text-subtle">{kindLabel[st.kind]}</span>
                          {previews[st.at] && <EntityChip entity={previews[st.at]!} />}
                          <span className="text-[0.8125rem] text-fg">{st.title}</span>
                          {st.rules.map((r) => (
                            <span key={r} title={iface.rules.find((x) => x.id === r)?.text} className="cursor-help rounded-sm border border-line px-1 font-mono text-2xs text-muted">
                              {r}
                            </span>
                          ))}
                        </div>
                        {st.detail && <p className="mt-1 text-xs leading-relaxed text-muted">{st.detail}</p>}
                        {st.template && (
                          <pre tabIndex={0} className="mt-1.5 overflow-x-auto rounded-md border border-line bg-inset px-2.5 py-1.5 font-mono text-[0.72rem] leading-relaxed text-fg">
                            <Filled template={st.template} values={values} />
                          </pre>
                        )}
                      </div>
                    </li>
                  );
                })}
                {scenario.status >= 400 && err && (
                  <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 pt-1">
                    <span className="flex justify-center">
                      <CornerDownRight size={14} className="text-danger" aria-hidden />
                    </span>
                    <p className="text-xs leading-relaxed text-muted">
                      Stops here with <span className="font-mono text-danger">{scenario.status}</span>{" "}
                      <Link href={err.url} className="font-mono text-fg underline decoration-[var(--border-strong)] underline-offset-2">
                        {err.code}
                      </Link>
                      . {err.meaning}
                    </p>
                  </li>
                )}
              </ol>
            </div>
          )}
        </div>

        {/* Right: response */}
        <div className="min-w-0 px-4 py-4">
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={cn("font-mono text-xs font-medium", scenario.status >= 500 ? "text-danger" : scenario.status >= 400 ? "text-warn" : "text-ok")}>
              {scenario.status} {statusText(scenario.status)}
            </span>
            {scenario.latencyMs !== undefined && <span className="font-mono text-xs text-subtle">≈ {scenario.latencyMs} ms</span>}
            <div className="ml-auto flex rounded-md border border-line p-0.5 text-2xs" role="tablist" aria-label="Response view">
              {(["example", "schema"] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("rounded-[4px] px-2 py-0.5 capitalize transition-colors", view === v ? "bg-hover text-fg" : "text-subtle hover:text-fg")}>
                  {v}
                </button>
              ))}
            </div>
          </div>
          {scenario.note && <p className="mb-2 text-xs text-subtle">{scenario.note}</p>}
          {view === "example" ? (
            <div className="overflow-x-auto rounded-md border border-line bg-inset px-3 py-2.5 font-mono text-[0.75rem] leading-[1.7]">
              <JsonView value={body} fields={scenario.status < 400 ? iface.response.fields : []} selected={field} onSelect={setField} path="" depth={0} />
            </div>
          ) : (
            <SchemaView fields={iface.response.fields} selected={field} onSelect={setField} />
          )}
          {err && (
            <p className="mt-3 text-xs leading-relaxed text-muted">
              <Link href={err.url} className="font-mono text-fg underline decoration-[var(--border-strong)] underline-offset-2">
                {err.code}
              </Link>{" "}
              — causes, handling and diagnosis on the error page.
            </p>
          )}
          {props.coverage[scenario.id] && <Evidence coverage={props.coverage[scenario.id]!} />}
        </div>
      </div>
    </div>
  );
}

/** What backs this situation: its evidence level, the tests behind it and what would raise it. */
function Evidence({ coverage: c }: { coverage: WorkbenchCoverage }) {
  return (
    <div className="mt-4 border-t border-line pt-3 text-xs" data-evidence>
      <div className="flex items-center gap-2">
        <CoverageMeter coverage={c} />
        <span className="font-medium text-fg">
          Evidence {c.level} of {c.max} · {c.label}
        </span>
      </div>
      <p className="mt-1 leading-relaxed text-muted">{c.headline}</p>
      {c.tests.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-0.5">
          {c.tests.map((t) => (
            <li key={t.url} className="flex flex-wrap items-baseline gap-x-1.5">
              <Link href={t.url} className={cn("hover:underline", t.current ? "text-fg" : "text-subtle")}>
                {t.name}
              </Link>
              <span className={cn(t.current ? "text-subtle" : "text-warn")}>{t.summary}</span>
            </li>
          ))}
        </ul>
      )}
      {c.caveats.map((x) => (
        <p key={x} className="mt-1 text-warn">
          {x}
        </p>
      ))}
      {c.next && (
        <p className="mt-1.5 text-subtle">
          <span className="text-muted">Next level:</span> {c.next}
        </p>
      )}
    </div>
  );
}

function statusText(s: number) {
  return ({ 200: "OK", 201: "Created", 400: "Bad Request", 402: "Payment Required", 404: "Not Found", 409: "Conflict", 429: "Too Many Requests", 503: "Service Unavailable" } as Record<number, string>)[s] ?? "";
}

function JsonView({ value, fields, selected, onSelect, path, depth }: { value: unknown; fields: FieldDef[]; selected: string | null; onSelect: (p: string) => void; path: string; depth: number }) {
  const pad = { paddingLeft: `${depth * 1.1}rem` };
  if (Array.isArray(value)) {
    return (
      <>
        <span className="text-subtle">[</span>
        {value.map((item, i) => (
          <div key={i} style={{ paddingLeft: "1.1rem" }}>
            {item !== null && typeof item === "object" ? <JsonView value={item} fields={fields} selected={selected} onSelect={onSelect} path={path} depth={0} /> : <Scalar v={item} />}
            {i < value.length - 1 && <span className="text-subtle">,</span>}
          </div>
        ))}
        <span className="text-subtle">]</span>
      </>
    );
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return (
      <>
        <span className="text-subtle">{"{"}</span>
        {entries.map(([k, v], i) => {
          const def = fields.find((f) => f.name === k);
          const isArr = Array.isArray(v);
          const seg = `${k}${isArr && def ? "[]" : ""}`;
          const p = path ? `${path}.${seg}` : seg;
          const traceable = def && !def.fields.length;
          const isSel = selected === p;
          return (
            <div key={k} style={{ paddingLeft: "1.1rem" }}>
              {traceable ? (
                <button
                  type="button"
                  onClick={() => onSelect(p)}
                  title={def.description || "Trace this field"}
                  className={cn("-mx-1 rounded-[3px] px-1 text-left transition-colors", isSel ? "bg-accent-soft text-accent-text" : "text-[var(--viz-1)] hover:bg-hover")}
                >
                  "{k}"
                </button>
              ) : (
                <span className={def ? "text-[var(--viz-1)]" : "text-muted"}>"{k}"</span>
              )}
              <span className="text-subtle">: </span>
              {v !== null && typeof v === "object" ? (
                <JsonView value={v} fields={def?.fields ?? []} selected={selected} onSelect={onSelect} path={p} depth={0} />
              ) : (
                <>
                  <Scalar v={v} />
                  {v === null && def?.nullWhen && (
                    <button type="button" onClick={() => onSelect(def.fields.length ? `${p}.${def.fields[0]!.name}` : p)} className="ml-2 font-sans text-2xs text-warn underline decoration-dotted underline-offset-2" title={def.nullWhen}>
                      why null?
                    </button>
                  )}
                </>
              )}
              {i < entries.length - 1 && <span className="text-subtle">,</span>}
            </div>
          );
        })}
        <span className="text-subtle" style={pad}>
          {"}"}
        </span>
      </>
    );
  }
  return <Scalar v={value} />;
}

function Scalar({ v }: { v: unknown }) {
  if (v === null) return <span className="text-warn">null</span>;
  if (typeof v === "string") return <span className="text-[var(--viz-3)]">"{v}"</span>;
  if (typeof v === "number") return <span className="text-[var(--viz-2)]">{v}</span>;
  if (typeof v === "boolean") return <span className="text-[var(--viz-5)]">{String(v)}</span>;
  return <span>{String(v)}</span>;
}

function SchemaView({ fields, selected, onSelect, prefix = "", depth = 0 }: { fields: FieldDef[]; selected: string | null; onSelect: (p: string) => void; prefix?: string; depth?: number }) {
  return (
    <ul className={cn(depth === 0 && "rounded-md border border-line")}>
      {fields.map((f) => {
        const name = f.fields.length && (f.type.endsWith("[]") || f.type === "array") ? `${f.name}[]` : f.name;
        const p = prefix ? `${prefix}.${name}` : name;
        const origin = f.lineage.filter((h) => h.op === "source").map((h) => `${h.at}${h.field ? `.${h.field}` : ""}`);
        return (
          <li key={p} className={cn("border-b border-line last:border-0", depth > 0 && "border-0")}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-2.5 py-1.5" style={{ paddingLeft: `${0.625 + depth * 1}rem` }}>
              <div className="min-w-0">
                {f.fields.length ? (
                  <span className="font-mono text-xs text-fg">{name}</span>
                ) : (
                  <button type="button" onClick={() => onSelect(p)} className={cn("font-mono text-xs underline-offset-2 hover:underline", selected === p ? "text-accent-text" : "text-fg")}>
                    {name}
                  </button>
                )}
                <span className="ml-2 font-mono text-2xs text-subtle">
                  {f.type}
                  {f.nullable ? " | null" : ""}
                </span>
                {f.description && <p className="text-xs leading-relaxed text-muted">{f.description}</p>}
              </div>
              {origin.length > 0 && <span className="self-start whitespace-nowrap font-mono text-2xs text-subtle">← {origin.join(", ")}</span>}
            </div>
            {f.fields.length > 0 && <SchemaView fields={f.fields} selected={selected} onSelect={onSelect} prefix={p} depth={depth + 1} />}
          </li>
        );
      })}
    </ul>
  );
}

function Trace({ iface, previews, alsoFeeds, path, onClose, endpointId }: WorkbenchProps & { path: string; onClose: () => void }) {
  const def = findField(iface.response.fields, path);
  const close = useCallback(() => onClose(), [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  if (!def) return null;
  const hops = def.lineage;
  return (
    <div className="px-4 py-4" data-component="trace">
      <div className="mb-1 flex items-center gap-2">
        <button type="button" onClick={close} className="inline-flex items-center gap-1 text-xs text-subtle hover:text-fg">
          <ArrowLeft size={12} aria-hidden /> Request path
        </button>
        <button type="button" onClick={close} aria-label="Close trace" className="ml-auto rounded p-0.5 text-subtle hover:bg-hover hover:text-fg">
          <X size={14} />
        </button>
      </div>
      <h3 className="font-mono text-[0.9375rem] text-fg">
        <span className="text-subtle">response.</span>
        {path}
      </h3>
      <p className="mt-0.5 font-mono text-2xs text-subtle">
        {def.type}
        {def.nullable ? " | null" : ""}
      </p>
      {def.description && <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">{def.description}</p>}
      {def.nullWhen && (
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
          <span className="text-warn">Null when </span>
          {def.nullWhen.charAt(0).toLowerCase() + def.nullWhen.slice(1)}
        </p>
      )}
      {hops.length ? (
        <ol className="mt-5">
          {hops.map((h, i) => {
            const isSource = h.op === "source";
            const feeds = h.field ? (alsoFeeds[`${h.at}.${h.field}`] ?? []).filter((x) => x.key !== `${endpointId}:${path}`) : [];
            return (
              <li key={`${h.at}-${h.field}-${i}`} className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0">
                <span className="relative flex justify-center">
                  <span className={cn("mt-1.5 size-2.5 rounded-full border-2", isSource ? "border-fg bg-fg" : "border-line-strong bg-bg")} />
                  {i < hops.length - 1 && <span className="absolute bottom-[-0.375rem] top-5 w-px bg-line-strong" aria-hidden />}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={cn("font-mono text-2xs uppercase tracking-wide", isSource ? "text-fg" : "text-subtle")}>{opLabel[h.op]}</span>
                    {previews[h.at] && <EntityChip entity={previews[h.at]!} detail={h.field} />}
                    {h.field && <code className="font-mono text-xs text-accent-text">{h.field}</code>}
                  </div>
                  {h.code && <pre tabIndex={0} className="mt-1.5 overflow-x-auto rounded-md border border-line bg-inset px-2.5 py-1.5 font-mono text-[0.72rem] leading-relaxed text-fg">{h.code}</pre>}
                  {h.note && <p className="mt-1 text-xs leading-relaxed text-muted">{h.note}</p>}
                  {feeds.length > 0 && (
                    <p className="mt-1.5 text-2xs leading-relaxed text-subtle">
                      Also feeds{" "}
                      {feeds.slice(0, 4).map((x, j) => (
                        <Fragment key={x.url}>
                          {j > 0 && ", "}
                          <Link href={x.url} className="text-muted hover:text-fg hover:underline">
                            {x.label}
                          </Link>
                        </Fragment>
                      ))}
                      {feeds.length > 4 && ` and ${feeds.length - 4} more`}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-5 text-[0.8125rem] text-warn">The origin of this field has not been recorded.</p>
      )}
    </div>
  );
}

export function fillTemplate(template: string, values: Record<string, string>) {
  return fill(template, values);
}
