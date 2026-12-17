import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ClaimFinding, InvestigationFinding, KnowledgeQuestions } from "../../content/knowledge-questions";
import { cn } from "../../ui/cn";
import { claimDot } from "../entity/claims";
import { StateDot } from "../entity/evidence";

function Question({ id, title, lead, count, children }: { id: string; title: string; lead: string; count: number; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-12">
      <header className="mb-1 flex items-baseline gap-3 border-b border-line pb-2.5">
        <h2 id={id} className="text-[1.1875rem] font-semibold tracking-[-0.015em] text-fg">
          {title}
        </h2>
        <span className="ml-auto font-mono text-2xs tabular-nums text-subtle">{count}</span>
      </header>
      <p className="mb-2 max-w-[52rem] text-[0.8125rem] leading-relaxed text-subtle">{lead}</p>
      {children}
    </section>
  );
}

function ClaimRow({ f }: { f: ClaimFinding }) {
  return (
    <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 border-b border-line py-3 last:border-0 md:grid-cols-[1rem_minmax(0,1fr)_minmax(0,20rem)] md:gap-x-6">
      <span className="pt-[0.4rem]">
        <StateDot state={claimDot[f.claim.state]} />
      </span>
      <div className="min-w-0">
        <Link href={f.url} className="text-[0.875rem] leading-relaxed text-fg hover:underline hover:decoration-[var(--border-strong)] hover:underline-offset-2">
          {f.claim.text}
        </Link>
        <p className="mt-0.5 text-xs text-subtle">
          {f.owner.name}
          {f.claim.id.startsWith("failure:") && " · failure behaviour"}
        </p>
        <ul className="mt-1.5 flex flex-col gap-0.5 text-xs leading-relaxed text-muted">
          {f.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </div>
      <p className="col-start-2 mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-fg md:col-start-auto md:mt-0">
        <ArrowRight size={12} className="mt-[3px] shrink-0 text-subtle" aria-hidden />
        <span className="min-w-0">
          {f.next}
          {f.command && <code className="mt-1 block font-mono text-2xs text-muted [overflow-wrap:anywhere]">{f.command}</code>}
        </span>
      </p>
    </li>
  );
}

function InvestigationRow({ f, rank }: { f: InvestigationFinding; rank: number }) {
  return (
    <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 border-b border-line py-3 last:border-0 md:grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,20rem)] md:gap-x-6">
      <span className="pt-0.5 font-mono text-xs tabular-nums text-subtle">{rank}</span>
      <div className="min-w-0">
        <p className="text-[0.875rem] leading-relaxed text-fg">{f.question}</p>
        <ul className="mt-1.5 flex flex-col gap-0.5 text-xs leading-relaxed text-muted">
          {f.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </div>
      <p className="col-start-2 mt-2 text-xs leading-relaxed md:col-start-auto md:mt-0">
        {f.experiment ? (
          <Link href={f.experiment.url} className="group inline-flex items-start gap-1.5 text-fg">
            <ArrowRight size={12} className="mt-[3px] shrink-0 text-subtle" aria-hidden />
            <span>
              <span className="underline decoration-[var(--border-strong)] underline-offset-2 group-hover:decoration-[var(--fg-muted)]">{f.experiment.name}</span>
              <span className="text-subtle"> ({f.experiment.status})</span>
            </span>
          </Link>
        ) : (
          <span className="inline-flex items-start gap-1.5 text-muted">
            <ArrowRight size={12} className="mt-[3px] shrink-0 text-subtle" aria-hidden />
            <span>
              No experiment yet. Raised by{" "}
              <Link href={f.raisedBy!.url} className="text-fg underline decoration-[var(--border-strong)] underline-offset-2">
                {f.raisedBy!.name}
              </Link>
            </span>
          </span>
        )}
      </p>
    </li>
  );
}

export function HealthQuestions({ q }: { q: KnowledgeQuestions }) {
  const t = q.totals;
  const top = q.assumptions.slice(0, 6);
  const rest = q.assumptions.slice(6);
  return (
    <>
      <p className="mt-8 max-w-[52rem] text-[1rem] leading-[1.7] text-fg">
        People have written down <span className="font-medium">{t.claims} claims</span> about how the system behaves.{" "}
        <span className={cn(t.supported && "text-ok")}>{t.supported} are supported by evidence</span>
        {t.drifted > 0 && <span className="text-warn">, {t.drifted} of them from an older version or past the freshness window</span>};{" "}
        <span className={cn(t.contradicted && "text-danger")}>{t.contradicted} contradicted</span>; {t.untested} never checked{t.inconclusive ? `; ${t.inconclusive} unsettled` : ""}. Of {t.failureClaims} designed failure behaviours, {t.failureChecked} have been checked by injecting the failure or seen in production.
      </p>
      <p className="mt-2 max-w-[52rem] text-xs leading-relaxed text-subtle">
        Nothing here is a score. Each item says why it is listed. Order: what was contradicted, then what a change made uncertain, then silence. Within each, claims that reach customer capabilities come first, then endpoints, then the component's tier.
      </p>

      <Question id="q-wrong" title="What do we know is wrong?" lead="Claims that the newest decisive evidence contradicts. Impact analysis already predicts what was seen, not what was designed." count={q.contradicted.length}>
        {q.contradicted.length ? (
          <ul>
            {q.contradicted.map((f) => (
              <ClaimRow key={f.claim.ref} f={f} />
            ))}
          </ul>
        ) : (
          <p className="py-3 text-[0.8125rem] text-muted">No claim is contradicted by its newest evidence.</p>
        )}
      </Question>

      <Question id="q-changed" title="What did a change make uncertain?" lead="Claims whose supporting evidence was gathered on a different version than the one running now, or longer ago than the freshness window. The evidence still stands; it no longer speaks for what runs." count={q.invalidated.length}>
        {q.invalidated.length ? (
          <ul>
            {q.invalidated.map((f) => (
              <ClaimRow key={f.claim.ref} f={f} />
            ))}
          </ul>
        ) : (
          <p className="py-3 text-[0.8125rem] text-muted">Every supported claim was checked on the running version, within the window.</p>
        )}
      </Question>

      <Question id="q-assumed" title="Which assumptions would hurt most if wrong?" lead="Claims, including designed failure behaviour, that nothing has checked. Ranked by what they reach." count={q.assumptions.length}>
        <ul>
          {top.map((f) => (
            <ClaimRow key={f.claim.ref} f={f} />
          ))}
        </ul>
        {rest.length > 0 && (
          <details className="group">
            <summary className="cursor-pointer list-none py-2 text-xs text-subtle hover:text-fg [&::-webkit-details-marker]:hidden">
              <span className="mr-1 inline-block transition-transform group-open:rotate-90" aria-hidden>
                ›
              </span>
              {rest.length} more
            </summary>
            <ul>
              {rest.map((f) => (
                <ClaimRow key={f.claim.ref} f={f} />
              ))}
            </ul>
          </details>
        )}
      </Question>

      <Question id="q-next" title="What should we investigate next?" lead="Planned experiments and open questions, ranked by the claims they would settle." count={q.investigate.length}>
        <ol>
          {q.investigate.map((f, i) => (
            <InvestigationRow key={f.question} f={f} rank={i + 1} />
          ))}
        </ol>
      </Question>
    </>
  );
}
