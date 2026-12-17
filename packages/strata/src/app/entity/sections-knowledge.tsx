import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { CodeBlock } from "../../components/code/code-block";
import { walkFields } from "../../content/graph";
import type { Source } from "../../content/source";
import type { Block } from "./block";
import { ClaimView, claimDot } from "./claims";
import type { DossierContext } from "./dossier";
import { StateDot } from "./evidence";
import { EditLink, Eyebrow, Ledger, Section } from "./parts";
import { RefChip } from "./sections-ops";

/** Pipeline stages and lineage hops, across every endpoint, that run in a given part. */
function usesOfPart(source: Source, entityId: string, partId: string) {
  const stages: { label: string; url: string; title: string }[] = [];
  const fields: { endpoint: string; path: string; url: string; op: string }[] = [];
  for (const ep of source.catalog.entities.values()) {
    const api = ep.interface;
    if (!api) continue;
    api.pipeline.forEach((st, i) => {
      if (st.at !== entityId || st.part !== partId) return;
      const scenario = api.scenarios.find((s) => !st.scenarios || st.scenarios.includes(s.id));
      if (!scenario) return;
      const step = api.pipeline.filter((x) => !x.scenarios || x.scenarios.includes(scenario.id)).indexOf(st) + 1;
      const hasLifecycle = api.pipeline.some((x) => x.data || x.cache);
      stages.push({
        label: `${scenario.label}`,
        title: st.title,
        url: hasLifecycle ? `${ep.url}lifecycle/?situation=${scenario.id}&step=${step}` : `${ep.url}#interface`,
      });
      void i;
    });
    for (const { field, path } of walkFields(api.response.fields)) {
      for (const h of field.lineage) if (h.at === entityId && h.part === partId) fields.push({ endpoint: ep.name, path, url: `${ep.url}?field=${encodeURIComponent(path)}#interface`, op: h.op });
    }
  }
  // One line per distinct stage title.
  const seen = new Set<string>();
  return { stages: stages.filter((s) => (seen.has(s.title) ? false : (seen.add(s.title), true))), fields };
}

function groupFields<T extends { endpoint: string }>(fields: T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const f of fields) m.set(f.endpoint, [...(m.get(f.endpoint) ?? []), f]);
  return [...m.entries()];
}

export function AnatomySection(ctx: DossierContext): Block | null {
  const { source, entity: e } = ctx;
  const a = e.anatomy;
  if (!a) return null;
  return {
    id: "anatomy",
    label: "Anatomy",
    meta: String(a.parts.length),
    render: (index) => (
      <Section id="anatomy" index={index} title="Anatomy" lead={`How ${e.name} is built inside: the parts a request passes through, what each one does, and where every endpoint step and response field touches it.`} actions={<EditLink source={source} file={e.file} line={e.lines.anatomy} />}>
        {a.stack && <p className="mb-5 font-mono text-xs text-muted">{a.stack}</p>}
        <ol className="relative">
          {a.parts.map(async (p, i) => {
            const uses = usesOfPart(source, e.id, p.id);
            const calls = p.calls.map((c) => {
              const local = a.parts.find((x) => x.id === c);
              if (local) return { label: local.name, url: `#part-${local.id}` };
              const r = source.graph.resolve(c);
              return r ? { label: r.label, url: r.url } : { label: c, url: "#" };
            });
            return (
              <li key={p.id} id={`part-${p.id}`} className="relative scroll-mt-28 grid grid-cols-[minmax(0,1fr)] gap-x-8 border-b border-line py-4 last:border-0 md:grid-cols-[13rem_minmax(0,1fr)]">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 w-5 shrink-0 text-right font-mono text-2xs tabular-nums text-subtle">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="font-mono text-2xs text-subtle">{p.kind}</p>
                    <p className="truncate text-[0.875rem] font-medium text-fg" title={p.name}>
                      {p.name}
                    </p>
                    {p.file && <p className="mt-0.5 truncate font-mono text-2xs text-subtle" title={p.file}>{p.file.split("/").at(-1)}</p>}
                  </div>
                </div>
                <div className="mt-2 min-w-0 pl-8 md:mt-0 md:pl-0">
                  <p className="text-[0.8125rem] leading-relaxed text-muted">{p.does}</p>
                  {calls.length > 0 && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-subtle">
                      Calls
                      {calls.map((c) => (
                        <Link key={c.url + c.label} href={c.url} className="inline-flex items-center gap-1 text-muted underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                          {c.label}
                        </Link>
                      ))}
                    </p>
                  )}
                  {(uses.stages.length > 0 || uses.fields.length > 0) && (
                    <div className="mt-2.5 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                      {uses.stages.length > 0 && (
                        <div>
                          <p className="mb-1 text-2xs font-medium text-subtle">Runs in these steps</p>
                          <ul className="flex flex-col gap-0.5">
                            {uses.stages.slice(0, 5).map((s) => (
                              <li key={s.url} className="truncate">
                                <Link href={s.url} className="text-muted hover:text-fg">
                                  {s.title} <span className="text-subtle">· {s.label}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {uses.fields.length > 0 && (
                        <div>
                          <p className="mb-1 text-2xs font-medium text-subtle">Shapes these response fields</p>
                          <ul className="flex flex-col gap-0.5">
                            {groupFields(uses.fields).map(([ep, fs]) => (
                              <li key={ep} className="text-muted">
                                <span className="text-subtle">{ep}: </span>
                                {fs.map((f, n) => (
                                  <span key={f.url}>
                                    {n > 0 && ", "}
                                    <Link href={f.url} className="font-mono text-2xs hover:text-fg">
                                      {f.path.split(".").at(-1)}
                                    </Link>
                                    {f.op !== "copy" && f.op !== "read" && <span className="text-2xs text-subtle"> ({f.op})</span>}
                                  </span>
                                ))}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  {p.code && (
                    <details className="group mt-2.5">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-subtle hover:text-fg [&::-webkit-details-marker]:hidden">
                        <ArrowRight size={11} className="transition-transform group-open:rotate-90" aria-hidden />
                        Code
                      </summary>
                      <div className="mt-2">
                        <CodeBlock code={p.code.trimEnd()} lang={p.language ?? "java"} />
                      </div>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </Section>
    ),
  };
}

export function CacheKeysSection(ctx: DossierContext): Block | null {
  const { source, entity: e } = ctx;
  if (!e.keys.length) return null;
  return {
    id: "keys",
    label: "Cache keys",
    meta: String(e.keys.length),
    render: (index) => (
      <Section id="keys" index={index} title="Cache keys" lead="What is stored, in what shape, who writes and reads it, how long it lives and what the real source of the data is." actions={<EditLink source={source} file={e.file} line={e.lines.keys} />}>
        <div className="grid gap-10">
          {e.keys.map((k) => {
            const ref = `${e.id}/${k.id}`;
            const about = [...source.catalog.entities.values()].flatMap((x) => x.claims.filter((c) => c.about.includes(ref)).map((c) => ({ owner: x, c })));
            const chip = (r: string) => {
              const res = source.graph.resolve(r);
              return res ? <RefChip key={r} source={source} r={res} /> : <code key={r} className="font-mono text-xs">{r}</code>;
            };
            return (
              <div key={k.id} id={`key-${k.id}`} className="scroll-mt-28">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <code className="font-mono text-[0.9375rem] font-medium text-fg">{k.pattern}</code>
                  <span className="font-mono text-2xs uppercase text-subtle">{k.type}</span>
                  <span className="font-mono text-2xs text-subtle">TTL {k.ttl}</span>
                </p>
                <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <Ledger
                    labelWidth="8rem"
                    rows={[
                      { label: "Value", value: k.encoding },
                      { label: "Written by", value: chip(k.writtenBy) },
                      ...(k.readBy.length ? [{ label: "Read by", value: <span className="flex flex-wrap gap-1.5">{k.readBy.map(chip)}</span> }] : []),
                      ...(k.sourceOfTruth ? [{ label: "Source of truth", value: chip(k.sourceOfTruth) }] : []),
                      { label: "Invalidation", value: k.invalidation },
                      ...(k.emptyValue ? [{ label: "Empty result", value: k.emptyValue }] : []),
                      ...(k.size ? [{ label: "Size", value: k.size }] : []),
                      ...(k.backs.length ? [{ label: "Backs", value: <span className="flex flex-wrap gap-1.5">{k.backs.map(chip)}</span> }] : []),
                    ]}
                  />
                  <div className="min-w-0">
                    {k.example && (
                      <>
                        <Eyebrow>Example value</Eyebrow>
                        <pre tabIndex={0} className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-inset px-3 py-2 font-mono text-[11px] leading-relaxed text-fg [overflow-wrap:anywhere]">
                          {k.example}
                        </pre>
                      </>
                    )}
                    {about.length > 0 && (
                      <>
                        <Eyebrow className="mt-5">Claims about this key</Eyebrow>
                        <ul className="flex flex-col gap-1.5">
                          {about.map(({ owner, c }) => {
                            const st = source.knowledge.claim(`claim:${owner.id}#${c.id}`)!;
                            return (
                              <li key={c.id} className="flex items-start gap-2 text-xs leading-relaxed">
                                <StateDot state={claimDot[st.state]} className="mt-[0.3rem]" />
                                <Link href={`${owner.url}#claim-${c.id}`} className="text-muted hover:text-fg">
                                  {c.text}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    ),
  };
}

export function ClaimsSection(ctx: DossierContext): Block | null {
  const { source, entity: e } = ctx;
  if (!e.claims.length) return null;
  const statuses = source.knowledge.claims(e);
  const contradicted = statuses.filter((s) => s.state === "contradicted").length;
  const untested = statuses.filter((s) => s.state === "untested").length;
  const drift = statuses.filter((s) => s.versionDrift || s.aged).length;
  const summary = [contradicted && `${contradicted} contradicted`, drift && `${drift} with evidence from an older version or past its freshness window`, untested && `${untested} never checked`].filter(Boolean).join(", ");
  return {
    id: "claims",
    label: "Claims",
    meta: String(e.claims.length),
    gapCategories: ["behaviour"],
    render: (index) => (
      <Section
        id="claims"
        index={index}
        title="Claims"
        lead={`What people rely on ${e.name} to do, and what the evidence says about each.${summary ? ` ${summary[0]!.toUpperCase()}${summary.slice(1)}.` : ""}`}
        actions={<EditLink source={source} file={e.file} line={e.lines.claims} />}
      >
        {statuses.map((c) => (
          <ClaimView key={c.id} source={source} status={c} />
        ))}
      </Section>
    ),
  };
}
