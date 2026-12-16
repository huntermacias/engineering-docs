import GithubSlugger from "github-slugger";
import type { Heading, Root, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";

export interface TocEntry {
  id: string;
  text: string;
  depth: number;
}

export interface TextSection {
  /** Heading id, or empty for the text before the first heading. */
  id: string;
  heading: string;
  text: string;
}

const CUSTOM_ID = /\s*\[#([a-z0-9-]+)\]\s*$/i;

/** Splits "Title [#custom-id]" into its text and explicit id. */
export function parseHeadingText(raw: string): { text: string; id?: string } {
  const m = CUSTOM_ID.exec(raw);
  if (!m) return { text: raw };
  return { text: raw.slice(0, m.index), id: m[1] };
}

export function createHeadingIdGenerator() {
  const slugger = new GithubSlugger();
  return (raw: string) => {
    const { text, id } = parseHeadingText(raw);
    return { text, id: id ? slugger.slug(id) : slugger.slug(text) };
  };
}

const parser = unified().use(remarkParse).use(remarkMdx).use(remarkGfm);

export function parseMdx(body: string): Root {
  return parser.parse(body) as Root;
}

/** Extracts the TOC and searchable plain-text sections without compiling the MDX. */
export function extractStructure(body: string): { toc: TocEntry[]; sections: TextSection[] } {
  const tree = parseMdx(body);
  const nextId = createHeadingIdGenerator();
  const toc: TocEntry[] = [];
  const sections: TextSection[] = [{ id: "", heading: "", text: "" }];

  const textOf = (node: RootContent): string => {
    switch (node.type) {
      case "mdxjsEsm":
      case "mdxFlowExpression":
      case "yaml":
      case "html":
        return "";
      case "mdxJsxFlowElement": {
        // Include readable attribute values (titles, captions) and children text.
        const attrs = node.attributes
          .map((a) => (a.type === "mdxJsxAttribute" && typeof a.value === "string" && ["title", "caption", "label"].includes(a.name) ? a.value : ""))
          .filter(Boolean)
          .join(" ");
        return [attrs, ...node.children.map((c) => textOf(c as RootContent))].filter(Boolean).join(" ");
      }
      case "code":
        // Code is indexed so identifiers inside examples are discoverable.
        return node.value;
      default:
        return toString(node, { includeHtml: false });
    }
  };

  for (const node of tree.children) {
    if (node.type === "heading") {
      const { id, text } = nextId(toString(node as Heading));
      if (node.depth >= 2 && node.depth <= 4) toc.push({ id, text, depth: node.depth });
      sections.push({ id, heading: text, text: "" });
      continue;
    }
    const current = sections[sections.length - 1]!;
    const t = textOf(node).replace(/\s+/g, " ").trim();
    if (t) current.text = current.text ? `${current.text} ${t}` : t;
  }
  return { toc, sections: sections.filter((s) => s.id || s.text) };
}
