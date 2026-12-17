import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { toPublicConfig, type StrataProject } from "../config";
import { getSource, type Source } from "../content/source";
import { exportModel } from "../model/export";
import { buildSearchRecords } from "../search/build";
import { SearchProvider } from "../search/dialog";
import { CatalogIndexPage, CatalogTypePage } from "./catalog/pages";
import { Dossier } from "./entity/dossier";
import { HealthPage } from "./health/health-page";
import { ExperimentsIndex, experimentsOf } from "./experiment/experiments-index";
import { hasLifecycle, LifecyclePage } from "./lifecycle/lifecycle-page";
import { ImpactPage } from "./impact/impact-page";
import { DocPage } from "./docs/doc-page";
import { GlossaryPage } from "./glossary";
import { HomePage } from "./home/home-page";
import { DocsFrame } from "./layout-docs";
import { Header } from "./shell/header";
import { themeInitScript } from "./shell/theme-script";

type Params = { path?: string[] };

type Route =
  | { kind: "home" }
  | { kind: "doc"; slug: string[] }
  | { kind: "catalog" }
  | { kind: "catalog-type"; type: string }
  | { kind: "entity"; type: string; id: string }
  | { kind: "lifecycle"; type: string; id: string }
  | { kind: "glossary" }
  | { kind: "impact" }
  | { kind: "experiments" }
  | { kind: "health" };

function routeFor(path: string[]): Route | null {
  const [head, ...rest] = path;
  if (!head) return { kind: "home" };
  if (head === "docs") return { kind: "doc", slug: rest };
  if (head === "catalog") {
    if (rest.length === 0) return { kind: "catalog" };
    if (rest.length === 1) return { kind: "catalog-type", type: rest[0]! };
    if (rest.length === 2) return { kind: "entity", type: rest[0]!, id: rest[1]! };
    if (rest.length === 3 && rest[2] === "lifecycle") return { kind: "lifecycle", type: rest[0]!, id: rest[1]! };
  }
  if (head === "glossary" && rest.length === 0) return { kind: "glossary" };
  if (head === "impact" && rest.length === 0) return { kind: "impact" };
  if (head === "experiments" && rest.length === 0) return { kind: "experiments" };
  if (head === "health" && rest.length === 0) return { kind: "health" };
  return null;
}

function allPaths(source: Source): string[][] {
  const { features } = source.project.config;
  const paths: string[][] = [[]];
  for (const d of source.docs) paths.push(["docs", ...d.slug]);
  if (!source.docs.some((d) => d.slug.length === 0) && source.docs.length) paths.push(["docs"]);
  if (features.catalog) {
    paths.push(["catalog"]);
    for (const t of source.catalog.types) paths.push(["catalog", t.id]);
    for (const e of source.catalog.entities.values()) {
      paths.push(["catalog", e.type, e.id]);
      if (hasLifecycle(e)) paths.push(["catalog", e.type, e.id, "lifecycle"]);
    }
  }
  if (features.glossary && source.glossary.length) paths.push(["glossary"]);
  if (features.catalog && source.catalog.entities.size) paths.push(["impact"], ["health"]);
  if (features.catalog && experimentsOf(source).length) paths.push(["experiments"]);
  return paths;
}

/**
 * Creates every route of a Strata site from a validated project. A consuming
 * project wires these exports into a few one-line Next.js route files, so
 * framework upgrades never require copying application code.
 */
export function createSite(project: StrataProject) {
  const load = () => getSource(project);

  function sections(source: Source) {
    const s = [{ label: "Docs", href: "/docs/", match: "/docs" }];
    if (project.config.features.catalog && source.catalog.entities.size) {
      s.push({ label: "Catalog", href: "/catalog/", match: "/catalog" });
      s.push({ label: "Impact", href: "/impact/", match: "/impact" });
      if (experimentsOf(source).length) s.push({ label: "Experiments", href: "/experiments/", match: "/experiments" });
      s.push({ label: "Health", href: "/health/", match: "/health" });
    }
    if (project.config.features.glossary && source.glossary.length) s.push({ label: "Glossary", href: "/glossary/", match: "/glossary" });
    return s;
  }

  function RootLayout({ children }: { children: ReactNode }) {
    const source = load();
    const site = toPublicConfig(project.config);
    const accent = project.config.theme.accent;
    return (
      <html lang="en" suppressHydrationWarning>
        <head>
          <script dangerouslySetInnerHTML={{ __html: themeInitScript(project.config.theme.defaultMode) }} />
          <style>{`:root{--accent-base:${accent}}`}</style>
        </head>
        <body className="min-h-screen bg-bg text-fg">
          <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-raised focus:px-3 focus:py-2 focus:shadow-pop">
            Skip to content
          </a>
          <SearchProvider basePath={site.basePath}>
            <Header site={site} nav={source.nav} defaultMode={project.config.theme.defaultMode} sections={sections(source)} />
            <main id="main">{children}</main>
          </SearchProvider>
        </body>
      </html>
    );
  }

  async function Page({ params }: { params: Promise<Params> }) {
    const { path = [] } = await params;
    const route = routeFor(path);
    if (!route) notFound();
    const source = load();
    switch (route.kind) {
      case "home":
        return <HomePage source={source} />;
      case "doc": {
        const doc = source.getDoc(route.slug);
        if (!doc) {
          if (route.slug.length === 0) return <HomePage source={source} />;
          notFound();
        }
        return (
          <DocsFrame source={source}>
            <DocPage source={source} doc={doc} />
          </DocsFrame>
        );
      }
      case "catalog":
        return <CatalogIndexPage source={source} />;
      case "catalog-type": {
        const type = source.catalog.types.find((t) => t.id === route.type);
        if (!type) notFound();
        return <CatalogTypePage source={source} type={type} />;
      }
      case "entity": {
        const entity = source.catalog.entities.get(route.id);
        if (!entity || entity.type !== route.type) notFound();
        return <Dossier source={source} entity={entity} />;
      }
      case "lifecycle": {
        const entity = source.catalog.entities.get(route.id);
        if (!entity || entity.type !== route.type || !hasLifecycle(entity)) notFound();
        return <LifecyclePage source={source} entity={entity} />;
      }
      case "glossary":
        return <GlossaryPage source={source} />;
      case "impact":
        return <ImpactPage source={source} />;
      case "experiments":
        if (!experimentsOf(source).length) notFound();
        return <ExperimentsIndex source={source} />;
      case "health":
        return <HealthPage source={source} />;
    }
  }

  function generateStaticParams(): Params[] {
    return allPaths(load()).map((path) => ({ path }));
  }

  async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
    const { path = [] } = await params;
    const source = load();
    const site = project.config.name;
    const route = routeFor(path);
    let title: string | undefined;
    let description = project.config.description;
    if (route?.kind === "doc") {
      const doc = source.getDoc(route.slug);
      title = doc?.frontmatter.title;
      description = doc?.frontmatter.description ?? description;
    } else if (route?.kind === "entity") {
      const e = source.catalog.entities.get(route.id);
      title = e?.name;
      description = e?.summary ?? description;
    } else if (route?.kind === "lifecycle") {
      const e = source.catalog.entities.get(route.id);
      title = e ? `Lifecycle of ${e.name}` : undefined;
    } else if (route?.kind === "catalog") title = "Catalog";
    else if (route?.kind === "catalog-type") title = source.catalog.types.find((t) => t.id === route.type)?.plural;
    else if (route?.kind === "glossary") title = "Glossary";
    else if (route?.kind === "impact") title = "Impact";
    else if (route?.kind === "experiments") title = "Experiments";
    else if (route?.kind === "health") title = "Knowledge health";
    return { title: title ? `${title} · ${site}` : site, description };
  }

  /** Static search corpus, emitted as /search-index.json at build time. */
  function searchIndex() {
    return Response.json(buildSearchRecords(load()));
  }

  /**
   * The compiled system model, emitted as /graph.json. `strata impact
   * --base-model` compares against it, and other tools can read the model
   * without parsing the content repository.
   */
  function graphJson() {
    return Response.json(exportModel(load()));
  }

  return { RootLayout, Page, generateStaticParams, generateMetadata, searchIndex, graphJson };
}
