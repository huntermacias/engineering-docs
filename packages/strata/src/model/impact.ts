import { type Change, diffModels } from "./diff";
import type { ModelJson } from "./export";

/**
 * Change impact: what a set of changes reaches. Removals are traced in the
 * base model (where the removed thing still exists); additions in the head.
 * Everything here works on two exported models, so the same analysis runs on
 * a laptop, in CI, or against a published graph.json.
 */

export interface Reach {
  /** Response fields whose value comes from the changed thing. */
  fields: { endpoint: string; path: string }[];
  endpoints: string[];
  capabilities: string[];
  /** Tests that assert what changed (re-verify), or only exercise it. */
  tests: { owner: string; id: string; name: string; asserts: boolean }[];
  docs: { slug: string; title: string; url: string }[];
  owners: string[];
  /** Annotation files that still describe the old shape and need an edit. */
  annotations: string[];
  /** For failure-behaviour changes: entities whose state under that failure changes. */
  failure: { id: string; before?: string; after?: string }[];
}

export interface ImpactedChange extends Change {
  reach: Reach;
}

export interface ImpactReport {
  changes: ImpactedChange[];
  totals: { breaking: number; behaviour: number; info: number };
  capabilities: string[];
  endpoints: string[];
  tests: number;
  docs: number;
  owners: string[];
}

const uniq = <T>(xs: T[]) => [...new Set(xs)];
const top = (path: string) => path.split(".")[0]!.replace(/\[\]$/, "");

function lineageUsers(m: ModelJson, ref: string) {
  const out: { endpoint: string; path: string }[] = [];
  for (const e of Object.values(m.entities)) for (const f of e.interface?.fields ?? []) if (f.lineage.includes(ref)) out.push({ endpoint: e.id, path: f.path });
  return out;
}

function capabilitiesOf(m: ModelJson, ids: string[]) {
  const caps = new Set<string>();
  for (const id of ids) for (const r of m.entities[id]?.relations ?? []) if (m.entities[r.target]?.type === "capability") caps.add(r.target);
  return [...caps].sort();
}

function endpointsServedBy(m: ModelJson, id: string) {
  return Object.values(m.entities)
    .filter((e) => e.interface && e.relations.some((r) => r.target === id && (r.type === "servedBy" || r.type === "routedThrough")))
    .map((e) => e.id);
}

function testsFor(m: ModelJson, endpoints: string[], names: string[]) {
  const out: Reach["tests"] = [];
  for (const owner of Object.values(m.entities)) {
    for (const t of owner.tests) {
      const touches = t.covers.some((c) => endpoints.some((ep) => c === ep || c.startsWith(`${ep}#`)));
      const asserts = names.some((n) => t.asserts.includes(n));
      if (asserts || (touches && !names.length)) out.push({ owner: owner.id, id: t.id, name: t.name, asserts });
      else if (touches) out.push({ owner: owner.id, id: t.id, name: t.name, asserts: false });
    }
  }
  return out.sort((a, b) => Number(b.asserts) - Number(a.asserts) || a.name.localeCompare(b.name));
}

function docsAbout(m: ModelJson, ids: string[]) {
  return m.docs.filter((d) => d.entities.some((e) => ids.includes(e))).map(({ slug, title, url }) => ({ slug, title, url }));
}

function reachOf(c: Change, base: ModelJson, head: ModelJson): Reach {
  const m = c.kind === "added" ? head : base;
  const e = m.entities[c.entity] ?? head.entities[c.entity] ?? base.entities[c.entity]!;
  const reach: Reach = { fields: [], endpoints: [], capabilities: [], tests: [], docs: [], owners: [], annotations: [], failure: [] };
  let names: string[] = [];

  switch (c.subject) {
    case "column": {
      reach.fields = lineageUsers(base, `${c.entity}.${c.key}`);
      reach.endpoints = uniq(reach.fields.map((f) => f.endpoint));
      names = uniq(reach.fields.map((f) => top(f.path)));
      if (c.kind === "removed" || c.kind === "renamed") reach.annotations = uniq(reach.endpoints.map((id) => base.entities[id]!.file));
      break;
    }
    case "field": {
      reach.fields = [{ endpoint: c.entity, path: c.key }];
      reach.endpoints = [c.entity];
      names = [top(c.key)];
      break;
    }
    case "param":
    case "scenario":
    case "error":
      reach.endpoints = [c.entity];
      if (c.subject === "error") names = [c.key];
      break;
    case "rule":
      reach.endpoints = [c.entity];
      names = [c.key];
      break;
    case "relation":
    case "failure": {
      const target = c.key.split(":").slice(1).join(":");
      const before = new Map((base.entities[target]?.failureImpact ?? []).map((n) => [n.id, n.state]));
      const after = new Map((head.entities[target]?.failureImpact ?? []).map((n) => [n.id, n.state]));
      for (const id of uniq([...before.keys(), ...after.keys()])) if (before.get(id) !== after.get(id)) reach.failure.push({ id, before: before.get(id), after: after.get(id) });
      reach.endpoints = reach.failure.map((f) => f.id).filter((id) => (head.entities[id] ?? base.entities[id])?.interface);
      reach.capabilities = reach.failure.map((f) => f.id).filter((id) => (head.entities[id] ?? base.entities[id])?.type === "capability");
      break;
    }
    case "entity": {
      if (c.kind === "removed") {
        const referrers = Object.values(base.entities).filter((x) => x.relations.some((r) => r.target === c.entity)).map((x) => x.id);
        reach.endpoints = referrers.filter((id) => base.entities[id]!.interface);
        reach.annotations = uniq(referrers.map((id) => base.entities[id]!.file));
      } else if (c.key === "route") reach.endpoints = [c.entity];
      break;
    }
    case "claim":
    case "version":
      reach.endpoints = endpointsServedBy(m, c.entity);
      break;
    case "signal":
    case "owner":
    case "test":
      break;
  }

  if (e.interface && !reach.endpoints.length && c.subject !== "test" && c.subject !== "signal" && c.subject !== "owner") reach.endpoints = [c.entity];
  if (["service", "gateway", "worker"].includes(e.type) && c.subject === "rule") reach.endpoints = endpointsServedBy(m, c.entity);
  reach.capabilities = uniq([...reach.capabilities, ...capabilitiesOf(m, reach.endpoints)]).sort();
  if (reach.endpoints.length || names.length) reach.tests = testsFor(m, reach.endpoints, names);
  reach.docs = docsAbout(m, uniq([c.entity, ...reach.endpoints]));
  reach.owners = uniq([e.owner, ...reach.endpoints.map((id) => m.entities[id]?.owner)].filter((x): x is string => !!x)).sort();
  return reach;
}

export function analyseImpact(base: ModelJson, head: ModelJson): ImpactReport {
  const changes = diffModels(base, head).map((c) => ({ ...c, reach: reachOf(c, base, head) }));
  const relevant = changes.filter((c) => c.severity !== "info");
  return {
    changes,
    totals: { breaking: changes.filter((c) => c.severity === "breaking").length, behaviour: changes.filter((c) => c.severity === "behaviour").length, info: changes.filter((c) => c.severity === "info").length },
    capabilities: uniq(relevant.flatMap((c) => c.reach.capabilities)).sort(),
    endpoints: uniq(relevant.flatMap((c) => c.reach.endpoints)).sort(),
    tests: uniq(relevant.flatMap((c) => c.reach.tests.filter((t) => t.asserts).map((t) => t.id))).length,
    docs: uniq(relevant.flatMap((c) => c.reach.docs.map((d) => d.slug))).length,
    owners: uniq(relevant.flatMap((c) => c.reach.owners)).sort(),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The pull request comment. Leads with the verdict and the business capabilities, then each change with what it reaches. */
export function formatImpactMarkdown(report: ImpactReport, model: ModelJson, opts: { siteUrl?: string; base?: string } = {}): string {
  const name = (id: string) => model.entities[id]?.name ?? id;
  const link = (id: string) => {
    const e = model.entities[id];
    return e && opts.siteUrl ? `[${e.name}](${opts.siteUrl.replace(/\/$/, "")}${e.url})` : name(id);
  };
  const lines: string[] = ["### Strata: change impact", ""];
  const { breaking, behaviour, info } = report.totals;
  if (!report.changes.length) {
    lines.push(`No change to the system model${opts.base ? ` since \`${opts.base}\`` : ""}. Formatting, prose and file moves do not count.`);
    return lines.join("\n") + "\n";
  }
  const parts = [breaking && plural(breaking, "breaking change"), behaviour && plural(behaviour, "behaviour change"), info && plural(info, "other change")].filter(Boolean);
  lines.push(`**${parts.join(", ")}.**${report.capabilities.length ? ` Reaches ${report.capabilities.map((c) => `**${name(c)}**`).join(", ")}.` : ""}`);
  const reachBits = [report.endpoints.length && plural(report.endpoints.length, "endpoint"), report.tests && `${plural(report.tests, "test")} to re-verify`, report.docs && plural(report.docs, "document")].filter(Boolean);
  if (reachBits.length) lines.push("", `Touches ${reachBits.join(", ")}.${report.owners.length ? ` Owners: ${report.owners.join(", ")}.` : ""}`);
  lines.push("");

  for (const c of report.changes.filter((x) => x.severity !== "info")) {
    const r = c.reach;
    lines.push(`#### ${c.severity === "breaking" ? "Breaking" : c.subject === "claim" || c.subject === "version" ? "Knowledge" : "Behaviour"}: ${c.summary}`, "");
    if (r.fields.length) lines.push(`- **Response fields that read it:** ${r.fields.map((f) => `${link(f.endpoint)} › \`${f.path}\``).join(", ")}`);
    else if (r.endpoints.length) lines.push(`- **Endpoints:** ${r.endpoints.map(link).join(", ")}`);
    if (r.failure.length) lines.push(`- **Under that failure:** ${r.failure.map((f) => `${name(f.id)} ${f.before ?? "unaffected"} → ${f.after ?? "unaffected"}`).join(", ")}`);
    if (r.capabilities.length) lines.push(`- **Capabilities:** ${r.capabilities.map(link).join(", ")}`);
    const asserting = r.tests.filter((t) => t.asserts);
    const exercising = r.tests.filter((t) => !t.asserts);
    if (asserting.length) lines.push(`- **Tests that assert it:** ${asserting.map((t) => t.name).join(", ")}`);
    else if (r.fields.length || c.subject === "rule") lines.push(`- **Tests that assert it:** none. Nothing would fail if this broke.`);
    if (exercising.length) lines.push(`- **Tests that exercise it without asserting it:** ${exercising.map((t) => t.name).join(", ")}`);
    if (r.annotations.length) lines.push(`- **Annotations to update:** ${r.annotations.map((f) => `\`${f}\``).join(", ")}`);
    if (r.docs.length) lines.push(`- **Documents that describe it:** ${r.docs.map((d) => (opts.siteUrl ? `[${d.title}](${opts.siteUrl.replace(/\/$/, "")}${d.url})` : d.title)).join(", ")}`);
    if (r.owners.length) lines.push(`- **Owners:** ${r.owners.join(", ")}`);
    lines.push("");
  }
  const minor = report.changes.filter((x) => x.severity === "info");
  if (minor.length) {
    lines.push(`<details><summary>${plural(minor.length, "other change")}</summary>`, "", ...minor.map((c) => `- ${c.summary}`), "", "</details>", "");
  }
  lines.push("<sub>Computed by `strata impact` from the compiled system model. Formatting and prose changes are ignored.</sub>");
  return lines.join("\n") + "\n";
}
