"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Box, Braces, CornerDownLeft, FileText, Hash, Search as SearchIcon, BookA, FlaskConical } from "lucide-react";
import type MiniSearchType from "minisearch";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "../ui/cn";
import { Kbd } from "../ui/primitives";
import { processTerm, tokenize, type SearchRecord, type SearchRecordType } from "./tokenize";

type Status = "idle" | "loading" | "ready" | "error";

interface SearchContextValue {
  open: (query?: string) => void;
}

const SearchContext = createContext<SearchContextValue>({ open: () => {} });
export const useSearch = () => useContext(SearchContext);

let indexPromise: Promise<MiniSearchType<SearchRecord>> | null = null;

function loadIndex(basePath: string) {
  if (!indexPromise) {
    indexPromise = (async () => {
      const [{ default: MiniSearch }, res] = await Promise.all([import("minisearch"), fetch(`${basePath}/search-index.json`)]);
      if (!res.ok) throw new Error(`Search index request failed (${res.status})`);
      const records = (await res.json()) as SearchRecord[];
      const ms = new MiniSearch<SearchRecord>({
        idField: "id",
        fields: ["title", "heading", "keywords", "text"],
        storeFields: ["type", "title", "heading", "url", "location", "badge", "ident", "text"],
        tokenize,
        processTerm,
        searchOptions: {
          boost: { title: 4, heading: 3, keywords: 2.5, text: 1 },
          prefix: (term) => term.length > 1,
          fuzzy: (term) => (term.length > 5 ? 0.15 : false),
          combineWith: "AND",
        },
      });
      ms.addAll(records);
      return ms;
    })().catch((error) => {
      indexPromise = null;
      throw error;
    });
  }
  return indexPromise;
}

type Result = SearchRecord & { score: number; terms: string[] };

const filters: { id: "all" | SearchRecordType | "docs"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "docs", label: "Docs" },
  { id: "entity", label: "Catalog" },
  { id: "fact", label: "Fields & signals" },
  { id: "term", label: "Glossary" },
];

const typeIcon: Record<SearchRecordType, typeof FileText> = {
  doc: FileText,
  section: Hash,
  entity: Box,
  term: BookA,
  simulation: FlaskConical,
  fact: Braces,
};

function snippet(text: string, terms: string[], max = 150): ReactNode {
  if (!text) return null;
  const lower = text.toLowerCase();
  let at = -1;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  const start = Math.max(0, at - 40);
  const slice = (start > 0 ? "…" : "") + text.slice(start, start + max) + (start + max < text.length ? "…" : "");
  if (!terms.length) return slice;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return slice.split(re).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-[2px] bg-transparent text-fg underline decoration-[color-mix(in_oklch,var(--accent-base)_60%,transparent)] decoration-2 underline-offset-2">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export function SearchProvider({ basePath, children }: { basePath: string; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [initial, setInitial] = useState("");

  const open = useCallback((query?: string) => {
    setInitial(query ?? "");
    setOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setInitial("");
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const value = useMemo(() => ({ open }), [open]);
  return (
    <SearchContext.Provider value={value}>
      {children}
      <Dialog.Root open={isOpen} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[oklch(0.1_0_0/0.35)] backdrop-blur-[1px] data-[state=open]:animate-[fade-in_120ms_ease-out]" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed left-1/2 top-[12vh] z-50 flex max-h-[min(36rem,76vh)] w-[min(40rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col overflow-hidden rounded-lg bg-raised shadow-overlay outline-none"
          >
            <Dialog.Title className="sr-only">Search</Dialog.Title>
            {isOpen && <SearchPanel basePath={basePath} initial={initial} onClose={() => setOpen(false)} />}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </SearchContext.Provider>
  );
}

function SearchPanel({ basePath, initial, onClose }: { basePath: string; initial: string; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState(initial);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const [active, setActive] = useState(0);
  const [index, setIndex] = useState<MiniSearchType<SearchRecord> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStatus("loading");
    loadIndex(basePath)
      .then((ms) => {
        setIndex(ms);
        setStatus("ready");
      })
      .catch((e: Error) => {
        setError(e.message);
        setStatus("error");
      });
  }, [basePath]);

  const results = useMemo<Result[]>(() => {
    if (!index || !query.trim()) return [];
    const typeFilter = (r: { type: SearchRecordType }) =>
      filter === "all" ? true : filter === "docs" ? r.type === "doc" || r.type === "section" : r.type === filter;
    let hits = index.search(query, { filter: (r) => typeFilter(r as unknown as SearchRecord) });
    if (!hits.length) hits = index.search(query, { combineWith: "OR", filter: (r) => typeFilter(r as unknown as SearchRecord) });
    // An exact identifier match (e.g. "catalog-cache") is almost always what the reader wants.
    const q = query.trim().toLowerCase();
    const ranked = hits.map((h) => {
      const r = h as unknown as SearchRecord;
      const exact = r.ident?.toLowerCase() === q || r.title.toLowerCase() === q;
      // Facts (fields, scenarios, alerts) are precise but narrow: let the entity or document that owns them lead.
      const weight = r.type === "fact" && !exact ? 0.55 : 1;
      return { ...r, score: exact ? h.score * 4 + 1000 : h.score * weight, terms: h.terms };
    });
    ranked.sort((a, b) => b.score - a.score);
    return ranked.slice(0, 40);
  }, [index, query, filter]);

  useEffect(() => setActive(0), [query, filter]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (r: Result | undefined) => {
    if (!r) return;
    onClose();
    router.push(r.url);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[active]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      const i = filters.findIndex((f) => f.id === filter);
      setFilter(filters[(i + (e.shiftKey ? filters.length - 1 : 1)) % filters.length]!.id);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <SearchIcon size={16} className="shrink-0 text-subtle" aria-hidden />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search docs, services, fields, errors, alerts…"
          aria-label="Search"
          aria-controls="search-results"
          aria-activedescendant={results[active] ? `search-result-${active}` : undefined}
          role="combobox"
          aria-expanded={results.length > 0}
          spellCheck={false}
          className="h-12 flex-1 bg-transparent text-[0.9375rem] text-fg outline-none placeholder:text-subtle"
        />
        <Kbd>Esc</Kbd>
      </div>
      <div className="flex items-center gap-1 border-b border-line px-3 py-1.5" role="tablist" aria-label="Result type">
        {filters.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "h-6 rounded-sm px-2 text-xs font-medium text-subtle transition-colors hover:text-fg",
              filter === f.id && "bg-active text-fg",
            )}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-auto hidden items-center gap-1 text-2xs text-subtle sm:flex">
          <Kbd>Tab</Kbd> to filter
        </span>
      </div>
      <div ref={listRef} id="search-results" role="listbox" className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {status === "loading" && <p className="px-3 py-8 text-center text-[0.8125rem] text-subtle">Loading search index…</p>}
        {status === "error" && (
          <p className="px-3 py-8 text-center text-[0.8125rem] text-danger">Search is unavailable: {error}</p>
        )}
        {status === "ready" && !query.trim() && (
          <p className="px-3 py-8 text-center text-[0.8125rem] text-subtle">
            Search by title, endpoint path, response field, error code, alert, config key or table column.
          </p>
        )}
        {status === "ready" && query.trim() && !results.length && (
          <p className="px-3 py-8 text-center text-[0.8125rem] text-subtle">
            No results for <span className="text-fg">“{query}”</span>
          </p>
        )}
        {results.map((r, i) => {
          const Icon = typeIcon[r.type];
          return (
            <div
              key={r.id}
              id={`search-result-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => go(r)}
              className={cn("flex cursor-pointer gap-3 rounded-md px-3 py-2", i === active && "bg-hover")}
            >
              <Icon size={15} strokeWidth={1.75} className={cn("mt-0.5 shrink-0", i === active ? "text-fg" : "text-subtle")} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="truncate text-[0.8125rem] font-medium text-fg">{r.heading ?? r.title}</span>
                  {r.badge && <span className="shrink-0 text-2xs capitalize text-subtle">{r.badge}</span>}
                </div>
                <div className="truncate text-2xs text-subtle">{r.location}</div>
                {r.text && <div className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">{snippet(r.text, r.terms)}</div>}
              </div>
              {i === active && <CornerDownLeft size={13} className="mt-1 shrink-0 text-subtle" aria-hidden />}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-2xs text-subtle">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navigate
        </span>
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd> open
        </span>
        <span className="ml-auto">{status === "ready" && index ? `${index.documentCount.toLocaleString()} indexed records · local` : ""}</span>
      </div>
    </div>
  );
}

export function SearchTrigger({ className }: { className?: string }) {
  const { open } = useSearch();
  const [mac, setMac] = useState(true);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  return (
    <button
      type="button"
      onClick={() => open()}
      className={cn(
        "group flex h-8 items-center gap-2 rounded-md border border-line bg-inset pl-2.5 pr-1.5 text-[0.8125rem] text-subtle transition-colors hover:border-line-strong hover:text-muted",
        className,
      )}
    >
      <SearchIcon size={14} aria-hidden />
      <span className="flex-1 text-left">Search</span>
      <span className="hidden items-center gap-0.5 sm:flex">
        <Kbd>{mac ? "⌘" : "Ctrl"}</Kbd>
        <Kbd>K</Kbd>
      </span>
    </button>
  );
}
