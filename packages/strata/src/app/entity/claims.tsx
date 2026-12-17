import Link from "next/link";
import type { ClaimState, ClaimStatus, EvidenceRecord } from "../../content/evidence";
import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import { Tag } from "../../ui/primitives";
import { StateDot } from "./evidence";
import { formatDate } from "./parts";

/** Claims reuse the evidence vocabulary: filled = supported, ! = contradicted, dashed = untested, ? = unsettled. */
export const claimDot: Record<ClaimState, "verified" | "disputed" | "assumed" | "unknown"> = {
  supported: "verified",
  contradicted: "disputed",
  untested: "assumed",
  inconclusive: "unknown",
};

export const claimStateLabel: Record<ClaimState, string> = {
  supported: "Supported",
  contradicted: "Contradicted",
  untested: "Untested",
  inconclusive: "Unsettled",
};

const verdictText = { supports: "supported", contradicts: "contradicted", inconclusive: "did not settle" } as const;

/** Experiments that test a claim, for "tested by" lines. */
export function experimentsTesting(source: Source, ref: string) {
  return [...source.catalog.entities.values()].filter((e) => e.experiment?.tests.includes(ref));
}

function RecordLine({ r, source }: { r: EvidenceRecord; source: Source }) {
  const doc = r.record?.startsWith("doc:") ? source.resolveDocPath(r.record.slice(4)) : undefined;
  return (
    <li className="relative pl-5">
      <span
        aria-hidden
        className={cn("absolute left-0 top-[0.42rem] size-[9px] rounded-full border-[1.5px]", r.verdict === "supports" ? "border-ok bg-ok" : r.verdict === "contradicts" ? "border-danger bg-bg" : "border-warn bg-bg")}
      />
      <p className="text-xs leading-relaxed text-muted">
        <time dateTime={r.on} className="font-mono text-subtle">
          {formatDate(r.on)}
        </time>{" "}
        <span className={cn("font-medium", r.verdict === "supports" ? "text-ok" : r.verdict === "contradicts" ? "text-danger" : "text-warn")}>{verdictText[r.verdict]}</span>{" "}
        by{" "}
        {r.experiment ? (
          <Link href={r.experiment.url} className="text-fg underline decoration-[var(--border-strong)] underline-offset-2 hover:decoration-[var(--fg-muted)]">
            run {r.experiment.run}
          </Link>
        ) : doc ? (
          <Link href={doc.url} className="text-fg underline decoration-[var(--border-strong)] underline-offset-2">
            a {r.method}
          </Link>
        ) : (
          <span className="text-fg">a {r.method}</span>
        )}
        {[r.environment, r.version && `version ${r.version}`].filter(Boolean).length > 0 && <span className="text-subtle"> · {[r.environment, r.version && `version ${r.version}`].filter(Boolean).join(", ")}</span>}
        {r.synthetic && (
          <Tag tone="warn" className="ml-1.5 h-4 align-[1px]" title="Invented demonstration data, not a measurement">
            synthetic
          </Tag>
        )}
      </p>
      {r.observed && <p className="mt-0.5 text-xs leading-relaxed text-subtle">{r.observed}</p>}
    </li>
  );
}

/**
 * One claim: its current wording, what the evidence says, every earlier
 * wording with the records that tested it, and who is investigating it.
 */
export function ClaimView({ source, status: c, anchor = true, showEntity = false, exclude, expect }: { source: Source; status: ClaimStatus; anchor?: boolean; showEntity?: boolean; exclude?: string; expect?: string }) {
  const experiments = experimentsTesting(source, c.ref).filter((x) => x.id !== exclude);
  const entity = source.catalog.entities.get(c.entity)!;
  // Interleave records and rewordings, oldest first.
  type Item = { on: string; kind: "record"; r: EvidenceRecord } | { on: string; kind: "revision"; from: string; because: string };
  const items: Item[] = [
    ...c.earlier.map((r) => ({ on: r.on, kind: "record" as const, r })),
    ...c.current.map((r) => ({ on: r.on, kind: "record" as const, r })),
    ...c.revisions.map((v) => ({ on: v.until, kind: "revision" as const, from: v.text, because: v.because })),
  ].sort((a, b) => a.on.localeCompare(b.on) || (a.kind === "revision" ? -1 : 1));
  return (
    <div id={anchor ? `claim-${c.id.replace(/[^a-z0-9-]/g, "-")}` : undefined} className="scroll-mt-28 border-b border-line py-4 last:border-0">
      <div className="flex items-start gap-3">
        <StateDot state={claimDot[c.state]} className="mt-[0.45rem]" />
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] leading-relaxed text-fg">{c.text}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle">
            <span className={cn("font-medium", c.state === "supported" ? "text-ok" : c.state === "contradicted" ? "text-danger" : c.state === "untested" ? "text-muted" : "text-warn")}>{claimStateLabel[c.state]}</span>
            <span>{c.headline}</span>
            {showEntity && (
              <Link href={entity.url} className="text-muted hover:text-fg">
                · {entity.name}
              </Link>
            )}
            <span className="font-mono text-2xs">{c.kind}</span>
          </p>
          {(c.versionDrift || c.aged || (c.onlyLocal && c.state === "supported")) && (
            <ul className="mt-2 flex flex-col gap-1 text-xs leading-relaxed">
              {c.versionDrift && (
                <li className="text-warn">
                  Last supported on version {c.versionDrift.tested}; {c.versionDrift.running} runs now. Nothing has checked that the change kept this true.
                </li>
              )}
              {c.aged && <li className="text-warn">The newest supporting evidence is {c.aged} days old, past the {source.knowledge.maxAgeDays}-day freshness window.</li>}
              {c.onlyLocal && c.state === "supported" && <li className="text-muted">All supporting evidence comes from local or CI environments.</li>}
            </ul>
          )}
          {expect && (
            <p className="mt-2 text-xs leading-relaxed text-subtle">
              <span className="text-muted">Expected if it holds:</span> {expect}
            </p>
          )}
          {items.length > 0 && (
            <details className="group mt-3" open={c.earlier.length > 0 || c.state === "contradicted"}>
              <summary className="cursor-pointer list-none text-xs text-subtle hover:text-fg [&::-webkit-details-marker]:hidden">
                <span className="mr-1 inline-block transition-transform group-open:rotate-90" aria-hidden>
                  ›
                </span>
                History: {c.earlier.length + c.current.length} record{c.earlier.length + c.current.length === 1 ? "" : "s"}
                {c.revisions.length > 0 && `, ${c.revisions.length} rewording${c.revisions.length > 1 ? "s" : ""}`}
              </summary>
              <ol className="mt-2.5 flex flex-col gap-2.5 border-l border-line pl-3">
                {items.map((it, i) =>
                  it.kind === "record" ? (
                    <RecordLine key={`r${i}`} r={it.r} source={source} />
                  ) : (
                    <li key={`v${i}`} className="relative pl-5">
                      <span aria-hidden className="absolute left-0 top-[0.42rem] h-[9px] w-[9px] rotate-45 border-[1.5px] border-fg bg-bg" />
                      <p className="text-xs leading-relaxed text-muted">
                        <time dateTime={it.on} className="font-mono text-subtle">
                          {formatDate(it.on)}
                        </time>{" "}
                        <span className="font-medium text-fg">reworded.</span> {it.because}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-subtle">
                        Was: <span className="line-through decoration-[var(--border-strong)]">{it.from}</span>
                      </p>
                    </li>
                  ),
                )}
              </ol>
            </details>
          )}
          {experiments.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-subtle">
              {exclude ? "Also investigated in" : "Investigated in"}
              {experiments.map((x, i) => (
                <span key={x.id}>
                  <Link href={x.url} className="text-muted underline decoration-[var(--border-strong)] underline-offset-2 hover:text-fg">
                    {x.name}
                  </Link>
                  <span> ({x.experiment!.status})</span>
                  {i < experiments.length - 1 && ","}
                </span>
              ))}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
