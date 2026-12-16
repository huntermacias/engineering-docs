import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ContentError } from "../content/errors";
import { findTerm } from "../content/glossary";
import type { DocRecord, Source } from "../content/source";
import { toRel } from "../content/fs";
import { CodeBlock } from "./code/code-block";
import { Callout } from "./content/callout";
import { LinkGrid, LinkItem } from "./content/cards";
import { FileTree } from "./content/file-tree";
import { Step, Steps } from "./content/steps";
import { Tab, Tabs } from "./content/tabs";
import { TermView } from "./content/term";
import { architectureComponents } from "./architecture/server";
import { chartComponents } from "./charts/server";
import { simulationComponents } from "./simulation/server";
import { referenceComponents } from "./content/reference";

/** Everything a component needs to resolve data and links relative to the document using it. */
export interface RenderContext {
  source: Source;
  doc: Pick<DocRecord, "file" | "absPath" | "url">;
}

export function dataContext(ctx: RenderContext, component: string) {
  return { contentRoot: ctx.source.contentRoot, fromFile: ctx.doc.absPath, component };
}

/** Resolves an author-supplied href to a validated route. */
export function resolveHref(ctx: RenderContext, href: string, component: string): string {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  if (href.startsWith("entity:")) {
    // entity:get-product?field=price#interface keeps the query and hash.
    const [, id = "", rest = ""] = /^entity:([^?#]+)(.*)$/.exec(href) ?? [];
    const e = ctx.source.catalog.entities.get(id);
    if (!e) throw new ContentError(ctx.doc.file, `<${component}> links to unknown entity "${id}"`);
    return e.url + rest;
  }
  if (href.startsWith("/docs")) {
    const [p = "", hash] = href.slice(5).split("#");
    const doc = ctx.source.resolveDocPath(p);
    if (!doc) throw new ContentError(ctx.doc.file, `<${component}> links to "${href}", which does not exist`);
    return hash ? `${doc.url}#${hash}` : doc.url;
  }
  return href;
}

/**
 * Builds the component map for one document. Components are bound to the
 * document so relative data paths and links resolve correctly, and so that
 * errors name the document that caused them.
 */
export function createMdxComponents(ctx: RenderContext): MDXComponents {
  const terms = ctx.source.glossary;

  const Term = ({ id, children }: { id?: string; children: ReactNode }) => {
    const key = id ?? (typeof children === "string" ? children : "");
    const term = findTerm(terms, key);
    if (!term) {
      throw new ContentError(ctx.doc.file, `<Term> refers to "${key}", which is not in content/glossary.yaml`, "Add the term to the glossary or pass id=\"…\".");
    }
    return (
      <TermView term={term.term} definition={term.definition} href={`/glossary/#${term.id}`}>
        {children}
      </TermView>
    );
  };

  const a = ({ href = "", children, ...rest }: ComponentProps<"a">) => {
    if (/^https?:/.test(href)) {
      return (
        <a href={href} target="_blank" rel="noreferrer" {...rest}>
          {children}
        </a>
      );
    }
    if (href.startsWith("#")) return <a href={href} {...rest}>{children}</a>;
    return (
      <Link href={href} {...(rest as object)}>
        {children}
      </Link>
    );
  };

  const BoundLinkItem = (props: ComponentProps<typeof LinkItem>) => <LinkItem {...props} href={resolveHref(ctx, props.href, "LinkItem")} />;

  const table = (props: ComponentProps<"table">) => (
    <div className="not-prose-scroll -mx-1 overflow-x-auto px-1">
      <table {...props} />
    </div>
  );

  const builtIns: MDXComponents = {
    a,
    table,
    CodeBlock,
    Callout,
    Tabs,
    Tab,
    Steps,
    Step,
    FileTree,
    Term,
    LinkGrid,
    LinkItem: BoundLinkItem,
    ...referenceComponents(ctx),
    ...architectureComponents(ctx),
    ...chartComponents(ctx),
    ...simulationComponents(ctx),
  };

  const custom = ctx.source.project.components;
  for (const name of Object.keys(custom)) {
    if (name in builtIns) {
      throw new ContentError(toRel(ctx.source.contentRoot, ctx.source.contentRoot + "/../strata.config.tsx"), `custom component "${name}" collides with a built-in component`);
    }
  }
  return { ...builtIns, ...custom };
}

export const builtInComponentNames = [
  "Callout", "Tabs", "Tab", "Steps", "Step", "FileTree", "Term", "LinkGrid", "LinkItem",
] as const;
