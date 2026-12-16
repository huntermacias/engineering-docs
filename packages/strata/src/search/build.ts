import type { Source } from "../content/source";
import type { NavNode } from "../content/nav";
import type { SearchRecord } from "./tokenize";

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
      ident: e.id,
      keywords: [e.id, ...e.tags, e.owner ?? "", fieldText].join(" "),
      text: e.summary,
    });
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
