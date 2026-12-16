import path from "node:path";
import type { Code, Heading, Link, Root } from "mdast";
import type { MdxJsxAttribute, MdxJsxFlowElement } from "mdast-util-mdx-jsx";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";
import { ContentError } from "./errors";
import type { Source } from "./source";
import { createHeadingIdGenerator, parseHeadingText } from "./structure";

const attr = (name: string, value: string | undefined): MdxJsxAttribute[] =>
  value === undefined ? [] : [{ type: "mdxJsxAttribute", name, value }];

/** Rewrites fenced code into <CodeBlock>, so highlighting is owned by one component. */
export function remarkCodeBlocks() {
  return (tree: Root) => {
    visit(tree, "code", (node: Code, index, parent) => {
      if (!parent || index === undefined) return;
      const element: MdxJsxFlowElement = {
        type: "mdxJsxFlowElement",
        name: "CodeBlock",
        attributes: [...attr("lang", node.lang ?? undefined), ...attr("meta", node.meta ?? undefined), ...attr("code", node.value)],
        children: [],
      };
      parent.children.splice(index, 1, element as never);
    });
  };
}

/** Assigns stable heading ids (matching the TOC) and supports "## Title [#id]". */
export function remarkHeadingIds() {
  return (tree: Root) => {
    const nextId = createHeadingIdGenerator();
    visit(tree, "heading", (node: Heading) => {
      const raw = toString(node);
      const { id } = nextId(raw);
      // Strip a trailing [#id] marker from the rendered text.
      const last = node.children.at(-1);
      if (last && last.type === "text" && parseHeadingText(last.value).id) {
        last.value = parseHeadingText(last.value).text;
      }
      node.data = { ...node.data, hProperties: { ...(node.data?.hProperties ?? {}), id } };
    });
  };
}

/**
 * Resolves and validates links at build time.
 *   ./sibling.mdx, ../folder/page.mdx#anchor   relative document links
 *   /docs/path                                 absolute document links
 *   entity:checkout-service                    catalog entity links
 * Broken links fail the build with the document and target named.
 */
export function remarkResolveLinks(options: { source: Source; file: string; absPath: string }) {
  const { source, file, absPath } = options;
  const docsDir = path.join(source.contentRoot, "docs");
  return (tree: Root) => {
    visit(tree, "link", (node: Link) => {
      const url = node.url;
      if (/^(https?:|mailto:|#)/.test(url)) return;
      if (url.startsWith("entity:")) {
        const id = url.slice("entity:".length);
        const entity = source.catalog.entities.get(id);
        if (!entity) throw new ContentError(file, `link to unknown catalog entity "${id}"`);
        node.url = entity.url;
        return;
      }
      const [target = "", hash] = url.split("#");
      let docRef: string;
      if (target.startsWith("/docs")) docRef = target.slice("/docs".length);
      else if (target.startsWith("./") || target.startsWith("../") || /\.mdx?$/.test(target)) {
        docRef = path.relative(docsDir, path.resolve(path.dirname(absPath), target)).split(path.sep).join("/");
      } else if (target.startsWith("/")) return; // other site routes (catalog, simulations) are validated by the router
      else docRef = target;
      const doc = source.resolveDocPath(docRef);
      if (!doc) throw new ContentError(file, `broken link "${url}": no document at "${docRef}"`);
      if (hash && !doc.sections.some((s) => s.id === hash)) {
        throw new ContentError(file, `broken link "${url}": "${doc.file}" has no heading with id "${hash}"`);
      }
      node.url = hash ? `${doc.url}#${hash}` : doc.url;
    });
  };
}
