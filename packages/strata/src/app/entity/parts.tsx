import { Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { CopyButton } from "../../components/code/copy-button";
import type { Entity } from "../../content/catalog";
import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import type { EntityPreview } from "./chip";

export function preview(e: Entity): EntityPreview {
  return { id: e.id, name: e.name, type: e.typeConfig.label, icon: e.typeConfig.icon, url: e.url, summary: e.summary, owner: e.owner };
}

export function previewMap(source: Source): Record<string, EntityPreview> {
  return Object.fromEntries([...source.catalog.entities.values()].map((e) => [e.id, preview(e)]));
}

export function editHref(source: Source, file: string, line?: number) {
  const base = source.project.config.editUrl;
  if (!base) return undefined;
  return `${base.replace(/\/$/, "")}/${file}${line ? `#L${line}` : ""}`;
}

export function EditLink({ source, file, line, label = "Edit" }: { source: Source; file: string; line?: number; label?: string }) {
  const href = editHref(source, file, line);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-2xs text-subtle opacity-70 transition-[opacity,color] hover:text-fg hover:opacity-100 focus-visible:opacity-100"
      title={`${file}${line ? `:${line}` : ""}`}
    >
      <Pencil size={11} aria-hidden />
      {label}
    </a>
  );
}

/** A numbered dossier section. Sections are the lenses of an entity. */
export function Section({
  id,
  index,
  title,
  lead,
  actions,
  children,
  className,
}: {
  id: string;
  index: number;
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-24 pt-14 first:pt-2", className)}>
      <header className="mb-5 flex items-baseline gap-3 border-b border-line pb-2.5">
        <span className="font-mono text-2xs tabular-nums text-subtle">{String(index).padStart(2, "0")}</span>
        <h2 id={`${id}-title`} className="text-[1.0625rem] font-semibold tracking-[-0.01em] text-fg">
          {title}
        </h2>
        <div className="ml-auto flex items-center gap-3">{actions}</div>
      </header>
      {lead && <p className="mb-6 max-w-[46rem] text-[0.9375rem] leading-relaxed text-muted">{lead}</p>}
      {children}
    </section>
  );
}

/** Label/value rows with a fixed label column. The default way to present facts. */
export function Ledger({ rows, className, labelWidth = "9.5rem" }: { rows: { label: ReactNode; value: ReactNode; key?: string }[]; className?: string; labelWidth?: string }) {
  return (
    <dl className={cn("text-[0.8125rem]", className)}>
      {rows.map((r, i) => (
        <div key={r.key ?? i} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-0.5 border-b border-line py-2 last:border-0 sm:grid-cols-[var(--lw)_minmax(0,1fr)]" style={{ "--lw": labelWidth } as React.CSSProperties}>
          <dt className="text-subtle">{r.label}</dt>
          <dd className="min-w-0 text-fg">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Small uppercase-free label used above groups inside a section. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cn("mb-2.5 text-xs font-medium text-subtle", className)}>{children}</h3>;
}

const methodTone: Record<string, string> = {
  GET: "text-[var(--viz-3)]",
  POST: "text-accent-text",
  PUT: "text-warn",
  PATCH: "text-warn",
  DELETE: "text-danger",
};

export function Method({ method, className }: { method?: string; className?: string }) {
  if (!method) return null;
  return <span className={cn("font-mono text-[0.72rem] font-semibold tracking-wide", methodTone[method] ?? "text-muted", className)}>{method}</span>;
}

export function StatusCode({ status, className }: { status: number; className?: string }) {
  const tone = status >= 500 ? "text-danger" : status >= 400 ? "text-warn" : "text-ok";
  return <span className={cn("font-mono text-xs font-medium tabular-nums", tone, className)}>{status}</span>;
}

/** A copyable one-or-few-line query or command. */
export function Snippet({ code, language, className }: { code: string; language?: string; className?: string }) {
  return (
    <div className={cn("group relative rounded-md border border-line bg-inset", className)}>
      <pre tabIndex={0} className="overflow-x-auto px-3 py-2 pr-10 font-mono text-[0.75rem] leading-relaxed text-fg">
        <code>{code}</code>
      </pre>
      <div className="absolute right-1 top-1 flex items-center gap-1">
        {language && <span className="hidden font-mono text-2xs text-subtle group-hover:inline">{language}</span>}
        <CopyButton text={code} label="Copy" />
      </div>
    </div>
  );
}

export function daysAgo(date: string, now = new Date()) {
  return Math.floor((now.getTime() - new Date(date).getTime()) / 86_400_000);
}

export function formatDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Level indicator for maturity scores: one segment per level above zero. */
export function LevelMeter({ level, max = 3, className }: { level: number; max?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-[3px]", className)} role="img" aria-label={`Level ${level} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cn("h-3 w-[5px] rounded-[1.5px]", i < level ? "bg-fg" : "bg-[var(--border-strong)] opacity-50")} />
      ))}
    </span>
  );
}

export const impactTone = {
  down: { text: "text-danger", dot: "bg-danger", label: "Down" },
  degraded: { text: "text-warn", dot: "bg-warn", label: "Degraded" },
  delayed: { text: "text-accent-text", dot: "bg-accent", label: "Delayed" },
  contained: { text: "text-muted", dot: "bg-line-strong", label: "Contained" },
} as const;

export const onFailureLabel: Record<string, string> = {
  fail: "fails too",
  fallback: "falls back",
  degrade: "degrades",
  isolate: "isolates",
  queue: "queues work",
  ignore: "unaffected",
  unknown: "does something nobody has recorded",
};
