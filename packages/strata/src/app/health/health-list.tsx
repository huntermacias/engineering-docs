"use client";

import { ChevronRight, Pencil } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CopyButton } from "../../components/code/copy-button";
import type { Gap } from "../../content/graph";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";

export type GapRow = Gap & { edit?: string };

const sevTone = { high: "bg-danger", medium: "bg-warn", low: "bg-line-strong" } as const;
const categoryLabel: Record<Gap["category"], string> = {
  ownership: "Ownership",
  behaviour: "Failure behaviour",
  observability: "Observability",
  verification: "Verification",
  lineage: "Data lineage",
  freshness: "Freshness",
  documentation: "Documentation",
  provenance: "Drift and sources",
};

export function HealthList({ gaps }: { gaps: GapRow[] }) {
  const [team, setTeam] = useState("all");
  const [category, setCategory] = useState<"all" | Gap["category"]>("all");
  const [severity, setSeverity] = useState<"all" | Gap["severity"]>("all");
  const [subject, setSubject] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setSubject(q.get("subject"));
    const t = q.get("team");
    if (t) setTeam(t);
  }, []);

  // Keep the filtered view shareable: a lead can send "?team=Checkout" to their team.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (team === "all") q.delete("team");
    else q.set("team", team);
    const search = q.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", next);
  }, [team]);

  const teams = useMemo(() => [...new Set(gaps.map((g) => g.subject.owner ?? "Unowned"))].sort(), [gaps]);
  const categories = useMemo(() => [...new Set(gaps.map((g) => g.category))], [gaps]);
  const shown = gaps.filter(
    (g) =>
      (team === "all" || (g.subject.owner ?? "Unowned") === team) &&
      (category === "all" || g.category === category) &&
      (severity === "all" || g.severity === severity) &&
      (!subject || g.subject.id === subject),
  );

  return (
    <div data-component="health">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-y border-line py-3 text-[0.8125rem]">
        <label className="flex items-center gap-2">
          <span className="text-subtle">Team</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)} className="h-7 rounded-md border border-line-strong bg-raised px-2 text-[0.8125rem] outline-none">
            <option value="all">All teams</option>
            {teams.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-subtle">Kind</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="h-7 rounded-md border border-line-strong bg-raised px-2 text-[0.8125rem] outline-none">
            <option value="all">Everything</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel[c]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Severity">
          {(["all", "high", "medium", "low"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={severity === s}
              onClick={() => setSeverity(s)}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs capitalize transition-colors", severity === s ? "bg-hover text-fg" : "text-subtle hover:text-fg")}
            >
              {s !== "all" && <span className={cn("size-1.5 rounded-full", sevTone[s])} aria-hidden />}
              {s}
            </button>
          ))}
        </div>
        {subject && (
          <button type="button" onClick={() => setSubject(null)} className="rounded-md bg-hover px-2 py-1 text-xs text-fg">
            {gaps.find((g) => g.subject.id === subject)?.subject.name ?? subject} ×
          </button>
        )}
        <span className="ml-auto font-mono text-xs tabular-nums text-subtle">{shown.length} shown</span>
      </div>
      <ul>
        {shown.map((g) => (
          <li key={g.id} className="border-b border-line">
            <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 py-3 md:grid-cols-[1rem_14rem_minmax(0,1fr)_auto]">
              <span className={cn("mt-[0.45rem] size-1.5 rounded-full", sevTone[g.severity])} role="img" aria-label={`${g.severity} severity`} />
              <Link href={g.subject.url} className="flex min-w-0 items-center self-start gap-2 text-[0.8125rem] text-fg hover:underline">
                <Icon name={g.subject.icon} size={13} className="shrink-0 text-subtle" />
                <span className="truncate">{g.subject.name}</span>
              </Link>
              <div className="col-start-2 min-w-0 md:col-start-auto">
                <p className="text-[0.8125rem] leading-relaxed text-muted">{g.message}</p>
                <p className="mt-0.5 text-2xs text-subtle">
                  {categoryLabel[g.category]} · {g.subject.owner ?? "Unowned"}
                </p>
              </div>
              <div className="col-start-2 flex items-start gap-3 md:col-start-auto">
                {g.fix && (
                  <button type="button" onClick={() => setOpen(open === g.id ? null : g.id)} aria-expanded={open === g.id} className="inline-flex items-center gap-1 text-xs text-subtle hover:text-fg">
                    <ChevronRight size={12} className={cn("transition-transform", open === g.id && "rotate-90")} aria-hidden />
                    Fix
                  </button>
                )}
                {g.edit && (
                  <a href={g.edit} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-2xs text-subtle hover:text-fg" title="Open the exact line in the repository">
                    <Pencil size={11} aria-hidden />
                    {g.file.replace(/^content\//, "")}
                    {g.line ? `:${g.line}` : ""}
                  </a>
                )}
              </div>
            </div>
            {open === g.id && g.fix && (
              <div className="mb-3 ml-7 rounded-md border border-line bg-inset md:ml-[16.75rem]">
                <div className="flex items-center justify-between px-3 pt-2 text-2xs text-subtle">
                  Paste into {g.file.replace(/^content\//, "")}
                  {g.line ? ` near line ${g.line}` : ""}
                  <CopyButton text={g.fix} label="Copy snippet" />
                </div>
                <pre tabIndex={0} className="overflow-x-auto px-3 pb-2.5 font-mono text-[0.75rem] leading-relaxed text-fg">{g.fix}</pre>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!shown.length && <p className="py-10 text-center text-[0.8125rem] text-subtle">Nothing to fix for this selection.</p>}
    </div>
  );
}
