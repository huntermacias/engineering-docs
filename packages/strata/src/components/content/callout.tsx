import { AlertTriangle, Info, Lightbulb, OctagonAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../ui/cn";

const variants = {
  note: { Icon: Info, color: "var(--fg-subtle)", label: "Note" },
  tip: { Icon: Lightbulb, color: "var(--ok)", label: "Tip" },
  warning: { Icon: AlertTriangle, color: "var(--warn)", label: "Warning" },
  danger: { Icon: OctagonAlert, color: "var(--danger)", label: "Danger" },
} as const;

export function Callout({ type = "note", title, children }: { type?: keyof typeof variants; title?: string; children?: ReactNode }) {
  const v = variants[type] ?? variants.note;
  return (
    <aside
      role="note"
      aria-label={title ?? v.label}
      className="not-prose flex gap-3 rounded-lg border border-line bg-inset px-4 py-3 text-[0.875rem] leading-relaxed text-muted"
      style={{ borderLeftColor: v.color, borderLeftWidth: 2 }}
    >
      <v.Icon size={16} strokeWidth={1.75} className="mt-[3px] shrink-0" style={{ color: v.color }} aria-hidden />
      <div className={cn("min-w-0 flex-1 [&>*+*]:mt-2 [&_a]:text-fg [&_a]:underline [&_a]:underline-offset-2 [&_code]:font-mono [&_code]:text-[0.84em] [&_code]:text-fg [&_strong]:text-fg")}>
        {title && <p className="font-medium text-fg">{title}</p>}
        {children}
      </div>
    </aside>
  );
}
