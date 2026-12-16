"use client";

import { Table2, BarChart3 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "../../ui/cn";
import type { DatasetMeta } from "../../viz/dataset";
import { provenanceText } from "../../viz/dataset";

/** Shared chrome for charts: title, provenance, table view toggle and source notes. */
export function ChartFrame({
  title,
  meta,
  dataPath,
  legend,
  table,
  caption,
  children,
}: {
  title?: string;
  meta: DatasetMeta;
  dataPath: string;
  legend?: ReactNode;
  table: ReactNode;
  caption?: string;
  children: ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <figure data-component="chart" className="not-prose overflow-hidden rounded-lg border border-line bg-bg">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3.5 py-2">
        <span className="mr-auto text-xs font-medium text-fg">{title ?? meta.title}</span>
        <span
          className="inline-flex items-center gap-1.5 text-2xs text-subtle"
          title={meta.provenance === "observed" ? "Measured data" : meta.provenance === "modeled" ? "Produced by a model, not measured" : "Constructed for explanation, not measured"}
        >
          <span
            aria-hidden
            className={cn(
              "size-1.5 rounded-full",
              meta.provenance === "observed" ? "bg-ok" : meta.provenance === "modeled" ? "bg-accent" : "bg-[var(--fg-subtle)]",
            )}
          />
          {provenanceText[meta.provenance]}
          {meta.synthetic && " · synthetic data"}
        </span>
        <button
          type="button"
          onClick={() => setView((v) => (v === "chart" ? "table" : "chart"))}
          aria-pressed={view === "table"}
          className="-mr-1.5 inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-2xs text-subtle transition-colors hover:bg-hover hover:text-fg"
        >
          {view === "chart" ? <Table2 size={12} aria-hidden /> : <BarChart3 size={12} aria-hidden />}
          {view === "chart" ? "Table" : "Chart"}
        </button>
      </div>
      {legend && view === "chart" && <div className="flex flex-wrap gap-x-4 gap-y-1 px-3.5 pt-3">{legend}</div>}
      <div className={cn(view === "chart" ? "px-2 pb-1 pt-1" : "max-h-[28rem] overflow-auto")}>{view === "chart" ? children : table}</div>
      <figcaption className="flex flex-col gap-0.5 border-t border-line px-3.5 py-2 text-2xs leading-relaxed text-subtle">
        {caption && <span className="text-xs text-muted">{caption}</span>}
        <span>
          Source: <code className="font-mono">{dataPath}</code>
          {meta.collected && ` · collected ${meta.collected}`}
          {meta.method && ` · ${meta.method}`}
        </span>
      </figcaption>
    </figure>
  );
}

export function LegendItem({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      {dashed ? (
        <svg width="14" height="8" aria-hidden>
          <line x1="0" y1="4" x2="14" y2="4" stroke={color} strokeWidth="2" strokeDasharray="3 2" />
        </svg>
      ) : (
        <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: color }} />
      )}
      {label}
    </span>
  );
}
