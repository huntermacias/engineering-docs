import { Atlas } from "../atlas/atlas";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { EntityTypeConfig } from "../../config/schema";
import type { Entity, Relation } from "../../content/catalog";
import type { Source } from "../../content/source";
import { Icon } from "../../ui/icon";
import { Tag } from "../../ui/primitives";
import { EntityNeighbourhood } from "./neighbourhood";

const lifecycleTone = { production: "ok", beta: "accent", experimental: "warn", deprecated: "danger", retired: "neutral" } as const;

function Frame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[72rem] px-4 pb-24 pt-8 md:px-6">{children}</div>;
}

function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[0.8125rem] text-subtle">
      {items.map((item, i) => (
        <span key={item.label} className="flex items-center gap-1">
          {i > 0 && <ChevronRight size={12} className="opacity-60" aria-hidden />}
          {item.href ? (
            <Link href={item.href} className="transition-colors hover:text-fg">
              {item.label}
            </Link>
          ) : (
            <span className="text-muted">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function EntityTable({ entities, showType = false }: { entities: Entity[]; showType?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[40rem] text-[0.8125rem]">
        <thead>
          <tr className="border-b border-line bg-inset text-left text-xs text-subtle">
            <th className="px-4 py-2 font-medium">Name</th>
            {showType && <th className="px-4 py-2 font-medium">Type</th>}
            <th className="px-4 py-2 font-medium">Owner</th>
            <th className="px-4 py-2 font-medium">Lifecycle</th>
            <th className="px-4 py-2 text-right font-medium">Relations</th>
          </tr>
        </thead>
        <tbody>
          {entities.map((e) => (
            <tr key={e.id} className="group border-b border-line last:border-0 hover:bg-inset">
              <td className="px-4 py-2.5">
                <Link href={e.url} className="flex items-start gap-2.5">
                  <Icon name={e.typeConfig.icon} size={14} className="mt-0.5 shrink-0 text-subtle group-hover:text-fg" />
                  <span className="min-w-0">
                    <span className="block font-medium text-fg">{e.name}</span>
                    <span className="line-clamp-1 text-xs text-subtle">{e.summary}</span>
                  </span>
                </Link>
              </td>
              {showType && <td className="whitespace-nowrap px-4 py-2.5 text-muted">{e.typeConfig.label}</td>}
              <td className="whitespace-nowrap px-4 py-2.5 text-muted">{e.owner ?? "—"}</td>
              <td className="px-4 py-2.5">{e.lifecycle ? <Tag tone={lifecycleTone[e.lifecycle]} className="capitalize">{e.lifecycle}</Tag> : <span className="text-subtle">—</span>}</td>
              <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-muted">{e.outgoing.length + e.incoming.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CatalogIndexPage({ source }: { source: Source }) {
  const { catalog } = source;
  const types = catalog.types.filter((t) => catalog.byType(t.id).length);
  return (
    <Frame>
      <Crumbs items={[{ label: "Catalog" }]} />
      <header className="mt-4 max-w-[44rem]">
        <h1 className="text-[1.875rem] font-semibold tracking-[-0.022em]">Catalog</h1>
        <p className="mt-3 text-[1.0625rem] leading-relaxed text-muted">
          Every system, service, interface and datastore, with its owner, its relationships and the documents that explain it.
        </p>
      </header>
      <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3 border-y border-line py-4">
        {types.map((t) => (
          <Link key={t.id} href={`/catalog/${t.id}/`} className="group flex items-center gap-2 text-[0.8125rem]">
            <Icon name={t.icon} size={14} className="text-subtle group-hover:text-fg" />
            <span className="text-muted group-hover:text-fg">{t.plural}</span>
            <span className="font-mono text-xs tabular-nums text-subtle">{catalog.byType(t.id).length}</span>
          </Link>
        ))}
      </div>
      <section className="mt-10" aria-labelledby="atlas-title">
        <h2 id="atlas-title" className="mb-1 text-[0.9375rem] font-semibold">The system, layer by layer</h2>
        <p className="mb-4 text-[0.8125rem] text-muted">Hover any component to see everything above and below it that it connects to.</p>
        <Atlas source={source} />
      </section>
      {types.map((t) => (
        <section key={t.id} className="mt-10" aria-labelledby={`type-${t.id}`}>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id={`type-${t.id}`} className="text-[0.9375rem] font-semibold">
              {t.plural}
            </h2>
            <Link href={`/catalog/${t.id}/`} className="text-xs text-subtle hover:text-fg">
              View all
            </Link>
          </div>
          <EntityTable entities={catalog.byType(t.id)} />
        </section>
      ))}
    </Frame>
  );
}

export function CatalogTypePage({ source, type }: { source: Source; type: EntityTypeConfig }) {
  const entities = source.catalog.byType(type.id);
  return (
    <Frame>
      <Crumbs items={[{ label: "Catalog", href: "/catalog/" }, { label: type.plural }]} />
      <header className="mt-4 max-w-[44rem]">
        <h1 className="flex items-center gap-3 text-[1.875rem] font-semibold tracking-[-0.022em]">{type.plural}</h1>
        {type.description && <p className="mt-3 text-[1.0625rem] leading-relaxed text-muted">{type.description}</p>}
      </header>
      <div className="mt-8">
        {entities.length ? <EntityTable entities={entities} /> : <p className="text-muted">No {type.plural.toLowerCase()} are registered yet.</p>}
      </div>
    </Frame>
  );
}

function groupRelations(relations: Relation[], key: "target" | "source") {
  const groups = new Map<string, Relation[]>();
  for (const r of relations) {
    const list = groups.get(r.label) ?? [];
    list.push(r);
    groups.set(r.label, list);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items, key }));
}

function FieldValue({ value, kind }: { value: string | number | string[]; kind: string }) {
  if (Array.isArray(value)) return <span className="text-fg">{value.join(", ")}</span>;
  if (kind === "url")
    return (
      <a href={String(value)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-fg underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--fg-muted)]">
        {String(value).replace(/^https?:\/\//, "")}
        <ArrowUpRight size={12} aria-hidden />
      </a>
    );
  if (kind === "code") return <code className="font-mono text-[0.78rem] text-fg">{value}</code>;
  return <span className="text-fg">{value}</span>;
}

export function EntityPage({ source, entity }: { source: Source; entity: Entity }) {
  const { catalog } = source;
  const outgoing = groupRelations(entity.outgoing, "target");
  const incoming = groupRelations(entity.incoming, "source");
  const fields = entity.typeConfig.fields.filter((f) => entity.fields[f.key] !== undefined);

  return (
    <Frame>
      <Crumbs items={[{ label: "Catalog", href: "/catalog/" }, { label: entity.typeConfig.plural, href: `/catalog/${entity.type}/` }, { label: entity.name }]} />
      <header className="mt-4 flex flex-col gap-3 border-b border-line pb-7">
        <div className="flex items-center gap-2 text-[0.8125rem] text-subtle">
          <Icon name={entity.typeConfig.icon} size={14} />
          {entity.typeConfig.label}
          <span className="text-line-strong">·</span>
          <code className="font-mono text-xs">{entity.id}</code>
        </div>
        <h1 className="text-[1.875rem] font-semibold leading-tight tracking-[-0.022em]">{entity.name}</h1>
        {entity.summary && <p className="max-w-[46rem] text-[1.0625rem] leading-relaxed text-muted">{entity.summary}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {entity.lifecycle && <Tag tone={lifecycleTone[entity.lifecycle]} className="capitalize">{entity.lifecycle}</Tag>}
          {entity.tags.map((t) => (
            <Tag key={t}>{t}</Tag>
          ))}
        </div>
      </header>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          {(entity.outgoing.length > 0 || entity.incoming.length > 0) && (
            <section aria-labelledby="neighbourhood">
              <h2 id="neighbourhood" className="mb-3 text-[0.9375rem] font-semibold">
                Relationships
              </h2>
              <EntityNeighbourhood source={source} entity={entity} />
              <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 sm:grid-cols-2">
                {[...outgoing, ...incoming].map((group) => (
                  <div key={`${group.key}:${group.label}`}>
                    <h3 className="mb-2 text-xs font-medium capitalize text-subtle">{group.label}</h3>
                    <ul className="flex flex-col gap-0.5">
                      {group.items.map((r) => {
                        const other = catalog.entities.get(r[group.key])!;
                        return (
                          <li key={`${r.source}-${r.target}-${r.type}`}>
                            <Link href={other.url} className="group -mx-2 flex items-start gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-hover">
                              <Icon name={other.typeConfig.icon} size={14} className="mt-0.5 shrink-0 text-subtle group-hover:text-fg" />
                              <span className="min-w-0">
                                <span className="block text-[0.8125rem] text-fg">{other.name}</span>
                                {r.note && <span className="block text-xs leading-relaxed text-subtle">{r.note}</span>}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}
          <section aria-labelledby="docs" className="mt-10">
            <h2 id="docs" className="mb-3 text-[0.9375rem] font-semibold">
              Documentation
            </h2>
            {entity.documentedIn.length ? (
              <ul className="divide-y divide-[var(--border)] rounded-lg border border-line">
                {entity.documentedIn.map((d) => (
                  <li key={d.url}>
                    <Link href={d.url} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-inset">
                      <span className="text-[0.8125rem] font-medium text-fg">{d.title}</span>
                      <span className="ml-auto text-xs capitalize text-subtle">{d.kind}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.8125rem] text-subtle">
                No documents reference <code className="font-mono">{entity.id}</code> yet. Add it to a document’s <code className="font-mono">entities</code> frontmatter to link them.
              </p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-6 text-[0.8125rem]">
          <dl className="flex flex-col divide-y divide-[var(--border)] rounded-lg border border-line">
            {entity.owner && (
              <div className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-subtle">Owner</dt>
                <dd className="text-right text-fg">{entity.owner}</dd>
              </div>
            )}
            {fields.map((f) => (
              <div key={f.key} className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="shrink-0 text-subtle">{f.label}</dt>
                <dd className="min-w-0 break-words text-right">
                  <FieldValue value={entity.fields[f.key]!} kind={f.kind} />
                </dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 px-4 py-2.5">
              <dt className="text-subtle">Defined in</dt>
              <dd className="min-w-0 truncate text-right font-mono text-xs text-muted">{entity.file.replace(/^content\//, "")}</dd>
            </div>
          </dl>
          {entity.links.length > 0 && (
            <div>
              <h2 className="mb-2 text-xs font-medium text-subtle">Resources</h2>
              <ul className="flex flex-col gap-1">
                {entity.links.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className="inline-flex items-center gap-1.5 text-fg hover:underline" target={/^https?:/.test(l.href) ? "_blank" : undefined} rel="noreferrer">
                      {l.label}
                      {/^https?:/.test(l.href) && <ArrowUpRight size={12} className="text-subtle" aria-hidden />}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </Frame>
  );
}
