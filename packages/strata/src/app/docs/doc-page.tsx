import { ArrowLeft, ArrowRight, Box, ChevronRight, CircleCheck, Clock, Pencil, UserRound } from "lucide-react";
import Link from "next/link";
import { compileMdx } from "../../content/mdx";
import type { DocRecord, Source } from "../../content/source";
import { findPath } from "../../content/nav";
import { createMdxComponents } from "../../components/registry";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/icon";
import { Tag } from "../../ui/primitives";
import { Toc } from "./toc";

const KIND_LABEL: Record<string, string> = {
  guide: "Guide",
  concept: "Concept",
  reference: "Reference",
  runbook: "Runbook",
  decision: "Decision record",
  incident: "Incident review",
  changelog: "Changelog",
  overview: "Overview",
};

function daysBetween(a: string, b: Date) {
  return Math.floor((b.getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000);
}

/** Build-time date used for freshness checks. Override with STRATA_BUILD_DATE for reproducible builds. */
function buildDate() {
  const fixed = process.env.STRATA_BUILD_DATE;
  return fixed ? new Date(`${fixed}T00:00:00Z`) : new Date();
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export function Breadcrumbs({ source, doc }: { source: Source; doc: DocRecord }) {
  const trail = findPath(source.nav, doc.url) ?? [];
  const items = trail.filter((f) => f.index?.url !== doc.url);
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-[0.8125rem] text-subtle">
      <Link href="/docs/" className="shrink-0 transition-colors hover:text-fg">
        Docs
      </Link>
      {items.map((f) => (
        <span key={f.slug} className="flex min-w-0 items-center gap-1">
          <ChevronRight size={12} className="shrink-0 opacity-60" aria-hidden />
          {f.index ? (
            <Link href={f.index.url} className="truncate transition-colors hover:text-fg">
              {f.title}
            </Link>
          ) : (
            <span className="truncate">{f.title}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function MetaBar({ doc, source }: { doc: DocRecord; source: Source }) {
  const fm = doc.frontmatter;
  const stale = fm.lastVerified ? daysBetween(fm.lastVerified, buildDate()) > fm.verifyEvery : false;
  const editUrl = source.project.config.editUrl;
  return (
    <dl className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.8125rem] text-subtle">
      <div className="flex items-center gap-1.5">
        <dt className="sr-only">Type</dt>
        <dd className="text-muted">{KIND_LABEL[fm.kind]}</dd>
      </div>
      {fm.owner && (
        <div className="flex items-center gap-1.5">
          <dt className="flex items-center">
            <UserRound size={13} aria-hidden />
            <span className="sr-only">Owner</span>
          </dt>
          <dd className="text-muted">{fm.owner}</dd>
        </div>
      )}
      {fm.lastVerified && (
        <div className="flex items-center gap-1.5" title={stale ? `Not verified within ${fm.verifyEvery} days` : undefined}>
          <dt className="flex items-center">
            {stale ? <Clock size={13} className="text-warn" aria-hidden /> : <CircleCheck size={13} aria-hidden />}
            <span className="sr-only">Last verified</span>
          </dt>
          <dd className={stale ? "text-warn" : "text-muted"}>
            {stale ? "Verification overdue · " : "Verified "}
            <time dateTime={fm.lastVerified}>{formatDate(fm.lastVerified)}</time>
          </dd>
        </div>
      )}
      {fm.status !== "stable" && (
        <div>
          <dt className="sr-only">Status</dt>
          <dd>
            <Tag tone={fm.status === "deprecated" ? "danger" : "warn"} className="capitalize">
              {fm.status}
            </Tag>
          </dd>
        </div>
      )}
      {fm.decision && (
        <div className="flex items-center gap-1.5">
          <dt className="sr-only">Decision status</dt>
          <dd>
            <Tag tone={fm.decision.status === "accepted" ? "ok" : fm.decision.status === "superseded" || fm.decision.status === "rejected" ? "neutral" : "warn"} className="capitalize">
              {fm.decision.status} · {formatDate(fm.decision.date)}
            </Tag>
          </dd>
        </div>
      )}
      {editUrl && (
        <div className="ml-auto">
          <dt className="sr-only">Source</dt>
          <dd>
            <a href={`${editUrl.replace(/\/$/, "")}/${doc.file}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 transition-colors hover:text-fg">
              <Pencil size={12} aria-hidden /> Edit source
            </a>
          </dd>
        </div>
      )}
    </dl>
  );
}

function RelatedPanel({ doc, source }: { doc: DocRecord; source: Source }) {
  const entities = doc.frontmatter.entities.map((id) => source.catalog.entities.get(id)!).filter(Boolean);
  const related = doc.frontmatter.related.map((r) => source.resolveDocPath(r)!).filter(Boolean);
  // Documents that list this one as related, so relationships are navigable both ways.
  const backlinks = source.docs.filter((d) => d !== doc && d.frontmatter.related.some((r) => source.resolveDocPath(r) === doc) && !related.includes(d));
  const docs = [...related, ...backlinks];
  if (!entities.length && !docs.length) return null;
  return (
    <section aria-labelledby="related-heading" className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-8 border-t border-line pt-8 sm:grid-cols-2">
      <h2 id="related-heading" className="sr-only">
        Related
      </h2>
      {entities.length > 0 && (
        <div>
          <h3 className="mb-3 text-xs font-medium text-fg">Systems described here</h3>
          <ul className="flex flex-col gap-0.5">
            {entities.map((e) => (
              <li key={e.id}>
                <Link href={e.url} className="group -mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-hover">
                  <Icon name={e.typeConfig.icon} size={14} className="text-subtle group-hover:text-fg" />
                  <span className="text-[0.8125rem] text-fg">{e.name}</span>
                  <span className="ml-auto text-2xs text-subtle">{e.typeConfig.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {docs.length > 0 && (
        <div>
          <h3 className="mb-3 text-xs font-medium text-fg">Related reading</h3>
          <ul className="flex flex-col gap-0.5">
            {docs.map((d) => (
              <li key={d.url}>
                <Link href={d.url} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-hover">
                  <span className="text-[0.8125rem] text-fg">{d.frontmatter.title}</span>
                  <span className="ml-auto text-2xs text-subtle">{KIND_LABEL[d.frontmatter.kind]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Pager({ source, doc }: { source: Source; doc: DocRecord }) {
  const { previous, next } = source.neighbours(doc.url);
  if (!previous && !next) return null;
  const cls = "group flex flex-col gap-1 rounded-lg border border-line px-4 py-3 transition-colors hover:border-line-strong hover:bg-inset";
  return (
    <nav aria-label="Pagination" className="mt-10 grid grid-cols-2 gap-3">
      {previous ? (
        <Link href={previous.url} className={cls}>
          <span className="flex items-center gap-1 text-xs text-subtle">
            <ArrowLeft size={12} aria-hidden /> Previous
          </span>
          <span className="truncate text-[0.875rem] font-medium text-fg">{previous.title}</span>
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link href={next.url} className={cn(cls, "items-end text-right")}>
          <span className="flex items-center gap-1 text-xs text-subtle">
            Next <ArrowRight size={12} aria-hidden />
          </span>
          <span className="truncate text-[0.875rem] font-medium text-fg">{next.title}</span>
        </Link>
      )}
    </nav>
  );
}

export async function DocPage({ source, doc }: { source: Source; doc: DocRecord }) {
  const Content = await compileMdx(source, doc);
  const components = createMdxComponents({ source, doc });
  const fm = doc.frontmatter;
  const wide = fm.layout === "wide";
  return (
    <div className="flex min-w-0 flex-1 gap-12">
      <article className={cn("min-w-0 flex-1 pb-24 pt-8", wide ? "max-w-[68rem]" : "xl:max-w-[48rem]")} data-doc={doc.slug.join("/")}>
        <Breadcrumbs source={source} doc={doc} />
        <header className="mt-4 border-b border-line pb-7">
          <h1 className="text-[1.875rem] font-semibold leading-tight tracking-[-0.022em] text-fg">{fm.title}</h1>
          {fm.description && <p className="mt-3 max-w-[42rem] text-[1.0625rem] leading-relaxed text-muted">{fm.description}</p>}
          <MetaBar doc={doc} source={source} />
        </header>
        <div className={cn("prose mt-8", wide && "prose-wide")}>
          <Content components={components} />
        </div>
        <RelatedPanel doc={doc} source={source} />
        <Pager source={source} doc={doc} />
      </article>
      <aside className={cn("sticky top-[var(--header-h)] hidden h-[calc(100vh-var(--header-h))] w-[var(--toc-w)] shrink-0 overflow-y-auto pb-10 pt-10", wide ? "min-[1720px]:block" : "xl:block")}>
        <Toc entries={doc.toc} />
        {fm.entities.length > 0 && (
          <div className="mt-8 border-t border-line pt-5">
            <p className="mb-2 text-xs font-medium text-fg">In the catalog</p>
            <ul className="flex flex-col gap-1">
              {fm.entities.map((id) => {
                const e = source.catalog.entities.get(id)!;
                return (
                  <li key={id}>
                    <Link href={e.url} className="flex items-center gap-2 text-[0.8125rem] text-subtle transition-colors hover:text-fg">
                      <Box size={12} aria-hidden />
                      {e.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
