import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { Entity, Relation } from "../../content/catalog";
import type { Gap, ImpactNode } from "../../content/graph";
import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";
import { EntityNeighbourhood } from "../catalog/neighbourhood";
import { ExperimentPage } from "../experiment/experiment-page";
import type { Block } from "./block";
import { EntityChip } from "./chip";
import { StateLabel } from "./evidence";
import { experimentsTesting } from "./claims";
import { type Lens, LensRail } from "./lens-rail";
import { daysAgo, EditLink, Eyebrow, formatDate, impactTone, Ledger, onFailureLabel, preview, Section } from "./parts";
import { CapabilitySections, DataSection, ErrorSections, InterfaceSection } from "./sections-kinds";
import { DevelopSection, EvolveSection, OperateSection, VerifySection } from "./sections-ops";
import { AnatomySection, CacheKeysSection, ClaimsSection } from "./sections-knowledge";

export interface DossierContext {
  source: Source;
  entity: Entity;
  gaps: Gap[];
  now: Date;
}


const lifecycleDot: Record<string, string> = { production: "bg-ok", beta: "bg-accent", experimental: "bg-warn", deprecated: "bg-danger", retired: "bg-line-strong" };

function isOperational(e: Entity) {
  return ["service", "gateway", "worker", "database", "cache", "topic", "external", "client"].includes(e.typeConfig.diagramKind ?? "");
}

export function dependencyRelations(source: Source, e: Entity) {
  const { membershipRelation, capabilityRelation } = source.project.config.catalog;
  return {
    out: e.outgoing.filter((r) => r.type !== membershipRelation && r.type !== capabilityRelation && (r.edge !== "none" || r.failure)),
    in: e.incoming.filter((r) => r.type !== membershipRelation && r.type !== capabilityRelation && (r.edge !== "none" || r.failure)),
  };
}

/** Capabilities an entity contributes to, directly or through the endpoints it serves. */
export function capabilitiesOf(source: Source, e: Entity): { capability: Entity; via?: Entity }[] {
  const capRel = source.project.config.catalog.capabilityRelation;
  const out: { capability: Entity; via?: Entity }[] = [];
  const seen = new Set<string>();
  for (const r of e.outgoing) {
    if (r.type === capRel && !seen.has(r.target)) {
      seen.add(r.target);
      out.push({ capability: source.catalog.entities.get(r.target)! });
    }
  }
  for (const r of e.incoming) {
    if (r.type !== "servedBy" && r.type !== "routedThrough") continue;
    const ep = source.catalog.entities.get(r.source)!;
    for (const c of ep.outgoing) {
      if (c.type === capRel && !seen.has(c.target)) {
        seen.add(c.target);
        out.push({ capability: source.catalog.entities.get(c.target)!, via: ep });
      }
    }
  }
  return out;
}

export function Dossier({ source, entity }: { source: Source; entity: Entity }) {
  if (entity.experiment) return <ExperimentPage source={source} entity={entity} />;
  const now = source.asOf;
  const gaps = source.gaps().filter((g) => g.subject.url === entity.url);
  const ctx: DossierContext = { source, entity, gaps, now };
  const blocks: Block[] = [];
  const deps = dependencyRelations(source, entity);

  blocks.push({ id: "overview", label: "Overview", gapCategories: ["ownership", "documentation", "freshness", "provenance"], render: (i) => <OverviewSection ctx={ctx} index={i} /> });

  if (entity.error) blocks.push(...ErrorSections(ctx));
  if (entity.type === source.project.config.catalog.capabilityType) blocks.push(...CapabilitySections(ctx));

  const iface = InterfaceSection(ctx);
  if (iface) blocks.push({ ...iface, gapCategories: ["lineage"] });

  const data = DataSection(ctx);
  if (data) blocks.push(data);
  const keys = CacheKeysSection(ctx);
  if (keys) blocks.push(keys);
  const anatomy = AnatomySection(ctx);
  if (anatomy) blocks.push(anatomy);

  if (deps.out.length || deps.in.length) {
    blocks.push({
      id: "dependencies",
      label: "Dependencies",
      meta: `${deps.out.length} · ${deps.in.length}`,
      gapCategories: ["behaviour"],
      render: (i) => <DependenciesSection ctx={ctx} index={i} />,
    });
  }

  if (isOperational(entity) && deps.in.length) {
    const impact = source.graph.impact(entity.id).filter((n) => n.id !== entity.id);
    if (impact.length) blocks.push({ id: "failure", label: "If it fails", meta: String(impact.filter((n) => n.state !== "contained").length), render: (i) => <FailureSection ctx={ctx} index={i} impact={impact} /> });
  }

  const claims = ClaimsSection(ctx);
  if (claims) blocks.push(claims);

  const operate = OperateSection(ctx);
  if (operate) blocks.push({ ...operate, gapCategories: ["observability"] });
  const develop = DevelopSection(ctx);
  if (develop) blocks.push(develop);
  const verify = VerifySection(ctx);
  if (verify) blocks.push({ ...verify, gapCategories: ["verification"] });
  const evolve = EvolveSection(ctx);
  if (evolve) blocks.push(evolve);

  const lenses: Lens[] = blocks.map((b) => ({
    id: b.id,
    label: b.label,
    meta: b.meta,
    gaps: b.gapCategories ? gaps.filter((g) => b.gapCategories!.includes(g.category)).length : 0,
  }));

  return (
    <div className="mx-auto w-full max-w-[84rem] px-4 pb-28 pt-8 md:px-6">
      <DossierHeader ctx={ctx} />
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-12 lg:grid-cols-[11.5rem_minmax(0,1fr)]">
        <aside className="sticky top-14 z-10 -mx-4 mb-4 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur lg:top-24 lg:mx-0 lg:mb-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <LensRail lenses={lenses} />
          {gaps.length > 0 && (
            <Link href={`/health/?subject=${entity.id}`} className="mt-5 hidden items-center gap-2 border-l border-line py-1 pl-3.5 text-xs text-subtle transition-colors hover:text-fg lg:flex">
              <span className="size-1.5 rounded-full bg-warn" aria-hidden />
              {gaps.length} knowledge gap{gaps.length > 1 ? "s" : ""}
            </Link>
          )}
        </aside>
        <div className="min-w-0">
          {blocks.map((b, i) => (
            <Fragment key={b.id}>{b.render(i + 1)}</Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DossierHeader({ ctx }: { ctx: DossierContext }) {
  const { source, entity: e, now } = ctx;
  const caps = capabilitiesOf(source, e);
  const oncall = e.fields.oncall;
  const tier = e.fields.tier;
  const age = e.lastVerified ? daysAgo(e.lastVerified, now) : undefined;
  const stale = age !== undefined && age > source.project.config.verifyAfterDays;
  return (
    <header>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[0.8125rem] text-subtle">
        <Link href="/catalog/" className="hover:text-fg">
          Catalog
        </Link>
        <ChevronRight size={12} className="opacity-60" aria-hidden />
        <Link href={`/catalog/${e.type}/`} className="hover:text-fg">
          {e.typeConfig.plural}
        </Link>
        <ChevronRight size={12} className="opacity-60" aria-hidden />
        <span className="text-muted">{e.name}</span>
      </nav>
      <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-subtle">
        <Icon name={e.typeConfig.icon} size={14} />
        <span>{e.typeConfig.label}</span>
        <span className="opacity-40">/</span>
        <code className="font-mono text-xs">{e.id}</code>
        {e.lifecycle && (
          <>
            <span className="opacity-40">/</span>
            <span className="inline-flex items-center gap-1.5 capitalize">
              <span className={cn("size-1.5 rounded-full", lifecycleDot[e.lifecycle])} aria-hidden />
              {e.lifecycle}
            </span>
          </>
        )}
      </div>
      <h1 className="mt-2 flex flex-wrap items-baseline gap-x-3 [overflow-wrap:anywhere] [&>*]:min-w-0 text-[1.75rem] sm:text-[2.125rem] font-semibold leading-[1.1] tracking-[-0.026em]">
        {e.interface?.method && <span className="font-mono text-[1.25rem] font-semibold text-accent-text">{e.interface.method}</span>}
        {e.name}
      </h1>
      {e.interface && <p className="mt-2 font-mono text-[0.9375rem] text-muted">{e.interface.path}</p>}
      {e.summary && <p className="mt-4 max-w-[48rem] text-[1.0625rem] leading-relaxed text-muted">{e.summary}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-line py-3 text-[0.8125rem]">
        {e.owner && (
          <span title={e.provenance.derived.has("owner") ? `From ${e.provenance.derived.get("owner")!.source} (CODEOWNERS)` : "Written in the catalog"}>
            <span className="text-subtle">Owner </span>
            <span className="text-fg">{e.owner}</span>
            {e.provenance.derived.has("owner") && <span className="ml-1.5 text-2xs text-subtle">CODEOWNERS</span>}
          </span>
        )}
        {oncall && (
          <span>
            <span className="text-subtle">On-call </span>
            <code className="font-mono text-xs text-fg">{String(oncall)}</code>
          </span>
        )}
        {tier && (
          <span>
            <span className="text-subtle">Tier </span>
            <span className="capitalize text-fg">{String(tier)}</span>
          </span>
        )}
        {!e.experiment && <span className={cn(stale ? "text-warn" : age === undefined ? "text-subtle" : "text-fg")}>
          <span className="text-subtle">Verified </span>
          {e.lastVerified ? (
            <time dateTime={e.lastVerified} title={formatDate(e.lastVerified)}>
              {age === 0 ? "today" : `${age} day${age === 1 ? "" : "s"} ago`}
            </time>
          ) : (
            "never"
          )}
        </span>}
        <span className="ml-auto">
          <EditLink source={source} file={e.file} line={e.lines._start} label={e.file.replace(/^content\//, "")} />
        </span>
      </div>
      {caps.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.8125rem] text-subtle">
          Supports
          {caps.map(({ capability, via }, i) => (
            <span key={capability.id} className="inline-flex items-center gap-1.5">
              <EntityChip entity={preview(capability)} />
              {via && (
                <span>
                  through <EntityChip entity={preview(via)} plain />
                </span>
              )}
              {i < caps.length - 1 && <span>,</span>}
            </span>
          ))}
        </p>
      )}
    </header>
  );
}

function OverviewSection({ ctx, index }: { ctx: DossierContext; index: number }) {
  const { source, entity: e } = ctx;
  const fields = e.typeConfig.fields.filter((f) => e.fields[f.key] !== undefined && f.key !== "oncall" && f.key !== "tier");
  const docs = source.graph.docsFor(e.id);
  return (
    <Section id="overview" index={index} title="Overview" actions={<EditLink source={source} file={e.file} line={e.lines.purpose ?? e.lines.summary} />}>
      {e.purpose && <p className="max-w-[46rem] text-[1.125rem] leading-[1.6] text-fg">{e.purpose}</p>}
      {(e.responsibilities.length > 0 || e.nonGoals.length > 0) && (
        <div className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-8 sm:grid-cols-2">
          {e.responsibilities.length > 0 && (
            <div>
              <Eyebrow>Responsible for</Eyebrow>
              <ul className="flex flex-col gap-2 text-[0.875rem] leading-relaxed text-muted">
                {e.responsibilities.map((r) => (
                  <li key={r} className="flex gap-2.5">
                    <span className="mt-[0.6rem] h-px w-2.5 shrink-0 bg-fg/50" aria-hidden />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {e.nonGoals.length > 0 && (
            <div>
              <Eyebrow>Not responsible for</Eyebrow>
              <ul className="flex flex-col gap-2 text-[0.875rem] leading-relaxed text-muted">
                {e.nonGoals.map((r) => (
                  <li key={r} className="flex gap-2.5">
                    <span className="mt-[0.6rem] h-px w-2.5 shrink-0 bg-line-strong" aria-hidden />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]", (e.purpose || e.responsibilities.length) && "mt-9")}>
        {(fields.length > 0 || e.links.length > 0) && (
          <div>
            <Eyebrow>Facts</Eyebrow>
            <Ledger
              rows={[
                ...fields.map((f) => {
                  const v = e.fields[f.key]!;
                  return { key: f.key, label: f.label, value: f.kind === "code" ? <code className="font-mono text-xs">{String(v)}</code> : Array.isArray(v) ? v.join(", ") : String(v) };
                }),
                ...e.links.map((l) => ({ key: l.href, label: "Link", value: <Link href={l.href} className="underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--fg-muted)]">{l.label}</Link> })),
              ]}
            />
          </div>
        )}
        <div>
          <Eyebrow>Explained in</Eyebrow>
          {docs.length ? (
            <ul className="flex flex-col">
              {docs.map((d) => (
                <li key={d.url} className="border-b border-line last:border-0">
                  <Link href={d.url} className="group flex items-baseline gap-3 py-2 text-[0.8125rem]">
                    <span className="text-fg group-hover:underline group-hover:decoration-[var(--border-strong)] group-hover:underline-offset-2">{d.title}</span>
                    <span className="ml-auto shrink-0 text-xs capitalize text-subtle">{d.kind}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.8125rem] text-subtle">
              No document explains this yet. Add <code className="font-mono text-xs">{e.id}</code> to a document's <code className="font-mono text-xs">entities</code> to link it here.
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}

function RelationRow({ source, r, direction }: { source: Source; r: Relation; direction: "out" | "in" }) {
  const otherId = direction === "out" ? r.target : r.source;
  const other = source.catalog.entities.get(otherId)!;
  const f = r.failure;
  const err = f?.error ? source.catalog.entities.get(f.error) : undefined;
  return (
    <li id={direction === "out" ? `claim-failure-${r.target}` : undefined} className="scroll-mt-28 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1.5 border-b border-line py-3 last:border-0 md:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-xs text-subtle">{r.label}</span>
        <span>
          <EntityChip entity={preview(other)} />
        </span>
        <span className="flex flex-wrap gap-x-2 font-mono text-2xs text-subtle">
          {r.edgeLabel && <span>{r.edgeLabel}</span>}
          {f?.timeoutMs && <span>{f.timeoutMs} ms</span>}
          {f && f.retries > 0 && <span>{f.retries} retr{f.retries > 1 ? "ies" : "y"}</span>}
        </span>
      </div>
      <div className="min-w-0 text-[0.8125rem] leading-relaxed">
        {r.note && <p className="text-muted">{r.note}</p>}
        {f ? (
          <p className={cn("text-fg", r.note && "mt-1")}>
            <span className={cn("mr-1.5 font-medium", f.onFailure === "fail" ? "text-danger" : f.onFailure === "fallback" || f.onFailure === "degrade" ? "text-warn" : "text-muted")}>
              {direction === "out" ? `If ${other.name} fails, ${source.catalog.entities.get(r.source)!.name} ${onFailureLabel[f.onFailure]}.` : `If this fails, ${other.name} ${onFailureLabel[f.onFailure]}.`}
            </span>
            {f.behaviour}
          </p>
        ) : (
          direction === "out" &&
          (r.edge === "sync" || r.edge === "data") && <p className="text-subtle">Failure behaviour not recorded. Impact analysis assumes the worst.</p>
        )}
        {f?.sideEffect && <p className="mt-1 text-muted">{f.sideEffect}</p>}
        {f?.circuitBreaker && <p className="mt-1 text-muted">Circuit breaker: {f.circuitBreaker}</p>}
        {direction === "out" && (r.edge === "sync" || r.edge === "data" || f) && <BehaviourEvidenceLine source={source} r={r} />}
        {err && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-subtle">
            Callers see <EntityChip entity={preview(err)} />
          </p>
        )}
      </div>
    </li>
  );
}

function BehaviourEvidenceLine({ source, r }: { source: Source; r: Relation }) {
  const b = source.knowledge.behaviour(r);
  if (b.state === "assumed") return null; // already said above
  const investigations = experimentsTesting(source, `claim:${r.source}#failure:${r.target}`).filter((x) => x.experiment!.status !== "concluded");
  return (
    <div className="mt-1.5 text-xs text-subtle">
      <StateLabel state={b.state}>
        <span className={cn(b.state === "unknown" && "text-warn")}>{b.state === "designed" ? "Designed, not yet confirmed by a test, drill or incident" : b.headline}</span>
      </StateLabel>
      {b.evidence.length > 0 && (
        <ul className="mt-1 flex flex-col gap-0.5 pl-[17px]">
          {b.evidence.map((ev) => (
            <li key={ev.label}>
              {ev.label}
              {ev.date && <span> · {formatDate(ev.date)}</span>}
              {ev.ref?.startsWith("run:") && source.graph.resolve(ev.ref) && (
                <>
                  {" · "}
                  <Link href={source.graph.resolve(ev.ref)!.url} className="underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                    run
                  </Link>
                </>
              )}
              {ev.ref?.startsWith("doc:") && source.resolveDocPath(ev.ref.slice(4)) && (
                <>
                  {" · "}
                  <Link href={source.resolveDocPath(ev.ref.slice(4))!.url} className="underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                    record
                  </Link>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {investigations.length > 0 && (
        <p className="mt-1 pl-[17px]">
          Being investigated:{" "}
          {investigations.map((x, i) => (
            <span key={x.id}>
              {i > 0 && ", "}
              <Link href={x.url} className="underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                {x.name}
              </Link>{" "}
              ({x.experiment!.status})
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function DependenciesSection({ ctx, index }: { ctx: DossierContext; index: number }) {
  const { source, entity: e } = ctx;
  const deps = dependencyRelations(source, e);
  return (
    <Section
      id="dependencies"
      index={index}
      title="Dependencies"
      lead={deps.out.length ? `What ${e.name} needs, and what it does when each of those fails.` : undefined}
      actions={<EditLink source={source} file={e.file} line={e.lines.relations} />}
    >
      {e.typeConfig.inTopology && <EntityNeighbourhood source={source} entity={e} />}
      <div className="mt-6 grid gap-10">
        {deps.out.length > 0 && (
          <div>
            <Eyebrow>Depends on</Eyebrow>
            <ul>
              {deps.out.map((r) => (
                <RelationRow key={`${r.type}:${r.target}`} source={source} r={r} direction="out" />
              ))}
            </ul>
          </div>
        )}
        {deps.in.length > 0 && (
          <div>
            <Eyebrow>Depended on by</Eyebrow>
            <ul>
              {deps.in.map((r) => (
                <RelationRow key={`${r.type}:${r.source}`} source={source} r={r} direction="in" />
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
}

export function ImpactPath({ source, path }: { source: Source; path: string[] }) {
  return (
    <span className="flex flex-wrap items-center gap-x-1 gap-y-0.5 font-mono text-2xs text-subtle">
      {path.map((id, i) => (
        <span key={id} className="inline-flex items-center gap-1">
          {i > 0 && <ArrowRight size={10} className="opacity-60" aria-hidden />}
          <Link href={source.catalog.entities.get(id)!.url} className="hover:text-fg">
            {id}
          </Link>
        </span>
      ))}
    </span>
  );
}

export function ImpactList({ source, nodes }: { source: Source; nodes: ImpactNode[] }) {
  return (
    <ul>
      {nodes.map((n) => {
        const t = impactTone[n.state];
        const ent = source.catalog.entities.get(n.id)!;
        return (
          <li key={n.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1 border-b border-line py-2.5 last:border-0 md:grid-cols-[6.5rem_14rem_minmax(0,1fr)]">
            <span className={cn("flex items-center gap-2 text-xs font-medium", t.text)}>
              <span className={cn("size-1.5 rounded-full", t.dot)} aria-hidden />
              {t.label}
            </span>
            <span className="min-w-0">
              <EntityChip entity={preview(ent)} />
            </span>
            <span className="min-w-0 text-[0.8125rem] leading-relaxed text-muted">
              {n.reason}
              {n.assumed && <span className="ml-1 text-warn">Assumed.</span>}
              <span className="mt-1 block">
                <ImpactPath source={source} path={n.path} />
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Errors, alerts and runbooks that a failure would surface, derived from the impact. */
export function impactConsequences(source: Source, failedId: string, impact: ImpactNode[]) {
  const errors = new Map<string, Entity>();
  for (const n of impact) {
    const errId = n.relation?.failure?.error;
    if (errId && n.state !== "delayed") errors.set(errId, source.catalog.entities.get(errId)!);
  }
  const affected = new Set([failedId, ...impact.filter((n) => n.state === "down" || n.state === "degraded").map((n) => n.id)]);
  const alerts = [...source.graph.signals.values()].filter(({ signal, owner }) => signal.kind === "alert" && (affected.has(owner.id) || signal.diagnoses.some((d) => errors.has(d))));
  const runbooks = new Map<string, { title: string; url: string }>();
  for (const { signal } of alerts) {
    if (!signal.runbook) continue;
    const r = source.graph.resolve(signal.runbook.startsWith("doc:") ? signal.runbook : `doc:${signal.runbook}`);
    if (r) runbooks.set(r.url, { title: r.label, url: r.url });
  }
  return { errors: [...errors.values()], alerts, runbooks: [...runbooks.values()] };
}

function FailureSection({ ctx, index, impact }: { ctx: DossierContext; index: number; impact: ImpactNode[] }) {
  const { source, entity: e } = ctx;
  const capType = source.project.config.catalog.capabilityType;
  const customer = impact.filter((n) => {
    const t = source.catalog.entities.get(n.id)!;
    return t.type === capType || t.interface || t.typeConfig.diagramKind === "client";
  });
  const systems = impact.filter((n) => !customer.includes(n));
  const { errors, alerts, runbooks } = impactConsequences(source, e.id, impact);
  const down = impact.filter((n) => n.state === "down").length;
  const degraded = impact.filter((n) => n.state === "degraded").length;
  const delayed = impact.filter((n) => n.state === "delayed").length;
  const capabilityHits = customer.filter((n) => source.catalog.entities.get(n.id)!.type === capType);
  return (
    <Section
      id="failure"
      index={index}
      title={`If ${e.name} fails`}
      actions={
        <Link href={`/impact/?failed=${e.id}`} className="inline-flex items-center gap-1 text-xs text-subtle hover:text-fg">
          Explore on the map <ArrowRight size={12} aria-hidden />
        </Link>
      }
    >
      <p className="mb-6 max-w-[46rem] text-[0.9375rem] leading-relaxed text-fg">
        {capabilityHits.length ? (
          <>
            {capabilityHits.map((n, i) => (
              <Fragment key={n.id}>
                {i > 0 && (i === capabilityHits.length - 1 ? " and " : ", ")}
                <span className={impactTone[n.state].text}>{source.catalog.entities.get(n.id)!.name}</span>
              </Fragment>
            ))}{" "}
            {capabilityHits.length > 1 ? "are" : "is"} affected.{" "}
          </>
        ) : (
          "No customer capability is affected. "
        )}
        <span className="text-muted">
          {[down && `${down} down`, degraded && `${degraded} degraded`, delayed && `${delayed} delayed`].filter(Boolean).join(", ") || "Nothing else changes"}, derived from the recorded failure behaviour of each dependency.
        </span>
      </p>
      <div className="grid gap-9">
        {customer.length > 0 && (
          <div>
            <Eyebrow>What customers notice</Eyebrow>
            <ImpactList source={source} nodes={customer} />
          </div>
        )}
        {systems.length > 0 && (
          <div>
            <Eyebrow>What happens inside</Eyebrow>
            <ImpactList source={source} nodes={systems} />
          </div>
        )}
        {(errors.length > 0 || alerts.length > 0) && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-3">
            <div>
              <Eyebrow>Errors callers see</Eyebrow>
              {errors.length ? (
                <ul className="flex flex-col gap-1.5">
                  {errors.map((x) => (
                    <li key={x.id} className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-subtle">{x.error?.status}</span>
                      <EntityChip entity={preview(x)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-subtle">None recorded.</p>
              )}
            </div>
            <div>
              <Eyebrow>Alerts likely to fire</Eyebrow>
              <ul className="flex flex-col gap-1.5">
                {alerts.map(({ signal, owner }) => (
                  <li key={signal.id} className="text-xs leading-relaxed">
                    <Link href={`${owner.url}#signal-${signal.id}`} className="text-fg hover:underline">
                      {signal.title}
                    </Link>
                    <span className="text-subtle"> · {signal.severity === "page" ? "pages" : signal.severity}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <Eyebrow>Runbooks</Eyebrow>
              {runbooks.length ? (
                <ul className="flex flex-col gap-1.5">
                  {runbooks.map((r) => (
                    <li key={r.url} className="text-xs">
                      <Link href={r.url} className="text-fg hover:underline">
                        {r.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-warn">No runbook covers this failure.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}
