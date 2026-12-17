import type { SiteConfig } from "../config/schema";
import type { Catalog, Entity } from "./catalog";
import type { Gap, GapSeverity, Graph } from "./graph";
import { COVERAGE_LABELS, importerLabel, type Knowledge } from "./knowledge";

/**
 * Gaps that come from provenance and evidence rather than structure: drift
 * between people and artifacts, annotations whose subject disappeared, sources
 * that changed after the last import, evidence that decayed, situations whose
 * tests do not check what makes them distinct, and assessments that cite
 * evidence which no longer holds.
 */
export function knowledgeGaps(catalog: Catalog, graph: Graph, k: Knowledge, config: SiteConfig): Gap[] {
  const out: Gap[] = [];
  const subject = (e: Entity) => ({ name: e.name, url: e.url, icon: e.typeConfig.icon, type: e.typeConfig.label, id: e.id, owner: e.owner });
  const lineOf = (e: Entity, path: string) => e.lines[path.split(/[.[]/)[0]!] ?? e.lines._start;
  const critical = (e: Entity) => e.fields.tier === "critical";

  for (const e of catalog.entities.values()) {
    // Drift: a person and an artifact disagree on a fact.
    for (const d of e.provenance.drift) {
      const info = k.importInfo(d.origin.source);
      out.push({
        id: `${e.id}:drift:${d.path}`,
        severity: "medium",
        category: "provenance",
        subject: subject(e),
        message: `${d.path} is written as ${JSON.stringify(d.authored)}, but ${d.origin.source} (${importerLabel(d.origin.importer)}) says ${JSON.stringify(d.imported)}. Strata shows the written value until one of them changes.`,
        file: e.provenance.authoredFile ?? e.file,
        line: lineOf(e, d.path),
        fix: `# If ${info?.inputs.length === 1 ? info.inputs[0] : d.origin.source} is right, delete the line.\n# If it is wrong, fix the source and run: strata import`,
      });
    }

    // Evidence: tests whose last run is too old, failed, or was never recorded.
    for (const t of e.verification?.tests ?? []) {
      const ev = k.testEvidence(t, e);
      if (!t.covers.length) continue;
      const imported = e.provenance.derived.has(`verification.tests[${t.id}].kind`);
      if (ev.observed && !ev.fresh && ev.passing) {
        out.push({ id: `${e.id}:decayed:${t.id}`, severity: "medium", category: "verification", subject: subject(e), message: `"${t.name}" ${ev.summary}. Runs older than ${k.maxAgeDays} days no longer count as evidence for ${t.covers.join(", ")}.`, file: imported ? reportFile(catalog, e, t.id) : e.file, line: imported ? undefined : e.lines.verification, fix: "Run it, then import the new report: strata import" });
      } else if (!ev.observed && t.status === "passing") {
        out.push({ id: `${e.id}:unobserved:${t.id}`, severity: "low", category: "verification", subject: subject(e), message: `"${t.name}" is declared passing, but no run is recorded. Import the report of the pipeline that runs it.`, file: e.file, line: e.lines.verification, fix: "imports:\n  - { id: <pipeline>-tests, importer: junit, path: <report.xml> }" });
      }
    }

    // Coverage levels for every situation.
    if (e.interface) {
      for (const s of e.interface.scenarios) {
        const c = k.coverage(e, s);
        if (c.level >= c.max) continue;
        const failure = !!s.failureOf || s.status >= 500;
        let severity: GapSeverity = "low";
        if (c.level <= 1 && (failure || critical(e) || e.outgoing.some((r) => r.type === config.catalog.capabilityRelation))) severity = "medium";
        if (c.level === 3) severity = "low";
        out.push({
          id: `${e.id}:coverage:${s.id}`,
          severity,
          category: "verification",
          subject: subject(e),
          message: `"${s.label}" is at level ${c.level} of ${c.max} (${COVERAGE_LABELS[c.level]!.toLowerCase()}). ${c.headline}`,
          file: e.file,
          line: e.lines.interface,
          fix: c.next,
        });
      }
    }

    // Unknowns people recorded on purpose.
    for (const u of e.unknowns) out.push({ id: `${e.id}:unknown:${u.about}`, severity: "medium", category: "behaviour", subject: subject(e), message: `Nobody knows: ${u.about}${u.note ? `. ${u.note}` : ""}`, file: e.file, line: e.lines.unknowns });
    for (const r of e.outgoing) {
      if (r.failure && r.failure.onFailure !== "unknown" && k.behaviour(r).state === "disputed") {
        const contra = (catalog.evidence.get(`${e.id}#failure:${r.target}`) ?? []).filter((x) => x.verdict === "contradicts").at(-1)!;
        out.push({
          id: `${e.id}:disputed:${r.target}`,
          severity: "high",
          category: "behaviour",
          subject: subject(e),
          message: `Design and reality disagree: ${e.name} is designed to ${r.failure.onFailure} when ${catalog.entities.get(r.target)?.name ?? r.target} fails, but a ${contra.method === "experiment" ? "recorded run" : contra.method} on ${contra.on} saw it ${contra.observedOnFailure ?? "behave differently"}.${contra.observed ? ` ${contra.observed}` : ""}`,
          file: e.file,
          line: e.lines.attestations ?? e.lines.relations,
          fix: "Fix the implementation and record a new check, or change the documented behaviour to what happens.",
        });
      }
      if (r.failure?.onFailure === "unknown") out.push({ id: `${e.id}:unknown-failure:${r.target}`, severity: "medium", category: "behaviour", subject: subject(e), message: `Nobody knows what ${e.name} does when ${catalog.entities.get(r.target)?.name ?? r.target} fails. Impact analysis assumes the worst.`, file: e.file, line: e.lines.relations });
    }

    // Assessments that cite evidence which no longer holds.
    const a = e.assessment;
    if (a) {
      for (const [criterion, score] of Object.entries(a.scores)) {
        for (const ref of score.evidence) {
          if (!ref.startsWith("test:")) continue;
          const found = graph.tests.get(ref.slice(5));
          if (!found) continue;
          const ev = k.testEvidence(found.test, found.owner);
          if (ev.current || (found.test.status === "planned" && !found.test.lastRun)) continue;
          out.push({ id: `${e.id}:weakened:${criterion}:${ref}`, severity: "medium", category: "verification", subject: subject(e), message: `The ${a.date} assessment cites "${found.test.name}" for ${criterion} level ${score.level}, but it ${ev.summary}. The score is weaker than it reads.`, file: e.file, line: e.lines.assessment });
        }
      }
    }
  }

  // Lineage that points at a column the schema no longer has.
  for (const b of graph.brokenLineage) {
    const e = b.endpoint;
    out.push({ id: `${e.id}:broken-lineage:${b.fieldPath}:${b.hop.at}.${b.hop.field}`, severity: "high", category: "lineage", subject: subject(e), message: `The origin of ${b.fieldPath} is recorded as ${b.hop.at}.${b.hop.field}, which ${b.source} no longer has. The column was renamed or dropped; the trace for this field stops there.`, file: e.provenance.authoredFile ?? e.file, line: e.lines.interface, fix: `- { at: ${b.hop.at}, field: <new column name>, op: ${b.hop.op} }` });
  }

  // Annotations whose imported subject is gone.
  for (const o of catalog.orphans) {
    const e = catalog.entities.get(o.entityId);
    out.push({
      id: `${o.entityId}:orphan:${o.path}`,
      severity: "medium",
      category: "provenance",
      subject: e ? subject(e) : { name: o.entityId, url: "/catalog/", icon: "file", type: "Annotation", id: o.entityId },
      message: `Annotation for ${o.what} matches nothing any import provides. It was dropped from the model. If the subject was renamed, move the annotation; if it was removed, delete it.`,
      file: o.file,
      line: o.line,
    });
  }

  // Sources that changed after the last import.
  for (const i of catalog.imports) {
    if (!i.stale) continue;
    out.push({ id: `import:${i.id}`, severity: "medium", category: "provenance", subject: { name: i.id, url: "/health/", icon: "file", type: "Import source", id: i.id }, message: `${i.inputs.length === 1 ? i.inputs[0] : `Files under ${i.inputs[0]!.replace(/\/[^/]+$/, "/")}`} changed after the last import. The model is behind its source.`, file: i.inputs[0]!, fix: "strata import" });
  }

  const order: Record<GapSeverity, number> = { high: 0, medium: 1, low: 2 };
  return out.sort((x, y) => order[x.severity] - order[y.severity] || x.subject.name.localeCompare(y.subject.name));
}

function reportFile(catalog: Catalog, e: Entity, testId: string) {
  const origin = e.provenance.derived.get(`verification.tests[${testId}].kind`);
  const info = origin ? catalog.imports.find((i) => i.id === origin.source) : undefined;
  return info?.inputs[0] ?? e.file;
}
