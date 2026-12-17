import { ArrowRight, Footprints } from "lucide-react";
import Link from "next/link";
import { topologyFromCatalog } from "../../components/architecture/from-catalog";
import { TopologyView } from "../../components/architecture/topology-view";
import { type WorkbenchCoverage, type WorkbenchError, Workbench } from "../../components/endpoint/workbench";
import type { Entity } from "../../content/catalog";
import { walkFields } from "../../content/graph";
import { COVERAGE_LABELS } from "../../content/knowledge";
import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import type { Block } from "./block";
import { EntityChip } from "./chip";
import { SourceLine, StateDot, StateLabel } from "./evidence";
import { type DossierContext, ImpactPath } from "./dossier";
import { EditLink, Eyebrow, impactTone, Ledger, Method, preview, previewMap, Section, StatusCode } from "./parts";
import { RefChip } from "./sections-ops";
import { hasLifecycle } from "../lifecycle/lifecycle-page";

function storedIn(source: Source, e: Entity) {
  const r = e.outgoing.find((x) => x.type === "storedIn");
  return r ? source.catalog.entities.get(r.target) : undefined;
}

/** Endpoints related to an entity: served, routed, or part of an API. */
function endpointsOf(source: Source, e: Entity) {
  return e.incoming
    .filter((r) => r.type === "servedBy" || r.type === "routedThrough" || r.type === source.project.config.catalog.membershipRelation)
    .map((r) => source.catalog.entities.get(r.source)!)
    .filter((x, i, all) => x.interface && all.indexOf(x) === i);
}

function EndpointList({ source, endpoints }: { source: Source; endpoints: Entity[] }) {
  return (
    <ul className="rounded-lg border border-line">
      {endpoints.map((ep) => {
        const api = ep.interface!;
        const covered = api.scenarios.filter((s) => source.graph.testsCovering(`${ep.id}#${s.id}`).length).length;
        const fields = walkFields(api.response.fields).filter((f) => !f.field.fields.length);
        const traced = fields.filter((f) => f.field.lineage.length).length;
        return (
          <li key={ep.id} className="border-b border-line last:border-0">
            <Link href={ep.url} className="group grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1 px-4 py-3 transition-colors hover:bg-inset md:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2.5">
                  <Method method={api.method} className="w-10 shrink-0" />
                  <span className="truncate font-mono text-[0.8125rem] text-fg">{api.path}</span>
                </div>
                <p className="mt-0.5 pl-[3.125rem] text-xs text-muted">{ep.name}</p>
              </div>
              <div className="flex items-center gap-4 pl-[3.125rem] font-mono text-2xs tabular-nums text-subtle md:pl-0">
                <span title="Scenarios covered by tests">
                  {covered}/{api.scenarios.length} tested
                </span>
                <span title="Response fields with a recorded origin">
                  {traced}/{fields.length} traced
                </span>
                <span>{api.errors.length} errors</span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function InterfaceSection(ctx: DossierContext): Block | null {
  const { source, entity: e } = ctx;
  if (e.interface) return { id: "interface", label: "Interface", meta: `${e.interface.scenarios.length}`, render: (i) => <EndpointInterface ctx={ctx} index={i} /> };
  const endpoints = endpointsOf(source, e);
  if (!endpoints.length) return null;
  return {
    id: "interface",
    label: "Interface",
    meta: String(endpoints.length),
    render: (index) => (
      <Section id="interface" index={index} title="Interface" lead={`${endpoints.length === 1 ? "One endpoint goes" : `${endpoints.length} endpoints go`} through ${e.name}. Open one to compose a request and trace its response.`}>
        <EndpointList source={source} endpoints={endpoints} />
      </Section>
    ),
  };
}

function EndpointInterface({ ctx, index }: { ctx: DossierContext; index: number }) {
  const { source, entity: e } = ctx;
  const api = e.interface!;
  const linkId = `endpoint-${e.id}`;
  const drawnAs: Record<string, string> = {};
  const involved = new Set<string>();
  const note = (id: string) => {
    const ent = source.catalog.entities.get(id);
    if (!ent) return;
    if (ent.typeConfig.inTopology) involved.add(id);
    else {
      const db = storedIn(source, ent);
      if (db) {
        drawnAs[id] = db.id;
        involved.add(db.id);
      }
    }
  };
  for (const st of api.pipeline) note(st.at);
  for (const { field } of walkFields(api.response.fields)) for (const h of field.lineage) note(h.at);
  const spec = topologyFromCatalog(source.catalog, source.project.config, { include: [...involved], title: "Everything this endpoint touches" });
  const entityUrls = Object.fromEntries([...source.catalog.entities.values()].map((x) => [x.id, x.url]));

  const errors: Record<string, WorkbenchError> = {};
  for (const id of new Set([...api.errors, ...api.scenarios.map((s) => s.error).filter((x): x is string => !!x)])) {
    const err = source.catalog.entities.get(id)!;
    errors[id] = { id, code: err.error!.code, status: err.error!.status, meaning: err.error!.meaning, example: err.error!.example, url: err.url };
  }
  const alsoFeeds: Record<string, { label: string; url: string; key: string }[]> = {};
  for (const { field } of walkFields(api.response.fields)) {
    for (const h of field.lineage) {
      if (!h.field) continue;
      const key = `${h.at}.${h.field}`;
      alsoFeeds[key] = (source.graph.lineageUsages.get(key) ?? [])
        .map((u) => ({ label: `${u.endpoint.interface?.method ?? ""} ${u.endpoint.name} › ${u.fieldPath}`.trim(), url: `${u.endpoint.url}?field=${encodeURIComponent(u.fieldPath)}#interface`, key: `${u.endpoint.id}:${u.fieldPath}` }))
        .filter((x, i, all) => all.findIndex((y) => y.key === x.key) === i);
    }
  }
  const coverage: Record<string, WorkbenchCoverage> = {};
  for (const s of api.scenarios) {
    const c = source.knowledge.coverage(e, s);
    coverage[s.id] = {
      level: c.level,
      max: c.max,
      label: COVERAGE_LABELS[c.level]!,
      headline: c.headline,
      next: c.next,
      caveats: c.caveats,
      missing: c.missing,
      tests: c.tests.map((t) => ({ name: t.test.name, url: `${t.owner.url}#test-${t.test.id}`, summary: t.summary, current: t.current })),
    };
  }
  // A rule is verified when a current test asserts it.
  const ruleEvidence = (ruleId: string) => {
    for (const { test, owner } of source.graph.tests.values()) {
      if (!test.asserts.includes(ruleId) || !test.covers.some((c) => c.startsWith(`${e.id}#`))) continue;
      const ev = source.knowledge.testEvidence(test, owner);
      if (ev.current) return { test, owner, ev };
    }
    return undefined;
  };

  return (
    <Section
      id="interface"
      index={index}
      title="Interface"
      lead="Compose a request, pick a situation, and follow it through the system. Select any response field to see where its value comes from."
      actions={<EditLink source={source} file={e.file} line={e.lines.interface} />}
    >
      <SourceLine section={source.knowledge.section(e, "interface")} />
      {hasLifecycle(e) && (
        <Link href={`${e.url}lifecycle/`} className="group mb-5 flex items-center gap-3 rounded-lg border border-line px-4 py-3 transition-colors hover:border-line-strong hover:bg-hover">
          <Footprints size={16} className="shrink-0 text-subtle" aria-hidden />
          <span className="min-w-0 flex-1 text-[0.8125rem] leading-relaxed">
            <span className="font-medium text-fg">Step through what happens to one request</span>
            <span className="block text-muted">
              {api.scenarios.length} situations, from a warm cache to {api.scenarios.filter((s) => s.group === "failure" || s.failureOf).length ? "dependency failures" : "edge cases"}
              {api.scenarios.some((s) => s.group === "load") ? " and concurrent load" : ""}: the data at every step, cache state before and after, and what was recorded versus predicted.
            </span>
          </span>
          <ArrowRight size={14} className="shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      )}
      {spec.nodes.length > 1 && (
        <div className="mb-5">
          <TopologyView spec={spec} entityUrls={entityUrls} linkId={linkId} height={Math.min(360, 130 + spec.nodes.length * 26)} />
        </div>
      )}
      <Workbench
        endpointId={e.id}
        baseUrl="https://api.halden.example"
        iface={api}
        previews={previewMap(source)}
        errors={errors}
        drawnAs={drawnAs}
        alsoFeeds={alsoFeeds}
        coverage={coverage}
        linkId={linkId}
      />
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
        {api.rules.length > 0 && (
          <div>
            <Eyebrow>Business rules</Eyebrow>
            <ul>
              {api.rules.map((r) => {
                const proof = ruleEvidence(r.id);
                return (
                  <li key={r.id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-2 border-b border-line py-2.5 last:border-0">
                    <span className="font-mono text-xs text-subtle">{r.id}</span>
                    <div className="text-[0.8125rem] leading-relaxed text-muted">
                      {r.text}
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-subtle">
                        {r.at && source.catalog.entities.get(r.at) && (
                          <span>
                            Enforced in <EntityChip entity={preview(source.catalog.entities.get(r.at)!)} plain />
                          </span>
                        )}
                        {proof ? (
                          <StateLabel state="verified">
                            Asserted by{" "}
                            <Link href={`${proof.owner.url}#test-${proof.test.id}`} className="text-muted underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                              {proof.test.name}
                            </Link>
                            , {proof.ev.summary}
                          </StateLabel>
                        ) : (
                          <StateLabel state="declared">No current test asserts it</StateLabel>
                        )}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div>
          <Eyebrow>Parameters</Eyebrow>
          <ul>
            {api.params.map((p) => (
              <li key={p.name} className="border-b border-line py-2.5 last:border-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <code className="font-mono text-xs text-fg">{p.name}</code>
                  <span className="text-2xs text-subtle">
                    {p.in} · {p.type}
                    {p.values ? ` (${p.values.join(" | ")})` : ""}
                    {p.required ? " · required" : p.default !== undefined ? ` · default ${p.default}` : ""}
                  </span>
                </div>
                {p.description && <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-muted">{p.description}</p>}
                {(p.pattern || p.min !== undefined) && (
                  <p className="mt-0.5 font-mono text-2xs text-subtle">
                    {p.pattern && `pattern ${p.pattern}`}
                    {p.min !== undefined && `range ${p.min}–${p.max ?? "∞"}`}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <Eyebrow className="mt-8">Errors</Eyebrow>
          <ul className="flex flex-col gap-1.5">
            {api.errors.map((id) => {
              const err = source.catalog.entities.get(id)!;
              return (
                <li key={id} className="flex items-baseline gap-2.5 text-[0.8125rem]">
                  <StatusCode status={err.error!.status ?? 0} />
                  <EntityChip entity={preview(err)} />
                  <span className="truncate text-xs text-muted">{err.summary}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Section>
  );
}

export function DataSection(ctx: DossierContext): Block | null {
  const { source, entity: e } = ctx;
  if (e.columns) return { id: "data", label: "Columns", meta: String(e.columns.length), render: (i) => <TableData ctx={ctx} index={i} /> };
  const tables = e.incoming.filter((r) => r.type === "storedIn").map((r) => source.catalog.entities.get(r.source)!);
  if (tables.length) {
    return {
      id: "data",
      label: "Tables",
      meta: String(tables.length),
      render: (index) => (
        <Section id="data" index={index} title="Tables" lead={`What ${e.name} stores, and which API fields expose it.`}>
          <ul className="rounded-lg border border-line">
            {tables.map((t) => {
              const usages = source.graph.lineageUsages.get(t.id) ?? [];
              const endpoints = [...new Set(usages.map((u) => u.endpoint.name))];
              return (
                <li key={t.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[14rem_minmax(0,1fr)_auto]">
                  <Link href={t.url} className="font-mono text-[0.8125rem] text-fg hover:underline">
                    {t.name}
                  </Link>
                  <span className="text-xs leading-relaxed text-muted">{t.summary}</span>
                  <span className="font-mono text-2xs text-subtle">
                    {t.columns?.length ?? 0} columns · {usages.length ? `feeds ${endpoints.length} endpoint${endpoints.length > 1 ? "s" : ""}` : "not exposed"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      ),
    };
  }
  return null;
}

function TableData({ ctx, index }: { ctx: DossierContext; index: number }) {
  const { source, entity: e } = ctx;
  const db = storedIn(source, e);
  return (
    <Section
      id="data"
      index={index}
      title="Columns"
      lead={
        <>
          Stored in {db ? <EntityChip entity={preview(db)} plain /> : "an unrecorded database"}. For each column, the API fields that ultimately read it.
        </>
      }
      actions={<EditLink source={source} file={e.file} line={e.lines.columns} />}
    >
      <SourceLine section={source.knowledge.section(e, "columns")} />
      <ul className="border-t border-line">
        {e.columns!.map((c) => {
          const usages = source.graph.lineageUsages.get(`${e.id}.${c.name}`) ?? [];
          const drift = e.provenance.drift.filter((d) => d.path.startsWith(`columns[${c.name}].`));
          const logicalRef = c.references && e.provenance.declared.has(`columns[${c.name}].references`);
          const ref = c.references ? source.catalog.entities.get(c.references.split(".")[0]!) : undefined;
          return (
            <li key={c.name} id={`col-${c.name}`} className="grid grid-cols-[minmax(0,1fr)] scroll-mt-28 gap-x-6 gap-y-1.5 border-b border-line py-3 md:grid-cols-[13rem_minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <code className="font-mono text-[0.8125rem] text-fg">{c.name}</code>
                <div className="mt-0.5 flex flex-wrap gap-x-2 font-mono text-2xs text-subtle">
                  <span>{c.type}</span>
                  {c.key && <span className="text-accent-text">{c.key} key</span>}
                  {c.nullable && <span>nullable</span>}
                  {c.pii && <span className="text-warn">personal data</span>}
                </div>
              </div>
              <div className="text-[0.8125rem] leading-relaxed text-muted">
                {c.description || <span className="text-subtle">No description.</span>}
                {drift.map((d) => (
                  <span key={d.path} className="mt-1.5 flex items-start gap-1.5 text-xs text-warn" data-drift>
                    <StateDot state="unknown" className="mt-[3px]" />
                    <span>
                      Disputed: written as {d.path.split(".").at(-1)} {JSON.stringify(d.authored)}, but {d.origin.source} says {JSON.stringify(d.imported)}.
                    </span>
                  </span>
                ))}
                {ref && (
                  <span className="mt-1 block text-xs text-subtle">
                    {logicalRef ? "Logically references " : "References "}
                    <Link href={`${ref.url}#col-${c.references!.split(".")[1]}`} className="font-mono text-muted hover:text-fg">
                      {ref.name}.{c.references!.split(".")[1]}
                    </Link>
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1">
                {usages.length ? (
                  usages.map((u) => (
                    <Link key={`${u.endpoint.id}:${u.fieldPath}`} href={`${u.endpoint.url}?field=${encodeURIComponent(u.fieldPath)}#interface`} className="group flex items-baseline gap-2 text-xs">
                      <Method method={u.endpoint.interface?.method} className="text-[0.65rem]" />
                      <span className="text-muted group-hover:text-fg">{u.endpoint.name}</span>
                      <code className="font-mono text-accent-text">{u.fieldPath}</code>
                      <span className="text-2xs text-subtle">{u.hop.op === "source" ? "" : u.hop.op}</span>
                    </Link>
                  ))
                ) : (
                  <span className="text-xs text-subtle">Not exposed through any documented endpoint.</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function ErrorSections(ctx: DossierContext): Block[] {
  const { source, entity: e } = ctx;
  const er = e.error!;
  const endpoints = source.graph.endpointsReturning(e.id);
  const relations = source.graph.relationsSurfacing(e.id);
  const raisedBy = e.outgoing.filter((r) => r.type === "raisedBy").map((r) => source.catalog.entities.get(r.target)!);
  const blocks: Block[] = [
    {
      id: "meaning",
      label: "Meaning",
      render: (index) => (
        <Section id="meaning" index={index} title="What it means" actions={<EditLink source={source} file={e.file} line={e.lines.error} />}>
          <p className="max-w-[46rem] text-[1.0625rem] leading-relaxed text-fg">{er.meaning}</p>
          <div className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
            <Ledger
              rows={[
                { label: "Code", value: <code className="font-mono text-xs">{er.code}</code> },
                ...(er.status ? [{ label: "HTTP status", value: <StatusCode status={er.status} /> }] : []),
                ...(er.grpc ? [{ label: "gRPC status", value: <code className="font-mono text-xs">{er.grpc}</code> }] : []),
                { label: "Retryable", value: er.retryable ? <span className="text-ok">Yes</span> : "No" },
                ...(raisedBy.length ? [{ label: "Raised by", value: <span className="flex flex-wrap gap-1">{raisedBy.map((x) => <EntityChip key={x.id} entity={preview(x)} />)}</span> }] : []),
              ]}
            />
            <div className="flex flex-col gap-5 text-[0.8125rem] leading-relaxed">
              {er.handling && (
                <div>
                  <Eyebrow>How Halden handles it</Eyebrow>
                  <p className="text-muted">{er.handling}</p>
                </div>
              )}
              {er.clientAction && (
                <div>
                  <Eyebrow>What callers should do</Eyebrow>
                  <p className="text-muted">{er.clientAction}</p>
                </div>
              )}
            </div>
          </div>
          {er.causes.length > 0 && (
            <div className="mt-9">
              <Eyebrow>Known causes</Eyebrow>
              <ul>
                {er.causes.map((c) => {
                  const at = c.at ? source.catalog.entities.get(c.at) : undefined;
                  return (
                    <li key={c.text} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1 border-b border-line py-2.5 last:border-0 md:grid-cols-[minmax(0,1fr)_14rem]">
                      <span className="text-[0.8125rem] leading-relaxed text-muted">{c.text}</span>
                      <span>{at && <EntityChip entity={preview(at)} />}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {er.example !== undefined && (
            <div className="mt-9">
              <Eyebrow>Response body</Eyebrow>
              <pre tabIndex={0} className="overflow-x-auto rounded-md border border-line bg-inset px-3 py-2.5 font-mono text-[0.75rem] leading-relaxed text-fg">{JSON.stringify(er.example, null, 2)}</pre>
            </div>
          )}
        </Section>
      ),
    },
  ];
  if (endpoints.length || relations.length) {
    blocks.push({
      id: "surfaces",
      label: "Where it surfaces",
      meta: String(endpoints.length + relations.length),
      render: (index) => (
        <Section id="surfaces" index={index} title="Where it surfaces" lead="The requests that can return it and the dependency failures that produce it.">
          <div className="grid gap-10">
            {endpoints.length > 0 && (
              <div>
                <Eyebrow>Returned by</Eyebrow>
                <ul className="rounded-lg border border-line">
                  {endpoints.map((ep) => {
                    const scenarios = ep.interface!.scenarios.filter((s) => s.error === e.id);
                    return (
                      <li key={ep.id} className="border-b border-line px-4 py-3 last:border-0">
                        <div className="flex items-baseline gap-2.5">
                          <Method method={ep.interface!.method} />
                          <Link href={ep.url} className="font-mono text-[0.8125rem] text-fg hover:underline">
                            {ep.interface!.path}
                          </Link>
                        </div>
                        {scenarios.map((s) => (
                          <Link key={s.id} href={`${ep.url}?scenario=${s.id}#interface`} className="mt-1.5 block text-xs leading-relaxed text-muted hover:text-fg">
                            <span className="text-fg">{s.label}.</span> {s.when}
                          </Link>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {relations.length > 0 && (
              <div>
                <Eyebrow>Produced when a dependency fails</Eyebrow>
                <ul>
                  {relations.map((r) => {
                    const src = source.catalog.entities.get(r.source)!;
                    const tgt = source.catalog.entities.get(r.target)!;
                    return (
                      <li key={`${r.source}:${r.target}`} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1 border-b border-line py-2.5 last:border-0 md:grid-cols-[18rem_minmax(0,1fr)]">
                        <span className="flex flex-wrap items-center gap-1.5 text-xs text-subtle">
                          <EntityChip entity={preview(src)} /> {r.label} <EntityChip entity={preview(tgt)} />
                        </span>
                        <span className="text-[0.8125rem] leading-relaxed text-muted">{r.failure?.behaviour}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </Section>
      ),
    });
  }
  return blocks;
}

export function CapabilitySections(ctx: DossierContext): Block[] {
  const { source, entity: e } = ctx;
  const capRel = source.project.config.catalog.capabilityRelation;
  const supporters = e.incoming.filter((r) => r.type === capRel).map((r) => source.catalog.entities.get(r.source)!);
  const threats: { entity: Entity; state: "down" | "degraded" | "delayed"; path: string[] }[] = [];
  for (const cand of source.catalog.entities.values()) {
    if (cand.id === e.id || cand.interface || cand.type === source.project.config.catalog.capabilityType || cand.error || cand.columns) continue;
    const hit = source.graph.impact(cand.id).find((n) => n.id === e.id);
    if (hit && hit.state !== "contained") threats.push({ entity: cand, state: hit.state, path: hit.path });
  }
  const order = { down: 0, degraded: 1, delayed: 2 };
  threats.sort((a, b) => order[a.state] - order[b.state] || a.path.length - b.path.length);
  return [
    {
      id: "delivery",
      label: "Delivered by",
      meta: String(supporters.length),
      render: (index) => (
        <Section id="delivery" index={index} title="How it is delivered" lead="The endpoints customers call for this capability, and the services behind them.">
          <ul className="rounded-lg border border-line">
            {supporters.map((s) => {
              const behind = s.outgoing.filter((r) => r.type === "servedBy" || r.type === "routedThrough").map((r) => source.catalog.entities.get(r.target)!);
              return (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1.5 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <Link href={s.url} className="min-w-0">
                    <span className="flex items-baseline gap-2.5">
                      <Method method={s.interface?.method} />
                      <span className="truncate font-mono text-[0.8125rem] text-fg hover:underline">{s.interface?.path ?? s.name}</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">{s.name}</span>
                  </Link>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {behind.map((b) => (
                      <EntityChip key={b.id} entity={preview(b)} />
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      ),
    },
    {
      id: "threats",
      label: "What can break it",
      meta: String(threats.length),
      render: (index) => (
        <Section id="threats" index={index} title="What can break it" lead={`Every component whose failure reaches ${e.name}, computed from recorded failure behaviour.`}>
          <ul>
            {threats.map((t) => (
              <li key={t.entity.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1 border-b border-line py-2.5 last:border-0 md:grid-cols-[6.5rem_14rem_minmax(0,1fr)]">
                <span className={cn("flex items-center gap-2 text-xs font-medium", impactTone[t.state].text)}>
                  <span className={cn("size-1.5 rounded-full", impactTone[t.state].dot)} aria-hidden />
                  {t.state === "down" ? "Breaks it" : t.state === "degraded" ? "Degrades it" : "Delays it"}
                </span>
                <span>
                  <EntityChip entity={preview(t.entity)} />
                </span>
                <span className="flex items-center gap-3">
                  <ImpactPath source={source} path={t.path} />
                  <Link href={`/impact/?failed=${t.entity.id}`} className="ml-auto shrink-0 text-2xs text-subtle hover:text-fg">
                    Simulate
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ),
    },
  ];
}

