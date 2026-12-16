import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../../ui/icon";

/** A compact grid of navigational links. Not for decoration: each item must lead somewhere. */
export function LinkGrid({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 3 }) {
  return (
    <div className={`not-prose grid gap-px overflow-hidden rounded-lg border border-line bg-[var(--border)] ${columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
      {children}
    </div>
  );
}

export function LinkItem({ href, title, icon, children }: { href: string; title: string; icon?: string; children?: ReactNode }) {
  const external = /^https?:/.test(href);
  const body = (
    <>
      <div className="flex items-center gap-2">
        {icon && <Icon name={icon} size={15} className="text-subtle transition-colors group-hover:text-fg" />}
        <span className="text-[0.875rem] font-medium text-fg">{title}</span>
        <ArrowUpRight size={13} className="ml-auto text-subtle opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </div>
      {children && <p className="mt-1 text-[0.8125rem] leading-relaxed text-muted">{children}</p>}
    </>
  );
  const cls = "group block bg-bg p-4 transition-colors hover:bg-inset";
  return external ? (
    <a href={href} className={cls} target="_blank" rel="noreferrer">
      {body}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {body}
    </Link>
  );
}
