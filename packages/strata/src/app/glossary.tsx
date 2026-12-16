import type { Source } from "../content/source";

export function GlossaryPage({ source }: { source: Source }) {
  const groups = new Map<string, typeof source.glossary>();
  for (const t of source.glossary) {
    const letter = t.term[0]!.toUpperCase();
    groups.set(letter, [...(groups.get(letter) ?? []), t]);
  }
  const byId = new Map(source.glossary.map((t) => [t.id, t]));
  return (
    <div className="mx-auto w-full max-w-[52rem] px-4 pb-24 pt-8 md:px-6">
      <header className="border-b border-line pb-7">
        <h1 className="text-[1.875rem] font-semibold tracking-[-0.022em]">Glossary</h1>
        <p className="mt-3 text-[1.0625rem] leading-relaxed text-muted">Shared vocabulary used across this documentation. Terms are linked wherever they appear in a document.</p>
        <nav aria-label="Letters" className="mt-5 flex flex-wrap gap-1">
          {[...groups.keys()].map((l) => (
            <a key={l} href={`#letter-${l}`} className="flex size-7 items-center justify-center rounded-md text-[0.8125rem] font-medium text-subtle hover:bg-hover hover:text-fg">
              {l}
            </a>
          ))}
        </nav>
      </header>
      {[...groups.entries()].map(([letter, terms]) => (
        <section key={letter} id={`letter-${letter}`} className="mt-8 scroll-mt-24">
          <h2 className="mb-2 font-mono text-xs text-subtle">{letter}</h2>
          <dl className="divide-y divide-[var(--border)] border-y border-line">
            {terms.map((t) => (
              <div key={t.id} id={t.id} className="grid grid-cols-[minmax(0,1fr)] scroll-mt-24 gap-1 py-4 target:bg-accent-soft sm:grid-cols-[12rem_1fr] sm:gap-6">
                <dt className="text-[0.9375rem] font-medium text-fg">
                  {t.term}
                  {t.aliases.length > 0 && <span className="block text-xs font-normal text-subtle">{t.aliases.join(", ")}</span>}
                </dt>
                <dd className="text-[0.9375rem] leading-relaxed text-muted">
                  {t.definition}
                  {t.seeAlso.length > 0 && (
                    <span className="mt-1.5 block text-xs text-subtle">
                      See also{" "}
                      {t.seeAlso.map((id, i) => (
                        <span key={id}>
                          {i > 0 && ", "}
                          <a href={`#${id}`} className="text-fg hover:underline">
                            {byId.get(id)?.term}
                          </a>
                        </span>
                      ))}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
