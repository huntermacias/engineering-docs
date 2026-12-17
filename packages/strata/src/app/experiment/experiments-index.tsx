import Link from "next/link";
import type { Entity } from "../../content/catalog";
import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import { Tag } from "../../ui/primitives";
import { EntityChip } from "../entity/chip";
import { claimDot, claimStateLabel } from "../entity/claims";
import { StateDot } from "../entity/evidence";
import { formatDate, preview } from "../entity/parts";
import { experimentStatusLabel } from "./experiment-page";

export function experimentsOf(source: Source) {
  return [...source.catalog.entities.values()].filter((e) => e.experiment);
}

/** What experiments changed, newest first: runs with their verdicts, and claims reworded because of them. */
export function knowledgeChanges(source: Source) {
  type Change = { on: string; kind: "run"; e: Entity; run: Entity["runs"][number] } | { on: string; kind: "revision"; entity: Entity; claim: string; because: string; url: string };
  const out: Change[] = [];
  for (const e of source.catalog.entities.values()) {
    for (const run of e.runs) out.push({ on: run.date, kind: "run", e, run });
    for (const c of e.claims) for (const r of c.revisions) out.push({ on: r.until, kind: "revision", entity: e, claim: c.id, because: r.because, url: `${e.url}#claim-${c.id}` });
  }
  return out.sort((a, b) => b.on.localeCompare(a.on) || (a.kind === "revision" ? -1 : 1));
}

function Row({ source, e }: { source: Source; e: Entity }) {
  const x = e.experiment!;
  const claims = x.tests.map((ref) => source.knowledge.claim(ref)).filter((c) => !!c);
  const last = e.runs.at(-1);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-2 border-b border-line py-4 last:border-0 md:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="min-w-0">
        <Link href={e.url} className="group block">
          <span className="block text-[1rem] font-medium leading-snug text-fg group-hover:underline group-hover:decoration-[var(--border-strong)] group-hover:underline-offset-4">{x.question}</span>
        </Link>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle">
          <span className="text-muted">{e.name}</span>
          <span aria-hidden>·</span>
          <span>{x.kind}</span>
          <span aria-hidden>·</span>
          <span>{e.runs.length ? `${e.runs.length} run${e.runs.length === 1 ? "" : "s"}, last ${formatDate(last!.date)}` : "no runs yet"}</span>
          {e.runs.some((r) => r.synthetic) && (
            <Tag tone="warn" className="h-4" title="Invented demonstration data, not measurements">
              synthetic
            </Tag>
          )}
        </p>
        {claims.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {claims.map((c) => (
              <li key={c.ref} className="flex items-start gap-2 text-xs leading-relaxed text-muted">
                <StateDot state={claimDot[c.state]} className="mt-[0.3rem]" />
                <span className="min-w-0">
                  <span className={cn("font-medium", c.state === "supported" ? "text-ok" : c.state === "contradicted" ? "text-danger" : "text-muted")}>{claimStateLabel[c.state]}</span> <span>{c.text}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap content-start items-start gap-1.5">
        {x.involves.slice(0, 4).map((id) => {
          const ent = source.catalog.entities.get(id);
          return ent ? <EntityChip key={id} entity={preview(ent)} /> : null;
        })}
      </div>
    </li>
  );
}

export function ExperimentsIndex({ source }: { source: Source }) {
  const all = experimentsOf(source);
  const open = all.filter((e) => e.experiment!.status !== "concluded");
  const done = all.filter((e) => e.experiment!.status === "concluded").sort((a, b) => (b.runs.at(-1)?.date ?? "").localeCompare(a.runs.at(-1)?.date ?? ""));
  const changes = knowledgeChanges(source).slice(0, 8);
  return (
    <div className="mx-auto w-full max-w-[84rem] px-4 pb-28 pt-10 md:px-6">
      <header className="max-w-[52rem]">
        <h1 className="text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.026em] sm:text-[2.125rem]">Experiments</h1>
        <p className="mt-3 text-[1.0625rem] leading-relaxed text-muted">
          Questions someone asked of the system, how they were answered and what is still open. Every run is a file in the repository, and every claim it touches shows the result where the claim is written.
        </p>
      </header>
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {open.length > 0 && (
            <section aria-labelledby="open-title">
              <h2 id="open-title" className="mb-1 flex items-baseline gap-2 border-b border-line pb-2 text-[1.0625rem] font-semibold">
                Still open <span className="font-mono text-2xs font-normal text-subtle">{open.length}</span>
              </h2>
              <ul>
                {open.map((e) => (
                  <Row key={e.id} source={source} e={e} />
                ))}
              </ul>
            </section>
          )}
          {done.length > 0 && (
            <section aria-labelledby="done-title" className={cn(open.length && "mt-12")}>
              <h2 id="done-title" className="mb-1 flex items-baseline gap-2 border-b border-line pb-2 text-[1.0625rem] font-semibold">
                Answered <span className="font-mono text-2xs font-normal text-subtle">{done.length}</span>
              </h2>
              <ul>
                {done.map((e) => (
                  <Row key={e.id} source={source} e={e} />
                ))}
              </ul>
            </section>
          )}
        </div>
        {changes.length > 0 && (
          <aside aria-labelledby="changes-title" className="self-start xl:sticky xl:top-24">
            <h2 id="changes-title" className="mb-3 border-b border-line pb-2 text-[0.9375rem] font-semibold">
              What they changed
            </h2>
            <ol className="flex flex-col gap-3.5 border-l border-line pl-4">
              {changes.map((c, i) => (
                <li key={i} className="relative text-xs leading-relaxed">
                  <span aria-hidden className={cn("absolute -left-[21px] top-[0.35rem] size-[9px] rounded-full border-[1.5px] bg-bg", c.kind === "revision" ? "rotate-45 rounded-none border-fg" : c.run.outcome.some((o) => o.verdict === "contradicts") ? "border-danger" : "border-ok bg-ok")} />
                  <time dateTime={c.on} className="font-mono text-2xs text-subtle">
                    {formatDate(c.on)}
                  </time>
                  {c.kind === "run" ? (
                    <p className="text-muted">
                      <Link href={`${c.e.url}#run-${c.run.id}`} className="text-fg underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--fg-muted)]">
                        {c.e.name}
                      </Link>
                      : {c.run.outcome.map((o) => `${o.verdict} ${o.claim.split("#")[1]}`).join(", ")}
                      {c.run.synthetic && <span className="text-subtle"> (synthetic)</span>}
                    </p>
                  ) : (
                    <p className="text-muted">
                      <Link href={c.url} className="text-fg underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--fg-muted)]">
                        {c.entity.name} › {c.claim}
                      </Link>{" "}
                      reworded. {c.because}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
    </div>
  );
}

export { experimentStatusLabel };
