import type { Source } from "../content/source";
import type { NavNode } from "../content/nav";
import type { SearchRecord } from "./tokenize";
import { walkFields } from "../content/graph";

const MAX_TEXT = 1200;

function locationMap(nodes: NavNode[], trail: string[] = [], out = new Map<string, string>()) {
  for (const n of nodes) {
    if (n.type === "page") out.set(n.url, trail.join(" › "));
    if (n.type === "folder") {
      if (n.index) out.set(n.index.url, trail.join(" › "));
      locationMap(n.children, [...trail, n.title], out);
    }
  }
  return out;
}

/** Produces the static search corpus. Runs at build time only. */
export function buildSearchRecords(source: Source): SearchRecord[] {
  const records: SearchRecord[] = [];
  const locations = locationMap(source.nav);

  for (const doc of source.docs) {
    if (doc.frontmatter.hidden) continue;
    const location = locations.get(doc.url) || "Docs";
    const fm = doc.frontmatter;
    const intro = doc.sections.find((s) => s.id === "");
    records.push({
      id: doc.url,
      type: "doc",
      title: fm.title,
      url: doc.url,
      location,
      badge: fm.kind,
      ident: doc.slug.at(-1),
      keywords: [...fm.tags, ...fm.entities, fm.owner ?? ""].join(" "),
      text: [fm.description ?? "", intro?.text ?? ""].join(" ").slice(0, MAX_TEXT),
    });
    for (const section of doc.sections) {
      if (!section.id) continue;
      records.push({
        id: `${doc.url}#${section.id}`,
        type: "section",
        title: fm.title,
        heading: section.heading,
        url: `${doc.url}#${section.id}`,
        location: location ? `${location} › ${fm.title}` : fm.title,
        text: section.text.slice(0, MAX_TEXT),
      });
    }
  }

  for (const e of source.catalog.entities.values()) {
    const fieldText = Object.values(e.fields).flat().join(" ");
    records.push({
      id: e.url,
      type: "entity",
      title: e.name,
      url: e.url,
      location: `Catalog › ${e.typeConfig.plural}`,
      badge: e.typeConfig.label,
      ident: e.error?.code ?? e.id,
      keywords: [e.id, e.error?.code ?? "", e.interface ? `${e.interface.method} ${e.interface.path}` : "", ...e.tags, e.owner ?? "", fieldText].join(" "),
      text: e.experiment ? `${e.experiment.question} ${e.summary ?? ""}` : e.summary,
    });
  }

  // Facts inside entities: the things engineers actually paste into search.
  const fact = (r: Omit<SearchRecord, "type">) => records.push({ ...r, type: "fact", text: r.text.slice(0, MAX_TEXT) });
  for (const e of source.catalog.entities.values()) {
    const where = e.interface ? `${e.interface.method} ${e.interface.path}` : e.name;
    const api = e.interface;
    if (api) {
      for (const { path, field } of walkFields(api.response.fields)) {
        const origin = field.lineage.find((h) => h.op === "source");
        fact({
          id: `${e.url}?field=${path}`,
          title: path,
          url: `${e.url}?field=${encodeURIComponent(path)}#interface`,
          location: `${where} › response`,
          badge: "Field",
          ident: path,
          keywords: [field.name, origin ? `${origin.at} ${origin.field ?? ""}` : ""].join(" "),
          text: [field.description, origin ? `Originates in ${origin.at}${origin.field ? `.${origin.field}` : ""}.` : ""].join(" "),
        });
      }
      for (const p of api.params) {
        fact({ id: `${e.url}#param-${p.name}`, title: p.name, url: `${e.url}#interface`, location: `${where} › ${p.in} parameter`, badge: "Parameter", ident: p.name, text: p.description });
      }
      for (const sc of api.scenarios) {
        fact({ id: `${e.url}?scenario=${sc.id}`, title: sc.label, url: `${e.url}?scenario=${sc.id}#interface`, location: `${where} › scenario`, badge: "Scenario", ident: sc.id, keywords: sc.error ?? "", text: sc.when });
      }
      for (const r of api.rules) {
        fact({ id: `${e.url}#rule-${r.id}`, title: `${r.id} ${r.text}`, url: `${e.url}#interface`, location: `${where} › business rule`, badge: "Rule", ident: r.id, text: r.text });
      }
    }
    for (const c of e.columns ?? []) {
      fact({ id: `${e.url}#col-${c.name}`, title: `${e.name}.${c.name}`, url: `${e.url}#data`, location: `${e.name} › column`, badge: "Column", ident: c.name, keywords: c.type, text: c.description });
    }
    for (const sig of e.signals ?? []) {
      fact({
        id: `${e.url}#signal-${sig.id}`,
        title: sig.title,
        url: `${e.url}#operate`,
        location: `${e.name} › ${sig.kind}`,
        badge: sig.kind === "alert" ? "Alert" : sig.kind[0]!.toUpperCase() + sig.kind.slice(1),
        ident: sig.id,
        keywords: [sig.query ?? "", sig.where ?? ""].join(" "),
        text: [sig.description, sig.condition ?? ""].join(" "),
      });
    }
    for (const c of e.develop?.config ?? []) {
      fact({ id: `${e.url}#config-${c.key}`, title: c.key, url: `${e.url}#develop`, location: `${e.name} › configuration`, badge: "Config", ident: c.key, text: c.description });
    }
    for (const c of e.claims) {
      const st = source.knowledge.claim(`claim:${e.id}#${c.id}`);
      fact({ id: `${e.url}#claim-${c.id}`, title: c.text, url: `${e.url}#claim-${c.id}`, location: `${e.name} › claim`, badge: st ? `Claim, ${st.state}` : "Claim", ident: c.id, keywords: c.kind, text: c.revisions.map((r) => r.text).join(" ") });
    }
    for (const k of e.keys) {
      fact({ id: `${e.url}#key-${k.id}`, title: k.pattern, url: `${e.url}#key-${k.id}`, location: `${e.name} › cache key`, badge: "Cache key", ident: k.pattern, keywords: [k.type, k.ttl].join(" "), text: `${k.encoding}. ${k.invalidation}` });
    }
    for (const p of e.anatomy?.parts ?? []) {
      fact({ id: `${e.url}#part-${p.id}`, title: p.name, url: `${e.url}#part-${p.id}`, location: `${e.name} › ${p.kind}`, badge: "Code", ident: p.name, keywords: p.file ?? "", text: p.does });
    }
    for (const run of e.runs) {
      fact({ id: `${e.url}#run-${run.id}`, title: `Run ${run.id}`, url: `${e.url}#run-${run.id}`, location: `${e.name} › run`, badge: run.synthetic ? "Run, synthetic" : "Run", ident: run.id, keywords: [run.environment.kind, run.subject.version ?? ""].join(" "), text: run.outcome.map((o) => `${o.verdict} ${o.claim}. ${o.note ?? ""}`).join(" ") });
    }
    for (const t of e.verification?.tests ?? []) {
      fact({ id: `${e.url}#test-${t.id}`, title: t.name, url: `${e.url}#verify`, location: `${e.name} › ${t.kind} test`, badge: "Test", ident: t.id, keywords: t.location ?? "", text: t.note ?? "" });
    }
  }

  for (const t of source.glossary) {
    records.push({
      id: `/glossary/#${t.id}`,
      type: "term",
      title: t.term,
      url: `/glossary/#${t.id}`,
      location: "Glossary",
      badge: "Term",
      keywords: t.aliases.join(" "),
      text: t.definition,
    });
  }
  return records;
}
