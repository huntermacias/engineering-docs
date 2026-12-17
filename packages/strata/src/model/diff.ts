import type { EntityJson, ModelJson } from "./export";

/**
 * Semantic diff of two compiled models. It compares knowledge, not text: a
 * reformatted YAML file, reordered keys or a moved entity produce no change.
 */

export type ChangeSeverity = "breaking" | "behaviour" | "info";

export interface Change {
  id: string;
  entity: string;
  /** What kind of thing changed. */
  subject: "entity" | "column" | "field" | "param" | "scenario" | "error" | "rule" | "relation" | "failure" | "signal" | "test" | "owner" | "claim" | "version";
  kind: "added" | "removed" | "changed" | "renamed";
  /** Column name, field path, param name, rule id, relation target… */
  key: string;
  before?: unknown;
  after?: unknown;
  severity: ChangeSeverity;
  summary: string;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function keyed<T>(xs: T[] | undefined, key: (x: T) => string) {
  return new Map((xs ?? []).map((x) => [key(x), x]));
}

/** Added, removed and changed items of two keyed collections. */
function compare<T>(a: T[] | undefined, b: T[] | undefined, key: (x: T) => string) {
  const before = keyed(a, key);
  const after = keyed(b, key);
  const added = [...after.keys()].filter((k) => !before.has(k));
  const removed = [...before.keys()].filter((k) => !after.has(k));
  const changed = [...after.keys()].filter((k) => before.has(k) && !same(before.get(k), after.get(k)));
  return { before, after, added, removed, changed };
}

export function diffModels(base: ModelJson, head: ModelJson): Change[] {
  const out: Change[] = [];
  const push = (c: Omit<Change, "id">) => out.push({ ...c, id: `${c.entity}:${c.subject}:${c.key}:${c.kind}` });
  const name = (m: ModelJson, id: string) => m.entities[id]?.name ?? id;

  for (const id of new Set([...Object.keys(base.entities), ...Object.keys(head.entities)])) {
    const a = base.entities[id];
    const b = head.entities[id];
    if (!a && b) {
      push({ entity: id, subject: "entity", kind: "added", key: id, severity: "info", summary: `${b.name} (${b.type}) added.` });
      continue;
    }
    if (a && !b) {
      push({ entity: id, subject: "entity", kind: "removed", key: id, severity: "breaking", summary: `${a.name} (${a.type}) removed from the model.` });
      continue;
    }
    if (!a || !b) continue;
    if (a.owner !== b.owner) push({ entity: id, subject: "owner", kind: "changed", key: "owner", before: a.owner, after: b.owner, severity: "info", summary: `Owner of ${b.name} changes from ${a.owner ?? "nobody"} to ${b.owner ?? "nobody"}.` });
    diffKnowledge(a, b, push);
    columns(a, b, push);
    iface(a, b, push);
    relations(a, b, push, (x) => name(head, x));
    const sig = compare(a.signals, b.signals, (s) => s.id);
    for (const k of sig.removed) {
      const s = sig.before.get(k)!;
      push({ entity: id, subject: "signal", kind: "removed", key: k, severity: s.kind === "alert" ? "behaviour" : "info", summary: `${s.kind === "alert" ? "Alert" : "Signal"} "${s.title}" removed from ${b.name}.` });
    }
    for (const k of sig.changed) {
      const s0 = sig.before.get(k)!;
      const s1 = sig.after.get(k)!;
      if (s0.runbook && !s1.runbook) push({ entity: id, subject: "signal", kind: "changed", key: k, before: s0.runbook, severity: "behaviour", summary: `Alert "${s1.title}" loses its runbook.` });
    }
    for (const k of sig.added) push({ entity: id, subject: "signal", kind: "added", key: k, severity: "info", summary: `${sig.after.get(k)!.kind} "${sig.after.get(k)!.title}" added to ${b.name}.` });
    const tests = compare(a.tests, b.tests, (t) => t.id);
    for (const k of tests.removed) push({ entity: id, subject: "test", kind: "removed", key: k, severity: "behaviour", summary: `Test "${tests.before.get(k)!.name}" removed; what it covered loses evidence.` });
    for (const k of tests.changed) {
      const t0 = tests.before.get(k)!;
      const t1 = tests.after.get(k)!;
      const lost = [...t0.covers.filter((c) => !t1.covers.includes(c)), ...t0.asserts.filter((x) => !t1.asserts.includes(x))];
      if (lost.length) push({ entity: id, subject: "test", kind: "changed", key: k, before: lost, severity: "behaviour", summary: `Test "${t1.name}" no longer covers or asserts ${lost.join(", ")}.` });
    }
  }
  const order: Record<ChangeSeverity, number> = { breaking: 0, behaviour: 1, info: 2 };
  return out.sort((x, y) => order[x.severity] - order[y.severity] || x.id.localeCompare(y.id));
}

type Push = (c: Omit<Change, "id">) => void;

function columns(a: EntityJson, b: EntityJson, push: Push) {
  if (!a.columns && !b.columns) return;
  const c = compare(a.columns, b.columns, (x) => x.name);
  // One column gone and one of the same type arrived: almost certainly a rename.
  const renames = new Map<string, string>();
  if (c.removed.length === 1 && c.added.length === 1 && c.before.get(c.removed[0]!)!.type === c.after.get(c.added[0]!)!.type) renames.set(c.removed[0]!, c.added[0]!);
  for (const k of c.removed) {
    const to = renames.get(k);
    push({ entity: a.id, subject: "column", kind: to ? "renamed" : "removed", key: k, after: to, severity: "breaking", summary: to ? `${b.name}.${k} renamed to ${to}.` : `${b.name}.${k} dropped.` });
  }
  for (const k of c.added) if (![...renames.values()].includes(k)) push({ entity: a.id, subject: "column", kind: "added", key: k, severity: "info", summary: `${b.name}.${k} added.` });
  for (const k of c.changed) {
    const x = c.before.get(k)!;
    const y = c.after.get(k)!;
    if (x.type !== y.type) push({ entity: a.id, subject: "column", kind: "changed", key: k, before: x.type, after: y.type, severity: "breaking", summary: `${b.name}.${k} changes type from ${x.type} to ${y.type}.` });
    if (x.nullable !== y.nullable) push({ entity: a.id, subject: "column", kind: "changed", key: k, before: x.nullable, after: y.nullable, severity: y.nullable ? "behaviour" : "info", summary: `${b.name}.${k} becomes ${y.nullable ? "nullable: readers may now see null" : "NOT NULL"}.` });
    if (x.references !== y.references || x.key !== y.key) push({ entity: a.id, subject: "column", kind: "changed", key: k, severity: "info", summary: `${b.name}.${k} key or reference changes.` });
  }
}

function iface(a: EntityJson, b: EntityJson, push: Push) {
  const x = a.interface;
  const y = b.interface;
  if (!x || !y) return;
  if (x.path !== y.path || x.method !== y.method) push({ entity: a.id, subject: "entity", kind: "changed", key: "route", before: `${x.method} ${x.path}`, after: `${y.method} ${y.path}`, severity: "breaking", summary: `${b.name} moves from ${x.method} ${x.path} to ${y.method} ${y.path}.` });
  const f = compare(x.fields, y.fields, (q) => q.path);
  for (const k of f.removed) push({ entity: a.id, subject: "field", kind: "removed", key: k, severity: "breaking", summary: `Response field ${k} removed from ${b.name}.` });
  for (const k of f.added) push({ entity: a.id, subject: "field", kind: "added", key: k, severity: "info", summary: `Response field ${k} added to ${b.name}.` });
  for (const k of f.changed) {
    const p = f.before.get(k)!;
    const q = f.after.get(k)!;
    if (p.type !== q.type) push({ entity: a.id, subject: "field", kind: "changed", key: k, before: p.type, after: q.type, severity: "breaking", summary: `Response field ${k} changes type from ${p.type} to ${q.type}.` });
    if (p.nullable !== q.nullable) push({ entity: a.id, subject: "field", kind: "changed", key: k, before: p.nullable, after: q.nullable, severity: q.nullable ? "breaking" : "info", summary: `Response field ${k} becomes ${q.nullable ? "nullable: clients that assume a value will break" : "non-nullable"}.` });
    if (!same(p.lineage, q.lineage)) push({ entity: a.id, subject: "field", kind: "changed", key: k, before: p.lineage, after: q.lineage, severity: "info", summary: `Origin of ${k} is now recorded as ${q.lineage.at(-1) ?? "unknown"}.` });
  }
  const pa = compare(x.params, y.params, (q) => q.name);
  for (const k of pa.removed) push({ entity: a.id, subject: "param", kind: "removed", key: k, severity: "breaking", summary: `Parameter ${k} removed from ${b.name}.` });
  for (const k of pa.added) {
    const q = pa.after.get(k)!;
    push({ entity: a.id, subject: "param", kind: "added", key: k, severity: q.required ? "breaking" : "info", summary: `${q.required ? "Required" : "Optional"} parameter ${k} added to ${b.name}.` });
  }
  for (const k of pa.changed) {
    const p = pa.before.get(k)!;
    const q = pa.after.get(k)!;
    const dropped = (p.values ?? []).filter((v) => !(q.values ?? []).includes(v));
    if (!p.required && q.required) push({ entity: a.id, subject: "param", kind: "changed", key: k, severity: "breaking", summary: `Parameter ${k} becomes required.` });
    else if (dropped.length) push({ entity: a.id, subject: "param", kind: "changed", key: k, before: dropped, severity: "breaking", summary: `Parameter ${k} no longer accepts ${dropped.join(", ")}.` });
    else if (p.type !== q.type) push({ entity: a.id, subject: "param", kind: "changed", key: k, before: p.type, after: q.type, severity: "breaking", summary: `Parameter ${k} changes type from ${p.type} to ${q.type}.` });
    else push({ entity: a.id, subject: "param", kind: "changed", key: k, severity: "info", summary: `Parameter ${k} changes.` });
  }
  const r = compare(x.rules, y.rules, (q) => q.id);
  for (const k of r.removed) push({ entity: a.id, subject: "rule", kind: "removed", key: k, severity: "behaviour", summary: `Rule ${k} removed from ${b.name}.` });
  for (const k of r.changed) push({ entity: a.id, subject: "rule", kind: "changed", key: k, before: r.before.get(k)!.text, after: r.after.get(k)!.text, severity: "behaviour", summary: `Rule ${k} of ${b.name} changes.` });
  for (const k of r.added) push({ entity: a.id, subject: "rule", kind: "added", key: k, severity: "behaviour", summary: `Rule ${k} added to ${b.name}.` });
  const newErrors = y.errors.filter((e) => !x.errors.includes(e));
  for (const k of newErrors) push({ entity: a.id, subject: "error", kind: "added", key: k, severity: "behaviour", summary: `${b.name} can now return ${k}.` });
  for (const k of x.errors.filter((e) => !y.errors.includes(e))) push({ entity: a.id, subject: "error", kind: "removed", key: k, severity: "info", summary: `${b.name} no longer returns ${k}.` });
}

function relations(a: EntityJson, b: EntityJson, push: Push, name: (id: string) => string) {
  const r = compare(a.relations, b.relations, (q) => `${q.type}:${q.target}`);
  for (const k of r.added) {
    const q = r.after.get(k)!;
    push({ entity: a.id, subject: "relation", kind: "added", key: k, severity: "behaviour", summary: `${b.name} now ${q.type} ${name(q.target)}${q.onFailure ? ` (${q.onFailure} on failure)` : ", with no recorded failure behaviour"}.` });
  }
  for (const k of r.removed) push({ entity: a.id, subject: "relation", kind: "removed", key: k, severity: "info", summary: `${b.name} no longer ${r.before.get(k)!.type} ${name(r.before.get(k)!.target)}.` });
  for (const k of r.changed) {
    const p = r.before.get(k)!;
    const q = r.after.get(k)!;
    if (p.onFailure !== q.onFailure) push({ entity: a.id, subject: "failure", kind: "changed", key: k, before: p.onFailure, after: q.onFailure, severity: "behaviour", summary: `When ${name(q.target)} fails, ${b.name} now ${q.onFailure ?? "does something unrecorded"} instead of ${p.onFailure ?? "something unrecorded"}.` });
    else if (p.timeoutMs !== q.timeoutMs) push({ entity: a.id, subject: "failure", kind: "changed", key: k, before: p.timeoutMs, after: q.timeoutMs, severity: "info", summary: `Timeout of ${b.name} → ${name(q.target)} changes from ${p.timeoutMs ?? "unset"} to ${q.timeoutMs ?? "unset"} ms.` });
    else if (p.error !== q.error) push({ entity: a.id, subject: "failure", kind: "changed", key: k, severity: "behaviour", summary: `Callers of ${b.name} see ${q.error ?? "no specific error"} instead of ${p.error ?? "no specific error"} when ${name(q.target)} fails.` });
  }
}

const STATE_WORD: Record<string, string> = { supported: "supported", contradicted: "contradicted", untested: "untested", inconclusive: "unsettled" };

/** Claims, their evidence and the running version: the knowledge a change can strengthen or undermine. */
function diffKnowledge(a: EntityJson, b: EntityJson, push: (c: Omit<Change, "id">) => void) {
  const c = compare(a.claims, b.claims, (x) => x.id);
  for (const k of c.added) push({ entity: b.id, subject: "claim", kind: "added", key: k, severity: "info", summary: `New claim on ${b.name}: “${c.after.get(k)!.text}” (${STATE_WORD[c.after.get(k)!.state]}).` });
  for (const k of c.removed) push({ entity: b.id, subject: "claim", kind: "removed", key: k, severity: "behaviour", summary: `Claim “${c.before.get(k)!.text}” removed from ${b.name}. Whoever relied on it loses the statement and its evidence.` });
  for (const k of c.changed) {
    const x = c.before.get(k)!;
    const y = c.after.get(k)!;
    if (x.text !== y.text) push({ entity: b.id, subject: "claim", kind: "changed", key: k, before: x.text, after: y.text, severity: "behaviour", summary: `Claim ${k} of ${b.name} is reworded to “${y.text}”. Earlier evidence now applies to the old wording.` });
    if (x.state !== y.state)
      push({
        entity: b.id,
        subject: "claim",
        kind: "changed",
        key: `${k}:state`,
        before: x.state,
        after: y.state,
        severity: y.state === "contradicted" || x.state === "supported" ? "behaviour" : "info",
        summary: `Claim ${k} of ${b.name} goes from ${STATE_WORD[x.state]} to ${STATE_WORD[y.state]}${y.evidence.at(-1) ? ` (${y.evidence.at(-1)!.record}${y.evidence.at(-1)!.synthetic ? ", synthetic" : ""})` : ""}.`,
      });
    const seen = new Set(x.evidence.map((r) => r.record));
    for (const r of y.evidence.filter((r) => !seen.has(r.record)))
      push({ entity: b.id, subject: "claim", kind: "added", key: `${k}:${r.record}`, severity: r.verdict === "contradicts" ? "behaviour" : "info", summary: `New evidence on claim ${k} of ${b.name}: ${r.record} ${r.verdict === "supports" ? "supports" : r.verdict === "contradicts" ? "contradicts" : "does not settle"} it${r.environment ? ` (${r.environment}${r.version ? `, ${r.version}` : ""})` : ""}${r.synthetic ? ", synthetic record" : ""}.` });
  }
  if (a.version !== b.version && b.version) {
    const resting = (b.claims ?? []).filter((x) => x.state === "supported" && x.evidence.filter((r) => r.verdict === "supports").at(-1)?.version !== b.version);
    push({
      entity: b.id,
      subject: "version",
      kind: "changed",
      key: "version",
      before: a.version,
      after: b.version,
      severity: resting.length ? "behaviour" : "info",
      summary: resting.length
        ? `${b.name} moves from ${a.version ?? "an unrecorded version"} to ${b.version}. ${resting.length} supported claim${resting.length === 1 ? " now rests" : "s now rest"} on evidence from an earlier version: ${resting.map((x) => x.id).join(", ")}.`
        : `${b.name} moves from ${a.version ?? "an unrecorded version"} to ${b.version}.`,
    });
  }
}
