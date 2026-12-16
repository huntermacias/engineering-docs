"use client";

import { ArrowRight, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { emitTopologyHighlight } from "../../components/architecture/topology-view";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";
import { EntityChip, type EntityPreview } from "../entity/chip";

export type ImpactStateLite = "down" | "degraded" | "delayed" | "contained";

export interface ImpactScenario {
  nodes: { id: string; state: ImpactStateLite; reason: string; path: string[]; assumed: boolean }[];
  errors: string[];
  alerts: { title: string; url: string; severity?: string; runbook?: { title: string; url: string } }[];
}

export interface ImpactExplorerProps {
  candidates: { id: string; group: string }[];
  scenarios: Record<string, ImpactScenario>;
  previews: Record<string, EntityPreview>;
  capabilities: string[];
  customerFacing: string[];
  linkId: string;
  initial: string;
}

const tone: Record<ImpactStateLite | "ok", { text: string; dot: string; label: string }> = {
  ok: { text: "text-subtle", dot: "bg-ok", label: "Unaffected" },
  down: { text: "text-danger", dot: "bg-danger", label: "Down" },
  degraded: { text: "text-warn", dot: "bg-warn", label: "Degraded" },
  delayed: { text: "text-accent-text", dot: "bg-accent", label: "Delayed" },
  contained: { text: "text-muted", dot: "bg-line-strong", label: "Contained" },
};

export function ImpactExplorer({ candidates, scenarios, previews, capabilities, customerFacing, linkId, initial }: ImpactExplorerProps) {
  const [failed, setFailed] = useState(initial);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("failed");
    if (q && scenarios[q]) setFailed(q);
  }, [scenarios]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.set("failed", failed);
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  }, [failed]);

  const sc = scenarios[failed]!;
  useEffect(() => {
    const states: Record<string, ImpactStateLite> = {};
    const edges: [string, string][] = [];
    for (const n of sc.nodes) {
      states[n.id] = n.state;
      for (let i = 1; i < n.path.length; i++) edges.push([n.path[i - 1]!, n.path[i]!]);
    }
    const t = setTimeout(() => emitTopologyHighlight({ linkId, nodes: Object.keys(states), edges, states, label: `If ${previews[failed]?.name} fails` }), 30);
    return () => clearTimeout(t);
  }, [sc, linkId, failed, previews]);

  const byId = useMemo(() => new Map(sc.nodes.map((n) => [n.id, n])), [sc]);
  const groups = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const c of candidates) {
      if (filter && !previews[c.id]!.name.toLowerCase().includes(filter.toLowerCase()) && !c.id.includes(filter.toLowerCase())) continue;
      m.set(c.group, [...(m.get(c.group) ?? []), c.id]);
    }
    return [...m.entries()];
  }, [candidates, filter, previews]);

  const customer = sc.nodes.filter((n) => customerFacing.includes(n.id) && !capabilities.includes(n.id));
  const inside = sc.nodes.filter((n) => n.id !== failed && !customerFacing.includes(n.id) && !capabilities.includes(n.id));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]" data-component="impact">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <label className="flex h-8 items-center gap-2 rounded-md border border-line bg-raised px-2.5 text-[0.8125rem] focus-within:border-line-strong">
          <Search size={13} className="text-subtle" aria-hidden />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a component" aria-label="Find a component" className="w-full bg-transparent outline-none placeholder:text-subtle" />
        </label>
        <div className="mt-4 max-h-[60vh] overflow-y-auto pr-1" role="radiogroup" aria-label="Component that fails">
          {groups.map(([group, ids]) => (
            <div key={group} className="mb-4">
              <div className="mb-1 px-2 text-2xs font-medium text-subtle">{group}</div>
              {ids.map((id) => {
                const p = previews[id]!;
                const reach = scenarios[id]!.nodes.filter((n) => capabilities.includes(n.id) && (n.state === "down" || n.state === "degraded")).length;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={failed === id}
                    onClick={() => setFailed(id)}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8125rem] transition-colors", failed === id ? "bg-hover text-fg" : "text-muted hover:bg-hover hover:text-fg")}
                  >
                    <Icon name={p.icon} size={13} className="shrink-0 text-subtle" />
                    <span className="truncate">{p.name}</span>
                    {reach > 0 && <span className="ml-auto font-mono text-2xs text-subtle" title="Capabilities affected">{reach}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[1.375rem] font-semibold tracking-[-0.015em]">
            If <span className="text-danger">{previews[failed]?.name}</span> fails
          </h2>
          <Link href={previews[failed]!.url} className="inline-flex items-center gap-1 text-xs text-subtle hover:text-fg">
            Open dossier <ArrowRight size={12} aria-hidden />
          </Link>
        </div>
        <ol className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-[var(--border)] sm:grid-cols-4" aria-label="Capabilities">
          {capabilities.map((id) => {
            const n = byId.get(id);
            const t = tone[n?.state ?? "ok"];
            return (
              <li key={id} className="bg-bg px-3.5 py-3">
                <div className="text-[0.8125rem] text-fg">{previews[id]!.name}</div>
                <div className={cn("mt-1 flex items-center gap-1.5 text-xs font-medium", t.text)}>
                  <span className={cn("size-1.5 rounded-full", t.dot)} aria-hidden />
                  {t.label}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-8 grid gap-9">
          <ImpactGroup title="What customers notice" nodes={customer} previews={previews} empty="Nothing customer-facing changes." />
          <ImpactGroup title="What happens inside" nodes={inside} previews={previews} empty="No other component is affected." />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2">
            <div>
              <h3 className="mb-2.5 text-xs font-medium text-subtle">Errors callers see</h3>
              {sc.errors.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {sc.errors.map((id) => (
                    <li key={id}>
                      <EntityChip entity={previews[id]!} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-subtle">None recorded.</p>
              )}
            </div>
            <div>
              <h3 className="mb-2.5 text-xs font-medium text-subtle">Alerts likely to fire, and their runbooks</h3>
              {sc.alerts.length ? (
                <ul className="flex flex-col gap-2">
                  {sc.alerts.map((a) => (
                    <li key={a.url} className="text-xs leading-relaxed">
                      <Link href={a.url} className="text-fg hover:underline">
                        {a.title}
                      </Link>
                      <span className="text-subtle"> · {a.severity === "page" ? "pages" : a.severity}</span>
                      <br />
                      {a.runbook ? (
                        <Link href={a.runbook.url} className="text-muted hover:text-fg">
                          → {a.runbook.title}
                        </Link>
                      ) : (
                        <span className="text-warn">→ no runbook</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-warn">No alert would fire. This failure could go unnoticed.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ImpactGroup({ title, nodes, previews, empty }: { title: string; nodes: ImpactScenario["nodes"]; previews: Record<string, EntityPreview>; empty: string }) {
  return (
    <div>
      <h3 className="mb-2.5 text-xs font-medium text-subtle">{title}</h3>
      {nodes.length ? (
        <ul>
          {nodes.map((n) => {
            const t = tone[n.state];
            return (
              <li key={n.id} className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1 border-b border-line py-2.5 last:border-0 md:grid-cols-[6.5rem_13rem_minmax(0,1fr)]">
                <span className={cn("flex items-center gap-2 text-xs font-medium", t.text)}>
                  <span className={cn("size-1.5 rounded-full", t.dot)} aria-hidden />
                  {t.label}
                </span>
                <span className="min-w-0">
                  <EntityChip entity={previews[n.id]!} />
                </span>
                <span className="text-[0.8125rem] leading-relaxed text-muted">
                  {n.reason}
                  {n.assumed && <span className="ml-1 text-warn">Assumed: behaviour not recorded.</span>}
                  <span className="mt-1 flex flex-wrap items-center gap-1 font-mono text-2xs text-subtle">
                    {n.path.map((id, i) => (
                      <span key={id} className="inline-flex items-center gap-1">
                        {i > 0 && <ArrowRight size={10} className="opacity-60" aria-hidden />}
                        {id}
                      </span>
                    ))}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-subtle">{empty}</p>
      )}
    </div>
  );
}
