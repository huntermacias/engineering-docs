import path from "node:path";
import type { StrataProject } from "../config";
import { type Catalog, loadCatalog } from "./catalog";
import { ContentError, errorLine } from "./errors";
import { type Frontmatter, parseFrontmatter } from "./frontmatter";
import { readContentFile, toRel, walk } from "./fs";
import { loadGlossary, type Term } from "./glossary";
import { buildGraph, type Gap, type Graph } from "./graph";
import { buildKnowledge, type Knowledge } from "./knowledge";
import { knowledgeGaps } from "./knowledge-gaps";
import { buildNavTree, flattenPages, type NavNode } from "./nav";
import { extractStructure, type TextSection, type TocEntry } from "./structure";

export interface DocRecord {
  /** Path segments below the docs root, e.g. ["caching", "expiration"]. */
  slug: string[];
  /** Route path without base path, with trailing slash. */
  url: string;
  /** Project-relative file path for error messages, e.g. content/docs/caching/expiration.mdx */
  file: string;
  absPath: string;
  frontmatter: Frontmatter;
  body: string;
  bodyLineOffset: number;
  toc: TocEntry[];
  sections: TextSection[];
}

export interface Source {
  project: StrataProject;
  contentRoot: string;
  docs: DocRecord[];
  home: DocRecord | null;
  nav: NavNode[];
  catalog: Catalog;
  glossary: Term[];
  graph: Graph;
  /** The date knowledge is judged against: config.asOf, STRATA_BUILD_DATE, or today. */
  asOf: Date;
  /** Provenance, evidence and coverage levels. */
  knowledge: Knowledge;
  /** Every knowledge gap: structural (graph) and evidential (knowledge). */
  gaps(): Gap[];
  getDoc(slug: string[]): DocRecord | undefined;
  /** Resolves a docs-relative path such as "caching/expiration" to a document. */
  resolveDocPath(ref: string): DocRecord | undefined;
  neighbours(url: string): { previous?: { title: string; url: string }; next?: { title: string; url: string } };
}

function loadDoc(contentRoot: string, docsDir: string, abs: string): DocRecord {
  const file = toRel(contentRoot, abs);
  const raw = readContentFile(contentRoot, abs);
  const { frontmatter, body, bodyLineOffset } = parseFrontmatter(file, raw);
  const relNoExt = path.relative(docsDir, abs).replace(/\.mdx?$/, "").split(path.sep);
  const slug = relNoExt.at(-1) === "index" ? relNoExt.slice(0, -1) : relNoExt;
  for (const segment of slug) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(segment)) {
      throw new ContentError(file, `"${segment}" is not a valid URL segment`, "Use lowercase letters, digits and hyphens in file and folder names.");
    }
  }
  let structure: ReturnType<typeof extractStructure>;
  try {
    structure = extractStructure(body);
  } catch (error) {
    const e = error as Error;
    const line = errorLine(error);
    throw new ContentError(file, `MDX syntax error${line ? ` at line ${line + bodyLineOffset}` : ""}: ${e.message}`);
  }
  return {
    slug,
    url: slug.length ? `/docs/${slug.join("/")}/` : "/docs/",
    file,
    absPath: abs,
    frontmatter,
    body,
    bodyLineOffset,
    ...structure,
  };
}

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 } as const;
function sortGaps(gaps: Gap[]) {
  return gaps.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.subject.name.localeCompare(b.subject.name));
}

let cached: { key: string; source: Source } | null = null;

/**
 * Loads and validates all content once per process. Any authoring error
 * aborts the build with a message that names the offending file.
 */
export function getSource(project: StrataProject): Source {
  const contentRoot = path.resolve(project.root, project.config.contentDir);
  const key = contentRoot;
  if (cached && cached.key === key && process.env.NODE_ENV === "production") return cached.source;

  const docsDir = path.join(contentRoot, "docs");
  const docs = walk(docsDir, (f) => /\.mdx?$/.test(f)).map((abs) => loadDoc(contentRoot, docsDir, abs));
  const homeFile = path.join(contentRoot, "index.mdx");
  const homeFiles = walk(contentRoot, (f) => f === "index.mdx").filter((f) => f === homeFile);
  const home = homeFiles.length ? { ...loadDoc(contentRoot, contentRoot, homeFile), url: "/", slug: [] } : null;

  const nav = buildNavTree(contentRoot, docsDir, docs);
  const reading = flattenPages(nav);
  const catalog = loadCatalog(contentRoot, project.config, "", project.root);
  const glossary = loadGlossary(contentRoot);

  const bySlug = new Map(docs.map((d) => [d.slug.join("/"), d]));

  for (const doc of docs) {
    for (const id of doc.frontmatter.entities) {
      const entity = catalog.entities.get(id);
      if (!entity) throw new ContentError(doc.file, `frontmatter lists entity "${id}", which is not in the catalog`);
      entity.documentedIn.push({ title: doc.frontmatter.title, url: doc.url, kind: doc.frontmatter.kind });
    }
    for (const rel of doc.frontmatter.related) {
      if (!bySlug.has(rel.replace(/^\/+|\/+$/g, ""))) {
        throw new ContentError(doc.file, `frontmatter lists related document "${rel}", which does not exist`, "Use a path relative to content/docs without the file extension.");
      }
    }
  }

  const graph = buildGraph(
    catalog,
    docs.map((d) => ({
      title: d.frontmatter.title,
      url: d.url,
      kind: d.frontmatter.kind,
      file: d.file,
      slug: d.slug.join("/"),
      entities: d.frontmatter.entities,
      lastVerified: d.frontmatter.lastVerified,
      verifyEvery: d.frontmatter.verifyEvery,
      owner: d.frontmatter.owner,
    })),
    project.config,
  );

  const asOfText = project.config.asOf ?? process.env.STRATA_BUILD_DATE ?? new Date().toISOString().slice(0, 10);
  const asOf = new Date(`${asOfText}T00:00:00Z`);
  const knowledge = buildKnowledge(catalog, graph, project.config, asOf);
  let gapCache: Gap[] | undefined;

  const source: Source = {
    project,
    asOf,
    knowledge,
    gaps: () => (gapCache ??= sortGaps([...graph.gaps(asOf), ...knowledgeGaps(catalog, graph, knowledge, project.config)])),
    contentRoot,
    docs,
    home,
    nav,
    catalog,
    glossary,
    graph,
    getDoc: (slug) => bySlug.get(slug.join("/")),
    resolveDocPath: (ref) => bySlug.get(ref.replace(/^\/+|\/+$/g, "").replace(/\.mdx?$/, "").replace(/\/index$/, "")),
    neighbours: (url) => {
      const i = reading.findIndex((p) => p.url === url);
      if (i < 0) return {};
      return { previous: reading[i - 1], next: reading[i + 1] };
    },
  };
  cached = { key, source };
  return source;
}
