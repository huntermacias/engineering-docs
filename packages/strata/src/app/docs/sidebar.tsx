"use client";

import { ChevronRight, ExternalLink, ListFilter, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { NavNode } from "../../content/nav";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";

type Folder = Extract<NavNode, { type: "folder" }>;

function normalize(path: string) {
  return path.endsWith("/") ? path : `${path}/`;
}

function containsUrl(node: NavNode, url: string): boolean {
  if (node.type === "page") return node.url === url;
  if (node.type === "folder") return node.index?.url === url || node.children.some((c) => containsUrl(c, url));
  return false;
}

/** Returns only nodes whose title matches, keeping the folders that lead to them. */
function filterTree(nodes: NavNode[], q: string): NavNode[] {
  const out: NavNode[] = [];
  for (const n of nodes) {
    if (n.type === "page" || n.type === "link") {
      if (n.title.toLowerCase().includes(q)) out.push(n);
    } else if (n.type === "folder") {
      if (n.title.toLowerCase().includes(q)) out.push(n);
      else {
        const children = filterTree(n.children, q);
        if (children.length) out.push({ ...n, children, defaultOpen: true });
      }
    }
  }
  return out;
}

function countPages(nodes: NavNode[]): number {
  return nodes.reduce((sum, n) => sum + (n.type === "page" ? 1 : n.type === "folder" ? countPages(n.children) + (n.index ? 1 : 0) : 0), 0);
}

export function DocsSidebar({ tree, className, onNavigate }: { tree: NavNode[]; className?: string; onNavigate?: () => void }) {
  const pathname = normalize(usePathname() ?? "/");
  const [query, setQuery] = useState("");

  // Folders flagged as `root` become isolated sections with their own sidebar.
  const roots = useMemo(() => tree.filter((n): n is Folder => n.type === "folder" && n.root), [tree]);
  const activeRoot = roots.find((r) => containsUrl(r, pathname));
  const visible = activeRoot ? activeRoot.children : tree.filter((n) => !(n.type === "folder" && n.root));
  const shown = query.trim() ? filterTree(visible, query.trim().toLowerCase()) : visible;
  const total = useMemo(() => countPages(tree), [tree]);

  return (
    <nav aria-label="Documentation" className={cn("flex min-h-0 flex-col", className)}>
      {roots.length > 0 && (
        <div className="mb-3 flex flex-col gap-0.5 border-b border-line pb-3">
          {roots.map((r) => {
            const href = r.index?.url ?? firstUrl(r.children) ?? "#";
            const active = r === activeRoot;
            return (
              <Link
                key={r.slug}
                href={href}
                onClick={onNavigate}
                className={cn(
                  "flex h-8 items-center gap-2.5 rounded-md px-2 text-[0.8125rem] font-medium text-muted transition-colors hover:bg-hover hover:text-fg",
                  active && "bg-hover text-fg",
                )}
              >
                <span className={cn("flex size-5 items-center justify-center rounded-sm border border-line", active && "border-line-strong bg-raised")}>
                  <Icon name={r.icon ?? "book"} size={12} />
                </span>
                {r.title}
              </Link>
            );
          })}
        </div>
      )}
      {total > 30 && (
        <div className="relative mb-2">
          <ListFilter size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-subtle" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter pages"
            aria-label="Filter navigation"
            className="h-7 w-full rounded-md border border-transparent bg-transparent pl-7 pr-7 text-[0.8125rem] text-fg outline-none placeholder:text-subtle hover:border-line focus:border-line-strong focus:bg-inset"
          />
          {query && (
            <button aria-label="Clear filter" onClick={() => setQuery("")} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-subtle hover:text-fg">
              <X size={13} />
            </button>
          )}
        </div>
      )}
      <ul className="flex flex-col gap-px">
        {shown.map((node, i) => (
          <NavItem key={key(node, i)} node={node} depth={0} pathname={pathname} forceOpen={!!query} onNavigate={onNavigate} />
        ))}
        {query && !shown.length && <li className="px-2 py-3 text-[0.8125rem] text-subtle">No pages match “{query}”.</li>}
      </ul>
    </nav>
  );
}

function firstUrl(nodes: NavNode[]): string | undefined {
  for (const n of nodes) {
    if (n.type === "page") return n.url;
    if (n.type === "folder") return n.index?.url ?? firstUrl(n.children);
  }
}

function key(node: NavNode, i: number) {
  return `${node.type}:${"url" in node ? node.url : "slug" in node ? node.slug : node.title}:${i}`;
}

function NavItem({ node, depth, pathname, forceOpen, onNavigate }: { node: NavNode; depth: number; pathname: string; forceOpen: boolean; onNavigate?: () => void }) {
  if (node.type === "separator") {
    return <li className={cn("px-2 pb-1.5 text-xs font-medium text-fg", depth === 0 ? "mt-5 first:mt-0" : "mt-3")}>{node.title}</li>;
  }
  if (node.type === "link") {
    return (
      <li>
        <a href={node.url} target="_blank" rel="noreferrer" className={itemClass(false, depth)} style={{ paddingLeft: `${8 + depth * 12}px` }}>
          <span className="flex-1 truncate">{node.title}</span>
          <ExternalLink size={12} className="text-subtle" aria-hidden />
        </a>
      </li>
    );
  }
  if (node.type === "page") {
    const active = node.url === pathname;
    return (
      <li>
        <ItemLink href={node.url} active={active} depth={depth} onNavigate={onNavigate}>
          <span className="flex-1 truncate">{node.title}</span>
          {node.status && <span className="text-2xs capitalize text-subtle">{node.status}</span>}
        </ItemLink>
      </li>
    );
  }
  return <FolderItem node={node} depth={depth} pathname={pathname} forceOpen={forceOpen} onNavigate={onNavigate} />;
}

function FolderItem({ node, depth, pathname, forceOpen, onNavigate }: { node: Folder; depth: number; pathname: string; forceOpen: boolean; onNavigate?: () => void }) {
  const containsActive = containsUrl(node, pathname);
  const [open, setOpen] = useState(node.defaultOpen || containsActive);
  useEffect(() => {
    if (containsActive) setOpen(true);
  }, [containsActive]);
  const isOpen = open || forceOpen;
  const indexActive = node.index?.url === pathname;

  const toggle = (
    <button
      type="button"
      aria-label={isOpen ? `Collapse ${node.title}` : `Expand ${node.title}`}
      aria-expanded={isOpen}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOpen(!isOpen);
      }}
      className="-mr-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-subtle hover:bg-active hover:text-fg"
    >
      <ChevronRight size={13} className={cn("transition-transform duration-150", isOpen && "rotate-90")} aria-hidden />
    </button>
  );

  return (
    <li>
      {node.index ? (
        <ItemLink href={node.index.url} active={indexActive} depth={depth} onNavigate={onNavigate}>
          <span className={cn("flex-1 truncate", containsActive && !indexActive && "text-fg")}>{node.title}</span>
          {toggle}
        </ItemLink>
      ) : (
        <button type="button" onClick={() => setOpen(!isOpen)} aria-expanded={isOpen} className={cn(itemClass(false, depth), "w-full text-left", containsActive && "text-fg")} style={{ paddingLeft: `${8 + depth * 12}px` }}>
          <span className="flex-1 truncate">{node.title}</span>
          <ChevronRight size={13} className={cn("text-subtle transition-transform duration-150", isOpen && "rotate-90")} aria-hidden />
        </button>
      )}
      {isOpen && (
        <ul className={cn("relative mt-px flex flex-col gap-px", "before:absolute before:bottom-1 before:left-[var(--guide)] before:top-1 before:w-px before:bg-[var(--border)]")} style={{ ["--guide" as string]: `${depth * 12 + 14}px` }}>
          {node.children.map((c, i) => (
            <NavItem key={key(c, i)} node={c} depth={depth + 1} pathname={pathname} forceOpen={forceOpen} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
    </li>
  );
}

function itemClass(active: boolean, depth: number) {
  return cn(
    "relative flex min-h-7 items-center gap-2 rounded-md py-1 pr-2 text-[0.8125rem] leading-snug transition-colors",
    active ? "bg-accent-soft font-medium text-fg" : "text-muted hover:bg-hover hover:text-fg",
  );
}

function ItemLink({ href, active, depth, children, onNavigate }: { href: string; active: boolean; depth: number; children: React.ReactNode; onNavigate?: () => void }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <Link
      ref={ref}
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={itemClass(active, depth)}
      style={{ paddingLeft: `${8 + depth * 12}px` }}
    >
      {depth > 0 && (
        <span
          aria-hidden
          className={cn("absolute bottom-1 top-1 w-px", active ? "bg-accent" : "bg-transparent")}
          style={{ left: `${(depth - 1) * 12 + 14}px` }}
        />
      )}
      {children}
    </Link>
  );
}
