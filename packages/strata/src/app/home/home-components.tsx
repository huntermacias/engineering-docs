import { ArrowRight, Clock } from "lucide-react";
import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import type { ReactNode } from "react";
import type { NavNode } from "../../content/nav";
import { resolveHref, type RenderContext } from "../../components/registry";
import { cn } from "../../ui/cn";
import { HomeSearch } from "./home-search";

function daysAgo(iso: string) {
  const fixed = process.env.STRATA_BUILD_DATE;
  const now = fixed ? new Date(`${fixed}T00:00:00Z`) : new Date();
  return Math.floor((now.getTime() - new Date(`${iso}T00:00:00Z`).getTime()) / 86_400_000);
}

/**
 * Components available only on the homepage. All figures they show are
 * computed from the content itself, never typed in by hand.
 */
export function homeComponents(ctx: RenderContext): MDXComponents {
  const { source } = ctx;

  const Hero = ({ title, eyebrow, children }: { title: string; eyebrow?: string; children?: ReactNode }) => {
    const docs = source.docs.filter((d) => !d.frontmatter.hidden).length;
    const entities = source.catalog.entities.size;
    const decisions = source.docs.filter((d) => d.frontmatter.kind === "decision").length;
    return (
      <section className="border-b border-line">
        <div className="mx-auto grid max-w-[72rem] gap-10 px-4 pb-14 pt-16 md:px-6 md:pt-20 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
          <div>
            {eyebrow && <p className="mb-4 text-[0.8125rem] font-medium text-accent-text">{eyebrow}</p>}
            <h1 className="max-w-[40rem] text-[2.5rem] font-semibold leading-[1.08] tracking-[-0.03em] text-fg md:text-[2.875rem]">{title}</h1>
            <div className="mt-5 max-w-[38rem] text-[1.0625rem] leading-relaxed text-muted [&_a]:text-fg [&_a]:underline [&_a]:decoration-[var(--border-strong)] [&_a]:underline-offset-4">{children}</div>
            <HomeSearch className="mt-8 max-w-[34rem]" />
          </div>
          <ul className="grid grid-cols-3 content-end gap-px self-end overflow-hidden rounded-lg border border-line bg-[var(--border)] lg:grid-cols-1">
            {[
              { label: "Documents", value: docs, href: "/docs/" },
              { label: "Catalog entities", value: entities, href: "/catalog/" },
              { label: "Decision records", value: decisions, href: "/docs/" },
            ].map((s) => (
              <li key={s.label} className="contents">
              <Link href={s.href} className="group flex flex-col gap-0.5 bg-bg px-4 py-3 transition-colors hover:bg-inset lg:flex-row lg:items-baseline lg:justify-between">
                <span className="order-2 text-xs text-subtle lg:order-1 lg:text-[0.8125rem]">{s.label}</span>
                <span className="order-1 font-mono text-xl tabular-nums text-fg lg:order-2 lg:text-base">{s.value}</span>
              </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  };

  const Section = ({ title, description, children, className }: { title?: string; description?: string; children: ReactNode; className?: string }) => (
    <section className={cn("mx-auto max-w-[72rem] px-4 py-12 md:px-6", className)}>
      {title && (
        <header className="mb-6 flex flex-col gap-1">
          <h2 className="text-[1.125rem] font-semibold tracking-[-0.01em] text-fg">{title}</h2>
          {description && <p className="max-w-[44rem] text-[0.9375rem] text-muted">{description}</p>}
        </header>
      )}
      {children}
    </section>
  );

  const Paths = ({ children }: { children: ReactNode }) => <ol className="grid gap-px overflow-hidden rounded-lg border border-line bg-[var(--border)] md:grid-cols-2 lg:grid-cols-4">{children}</ol>;

  const PathStep = ({ href, title, step, children }: { href: string; title: string; step?: string; children?: ReactNode }) => (
    <li className="bg-bg">
      <Link href={resolveHref(ctx, href, "PathStep")} className="group flex h-full flex-col gap-2 p-5 transition-colors hover:bg-inset">
        {step && <span className="font-mono text-2xs text-subtle">{step}</span>}
        <span className="flex items-center gap-1.5 text-[0.9375rem] font-medium text-fg">
          {title}
          <ArrowRight size={14} className="-translate-x-1 text-subtle opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
        </span>
        <span className="text-[0.8125rem] leading-relaxed text-muted">{children}</span>
      </Link>
    </li>
  );

  /** Dense index of every top-level documentation section. */
  const SectionIndex = () => {
    const groups: { title: string; items: { title: string; url: string }[] }[] = [];
    let current: (typeof groups)[number] | null = null;
    // Loose top-level pages (outside any separator) share one "General" group, wherever they appear.
    let general: (typeof groups)[number] | null = null;
    const pagesOf = (nodes: NavNode[]): { title: string; url: string }[] =>
      nodes.flatMap((n) => (n.type === "page" ? [{ title: n.title, url: n.url }] : n.type === "folder" ? [...(n.index ? [{ title: n.title, url: n.index.url }] : []), ...pagesOf(n.children)] : []));
    for (const node of source.nav) {
      if (node.type === "separator") {
        current = { title: node.title, items: [] };
        groups.push(current);
      } else if (node.type === "folder") {
        groups.push({ title: node.title, items: [...(node.index ? [{ title: "Overview", url: node.index.url }] : []), ...pagesOf(node.children)] });
        current = null;
      } else if (node.type === "page") {
        if (!current) {
          if (!general) {
            general = { title: "General", items: [] };
            groups.push(general);
          }
          current = general;
        }
        current.items.push({ title: node.title, url: node.url });
      }
    }
    return (
      <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {groups
          .filter((g) => g.items.length)
          .map((g, i) => (
            <div key={`${i}:${g.title}`}>
              <h3 className="mb-2.5 text-xs font-medium text-fg">{g.title}</h3>
              <ul className="flex flex-col gap-1.5">
                {g.items.slice(0, 8).map((i) => (
                  <li key={i.url}>
                    <Link href={i.url} className="text-[0.8125rem] text-muted transition-colors hover:text-fg">
                      {i.title}
                    </Link>
                  </li>
                ))}
                {g.items.length > 8 && <li className="text-xs text-subtle">and {g.items.length - 8} more</li>}
              </ul>
            </div>
          ))}
      </div>
    );
  };

  const Decisions = ({ limit = 4 }: { limit?: number }) => {
    const items = source.docs
      .filter((d) => d.frontmatter.kind === "decision" && d.frontmatter.decision)
      .sort((a, b) => b.frontmatter.decision!.date.localeCompare(a.frontmatter.decision!.date))
      .slice(0, limit);
    return (
      <ul className="divide-y divide-[var(--border)] border-y border-line">
        {items.map((d) => (
          <li key={d.url}>
            <Link href={d.url} className="flex items-baseline gap-4 py-3 transition-colors hover:text-fg">
              <span className="w-20 shrink-0 font-mono text-xs tabular-nums text-subtle">{d.frontmatter.decision!.date}</span>
              <span className="min-w-0 flex-1 truncate text-[0.875rem] font-medium text-fg">{d.frontmatter.title}</span>
              <span className="shrink-0 text-xs capitalize text-subtle">{d.frontmatter.decision!.status}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  };

  /** Documents whose verification is oldest relative to their review interval. */
  const Verification = ({ limit = 5 }: { limit?: number }) => {
    const items = source.docs
      .filter((d) => d.frontmatter.lastVerified)
      .map((d) => ({ d, age: daysAgo(d.frontmatter.lastVerified!), due: d.frontmatter.verifyEvery }))
      .sort((a, b) => b.age / b.due - a.age / a.due)
      .slice(0, limit);
    return (
      <ul className="divide-y divide-[var(--border)] border-y border-line">
        {items.map(({ d, age, due }) => {
          const overdue = age > due;
          return (
            <li key={d.url}>
              <Link href={d.url} className="flex items-baseline gap-4 py-3">
                <span className="min-w-0 flex-1 truncate text-[0.875rem] font-medium text-fg">{d.frontmatter.title}</span>
                <span className="shrink-0 text-xs text-subtle">{d.frontmatter.owner}</span>
                <span className={cn("flex w-28 shrink-0 items-center justify-end gap-1 text-xs tabular-nums", overdue ? "text-warn" : "text-subtle")}>
                  {overdue && <Clock size={11} aria-hidden />}
                  {age}d / {due}d
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  };

  const Columns = ({ children }: { children: ReactNode }) => <div className="grid gap-10 lg:grid-cols-2">{children}</div>;
  const Column = ({ title, description, children }: { title: string; description?: string; children: ReactNode }) => (
    <div>
      <h2 className="text-[1.125rem] font-semibold tracking-[-0.01em] text-fg">{title}</h2>
      {description && <p className="mb-4 mt-1 text-[0.875rem] text-muted">{description}</p>}
      {children}
    </div>
  );

  return { Hero, Section, Paths, PathStep, SectionIndex, Decisions, Verification, Columns, Column };
}
