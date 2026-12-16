import { ArrowRight, Clock } from "lucide-react";
import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import type { ReactNode } from "react";
import type { NavNode } from "../../content/nav";
import { resolveHref, type RenderContext } from "../../components/registry";
import { cn } from "../../ui/cn";
import { HomeSearch } from "./home-search";
import { Atlas as AtlasStrata } from "../atlas/atlas";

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

  const Hero = ({ title, eyebrow, children }: { title: string; eyebrow?: string; children?: ReactNode }) => (
    <section className="border-b border-line">
      <div className="mx-auto max-w-[72rem] px-4 pb-14 pt-16 md:px-6 md:pt-20">
        {eyebrow && <p className="mb-4 text-[0.8125rem] font-medium text-accent-text">{eyebrow}</p>}
        <h1 className="max-w-[44rem] text-[2.5rem] font-semibold leading-[1.08] tracking-[-0.03em] text-fg md:text-[2.875rem]">{title}</h1>
        <div className="mt-5 max-w-[40rem] text-[1.0625rem] leading-relaxed text-muted [&_a]:text-fg [&_a]:underline [&_a]:decoration-[var(--border-strong)] [&_a]:underline-offset-4">{children}</div>
        <HomeSearch className="mt-8 max-w-[36rem]" />
      </div>
    </section>
  );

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

  const Paths = ({ children }: { children: ReactNode }) => <ol className="grid grid-cols-[minmax(0,1fr)] gap-px overflow-hidden rounded-lg border border-line bg-[var(--border)] md:grid-cols-2 lg:grid-cols-4">{children}</ol>;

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
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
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

  const Columns = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">{children}</div>;
  const Column = ({ title, description, children }: { title: string; description?: string; children: ReactNode }) => (
    <div>
      <h2 className="text-[1.125rem] font-semibold tracking-[-0.01em] text-fg">{title}</h2>
      {description && <p className="mb-4 mt-1 text-[0.875rem] text-muted">{description}</p>}
      {children}
    </div>
  );

  /**
   * Questions people actually arrive with, each answered by a live view of the
   * model rather than a page to read. Grouped by the role that usually asks.
   */
  const Questions = ({ children }: { children: ReactNode }) => (
    <ol className="grid grid-cols-[minmax(0,1fr)] border-t border-line md:grid-cols-2 md:gap-x-10" data-component="questions">
      {children}
    </ol>
  );
  const Ask = ({ href, role, answer, children }: { href: string; role: string; answer: string; children: ReactNode }) => (
    <li className="border-b border-line">
      <Link href={resolveHref(ctx, href, "Ask")} className="group grid grid-cols-[minmax(0,1fr)] items-baseline gap-x-4 gap-y-1 py-3.5 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
        <span className="font-mono text-2xs uppercase tracking-[0.06em] text-subtle">{role}</span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex items-baseline gap-1.5 text-[0.9375rem] font-medium leading-snug text-fg [overflow-wrap:anywhere]">
            <span className="decoration-[var(--border-strong)] underline-offset-4 group-hover:underline">{children}</span>
            <ArrowRight size={13} className="hidden shrink-0 -translate-x-1 self-center md:block text-subtle opacity-0 transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
          </span>
          <span className="text-[0.8125rem] leading-snug text-muted">{answer}</span>
        </span>
      </Link>
    </li>
  );

  const Atlas = () => <AtlasStrata source={source} />;

  return { Questions, Ask, Atlas, Hero, Section, Paths, PathStep, SectionIndex, Decisions, Verification, Columns, Column };
}
