import type { ReactNode } from "react";

/** Numbered procedure. Each direct <Step> child is numbered automatically. */
export function Steps({ children }: { children: ReactNode }) {
  return <ol className="not-prose relative ml-3 border-l border-line [counter-reset:step]">{children}</ol>;
}

export function Step({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <li className="relative pb-6 pl-7 last:pb-0 [counter-increment:step]">
      <span
        aria-hidden
        className="absolute -left-3 top-0 flex size-6 items-center justify-center rounded-full border border-line-strong bg-bg font-mono text-2xs font-medium text-muted before:content-[counter(step)]"
      />
      <p className="pt-0.5 text-[0.9375rem] font-medium text-fg">{title}</p>
      <div className="prose mt-1.5 text-[0.875rem]">{children}</div>
    </li>
  );
}
