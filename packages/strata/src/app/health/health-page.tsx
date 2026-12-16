import type { Source } from "../../content/source";
import { cn } from "../../ui/cn";
import { editHref } from "../entity/parts";
import { HealthList } from "./health-list";

export function HealthPage({ source }: { source: Source }) {
  const now = new Date();
  const gaps = source.graph.gaps(now).map((g) => ({ ...g, edit: editHref(source, g.file, g.line) }));
  const entities = [...source.catalog.entities.values()];
  const policy = source.project.config.verifyAfterDays;
  const verified = entities.filter((e) => e.lastVerified && (now.getTime() - new Date(e.lastVerified).getTime()) / 86_400_000 <= policy).length;
  const fields = entities.flatMap((e) => (e.interface ? source.graph.evidence(e, now) : [])).reduce((a, f) => ({ total: a.total + f.fields, traced: a.traced + f.fieldsWithLineage, scen: a.scen + f.scenarios, cov: a.cov + f.scenariosCovered }), { total: 0, traced: 0, scen: 0, cov: 0 });
  const alerts = [...source.graph.signals.values()].filter((s) => s.signal.kind === "alert");
  const deps = entities.flatMap((e) => (["service", "gateway", "worker"].includes(e.typeConfig.diagramKind ?? "") ? e.outgoing.filter((r) => r.edge === "sync" || r.edge === "data") : []));
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 100);
  const stats = [
    { label: "Verified within policy", value: pct(verified, entities.length), detail: `${verified} of ${entities.length} entities, ${policy}-day policy` },
    { label: "Response fields traced", value: pct(fields.traced, fields.total), detail: `${fields.traced} of ${fields.total} fields have a known origin` },
    { label: "Scenarios tested", value: pct(fields.cov, fields.scen), detail: `${fields.cov} of ${fields.scen} endpoint scenarios` },
    { label: "Alerts with runbooks", value: pct(alerts.filter((a) => a.signal.runbook).length, alerts.length), detail: `${alerts.filter((a) => a.signal.runbook).length} of ${alerts.length} alerts` },
    { label: "Failure behaviour recorded", value: pct(deps.filter((r) => r.failure).length, deps.length), detail: `${deps.filter((r) => r.failure).length} of ${deps.length} service dependencies` },
  ];
  return (
    <div className="mx-auto w-full max-w-[72rem] px-4 pb-28 pt-10 md:px-6">
      <header className="max-w-[48rem]">
        <p className="font-mono text-2xs text-subtle">Health</p>
        <h1 className="mt-2 text-[2.125rem] font-semibold leading-[1.1] tracking-[-0.026em]">Knowledge health</h1>
        <p className="mt-4 text-[1.0625rem] leading-relaxed text-muted">
          What Strata can tell is missing, stale or unproven, computed from the catalog and documents on every build. Each item names the file and line to change, and most include the snippet to paste.
        </p>
      </header>
      <dl className="mt-9 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-[var(--border)] md:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="bg-bg px-4 py-3.5">
            <dt className="text-xs text-subtle">{s.label}</dt>
            <dd className="mt-1">
              <span className={cn("font-mono text-xl tabular-nums", s.value < 60 ? "text-warn" : "text-fg")}>{s.value}%</span>
              <span className="mt-0.5 block text-2xs leading-snug text-subtle">{s.detail}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-10">
        <HealthList gaps={gaps} />
      </div>
    </div>
  );
}
