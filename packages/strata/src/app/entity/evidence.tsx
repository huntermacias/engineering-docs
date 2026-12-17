import type { BehaviourState, Coverage, FactState, SectionSource } from "../../content/knowledge";
import { COVERAGE_LABELS } from "../../content/knowledge";
import { cn } from "../../ui/cn";
import { formatDate } from "./parts";

/**
 * The visual vocabulary for provenance and evidence. One shape per state, so
 * a reader learns it once: a filled dot is checked on purpose, a half dot was
 * seen in production, a ring was written down, a dashed ring was assumed, a
 * question mark is a recorded unknown, an exclamation mark is a design that a
 * check contradicted.
 */

type AnyState = FactState | BehaviourState;

const shape: Record<AnyState, { label: string; className: string; glyph?: string }> = {
  verified: { label: "Verified", className: "bg-ok border-ok" },
  observed: { label: "Observed", className: "border-accent bg-[linear-gradient(90deg,var(--accent)_50%,transparent_50%)]" },
  derived: { label: "From an artifact", className: "border-fg bg-transparent" },
  declared: { label: "Written by a person", className: "border-muted bg-transparent" },
  designed: { label: "Designed", className: "border-muted bg-transparent" },
  assumed: { label: "Assumed", className: "border-dashed border-danger bg-transparent" },
  unknown: { label: "Unknown", className: "border-warn bg-transparent", glyph: "?" },
  disputed: { label: "Disputed", className: "border-danger bg-transparent text-danger", glyph: "!" },
};

export function StateDot({ state, className }: { state: AnyState; className?: string }) {
  const s = shape[state];
  return (
    <span
      className={cn("inline-grid size-[9px] shrink-0 place-items-center rounded-full border-[1.5px] text-[7px] font-bold leading-none text-warn", s.className, className)}
      role="img"
      aria-label={s.label}
      title={s.label}
    >
      {s.glyph}
    </span>
  );
}

export function StateLabel({ state, children, className }: { state: AnyState; children?: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <StateDot state={state} />
      <span>{children ?? shape[state].label}</span>
    </span>
  );
}

/** Coverage level as segments: one per level, filled up to the current one. Failure situations have four. */
export function CoverageMeter({ coverage, className }: { coverage: Pick<Coverage, "level" | "max">; className?: string }) {
  const { level, max } = coverage;
  return (
    <span className={cn("inline-flex items-center gap-[2px]", className)} role="img" aria-label={`Evidence level ${level} of ${max}: ${COVERAGE_LABELS[level]}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cn("h-[9px] w-[4px] rounded-[1px]", i < level ? (level === max ? "bg-ok" : "bg-fg") : "bg-[var(--border-strong)]")} />
      ))}
    </span>
  );
}

/**
 * One quiet line under a section heading saying where its facts came from.
 * "From storefront-api (OpenAPI), 17 Dec 2026 · notes in get-product.yaml"
 */
export function SourceLine({ section, className }: { section: SectionSource; className?: string }) {
  if (!section.imports.length && !section.declared) return null;
  const authored = section.authoredFile?.split("/").at(-1);
  return (
    <p className={cn("mb-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-2xs text-subtle", className)} data-provenance>
      {section.imports.map((i, n) => (
        <span key={i.source} className="inline-flex items-center gap-1.5">
          {n === 0 ? <StateDot state="derived" /> : <span aria-hidden>·</span>}
          <span>
            {n === 0 && "From "}
            <span className="text-muted">{i.label}</span>
            {i.asOf && <>, {formatDate(i.asOf)}</>}
          </span>
          {i.stale && <span className="text-warn">· source changed since, run strata import</span>}
        </span>
      ))}
      {section.declared && (
        <span className="inline-flex items-center gap-1.5">
          {section.imports.length ? <span aria-hidden>·</span> : <StateDot state="declared" />}
          {section.imports.length ? "notes" : "Written"} in <span className="font-mono text-muted">{authored ?? "an authored file"}</span>
        </span>
      )}
    </p>
  );
}
