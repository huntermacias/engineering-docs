import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { ContentError, formatZodIssues } from "./errors";
import type { DocRecord } from "./source";

/**
 * Optional per-folder navigation overrides (`_meta.yaml`).
 *
 * pages: ordered list of child slugs. Supports:
 *   "---Label---"  a separator with a label
 *   "..."          all remaining children, alphabetically by title
 *   "[Label](https://...)"  an external link
 */
export const folderMetaSchema = z
  .object({
    title: z.string().optional(),
    icon: z.string().optional(),
    /** Treat this folder as an isolated section with its own sidebar. */
    root: z.boolean().default(false),
    defaultOpen: z.boolean().default(false),
    pages: z.array(z.string()).optional(),
  })
  .strict();

export type FolderMeta = z.output<typeof folderMetaSchema>;

export type NavNode =
  | { type: "page"; title: string; url: string; slug: string; status?: string }
  | {
      type: "folder";
      title: string;
      slug: string;
      icon?: string;
      root: boolean;
      defaultOpen: boolean;
      /** The folder's own index page, if it has one. */
      index?: { url: string };
      children: NavNode[];
    }
  | { type: "separator"; title: string }
  | { type: "link"; title: string; url: string };

const SEP = /^---(.*)---$/;
const LINK = /^\[(.+)\]\((https?:\/\/[^)]+)\)$/;

function readFolderMeta(contentRoot: string, dir: string): FolderMeta {
  const file = path.join(dir, "_meta.yaml");
  if (!fs.existsSync(file)) return folderMetaSchema.parse({});
  const rel = path.relative(path.dirname(contentRoot), file);
  let raw: unknown;
  try {
    raw = parseYaml(fs.readFileSync(file, "utf8")) ?? {};
  } catch (error) {
    throw new ContentError(rel, `not valid YAML: ${(error as Error).message}`);
  }
  const result = folderMetaSchema.safeParse(raw);
  if (!result.success) throw new ContentError(rel, `invalid navigation metadata\n${formatZodIssues(result.error.issues)}`);
  return result.data;
}

function titleCase(slug: string) {
  return slug.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Builds the navigation tree for a docs directory from files plus `_meta.yaml` overrides. */
export function buildNavTree(contentRoot: string, docsDir: string, docs: DocRecord[]): NavNode[] {
  const byDir = new Map<string, DocRecord[]>();
  for (const doc of docs) {
    const dir = path.dirname(doc.absPath);
    const list = byDir.get(dir) ?? [];
    list.push(doc);
    byDir.set(dir, list);
  }

  const buildDir = (dir: string): NavNode[] => {
    const meta = readFolderMeta(contentRoot, dir);
    const children = new Map<string, NavNode>();

    for (const doc of byDir.get(dir) ?? []) {
      const base = path.basename(doc.absPath).replace(/\.mdx?$/, "");
      if (doc.frontmatter.hidden) continue;
      // A folder's index page is reached through the folder itself, except at the docs root.
      if (base === "index" && dir !== docsDir) continue;
      children.set(base, {
        type: "page",
        title: doc.frontmatter.navTitle ?? doc.frontmatter.title,
        url: doc.url,
        slug: base,
        status: doc.frontmatter.status === "stable" ? undefined : doc.frontmatter.status,
      });
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
      const sub = path.join(dir, entry.name);
      const subMeta = readFolderMeta(contentRoot, sub);
      const index = (byDir.get(sub) ?? []).find((d) => /\/index\.mdx?$/.test(d.absPath.split(path.sep).join("/")));
      const nodes = buildDir(sub);
      if (!nodes.length && !index) continue;
      children.set(entry.name, {
        type: "folder",
        title: subMeta.title ?? index?.frontmatter.navTitle ?? index?.frontmatter.title ?? titleCase(entry.name),
        slug: entry.name,
        icon: subMeta.icon,
        root: subMeta.root,
        defaultOpen: subMeta.defaultOpen,
        index: index ? { url: index.url } : undefined,
        children: nodes,
      });
    }

    const byTitle = (a: NavNode, b: NavNode) => ("title" in a && "title" in b ? a.title.localeCompare(b.title) : 0);
    if (!meta.pages) return [...children.values()].sort(byTitle);

    const ordered: NavNode[] = [];
    const used = new Set<string>();
    let restIndex = -1;
    const metaFile = path.relative(path.dirname(contentRoot), path.join(dir, "_meta.yaml"));
    for (const item of meta.pages) {
      const sep = SEP.exec(item);
      const link = LINK.exec(item);
      if (sep) ordered.push({ type: "separator", title: sep[1]!.trim() });
      else if (link) ordered.push({ type: "link", title: link[1]!, url: link[2]! });
      else if (item === "...") restIndex = ordered.length;
      else {
        const node = children.get(item);
        if (!node) {
          throw new ContentError(metaFile, `pages lists "${item}", but no document or folder with that name exists`, `Available: ${[...children.keys()].join(", ") || "(none)"}`);
        }
        ordered.push(node);
        used.add(item);
      }
    }
    if (restIndex >= 0) {
      const rest = [...children.entries()].filter(([k]) => !used.has(k)).map(([, v]) => v).sort(byTitle);
      ordered.splice(restIndex, 0, ...rest);
    }
    return ordered;
  };

  if (!fs.existsSync(docsDir)) return [];
  return buildDir(docsDir);
}

/** Flattens the tree into reading order, used for previous/next navigation. */
export function flattenPages(nodes: NavNode[]): { title: string; url: string }[] {
  const out: { title: string; url: string }[] = [];
  for (const node of nodes) {
    if (node.type === "page") out.push({ title: node.title, url: node.url });
    if (node.type === "folder") {
      if (node.index) out.push({ title: node.title, url: node.index.url });
      out.push(...flattenPages(node.children));
    }
  }
  return out;
}

/** Returns the chain of folders leading to a URL, outermost first. */
export function findPath(nodes: NavNode[], url: string): Extract<NavNode, { type: "folder" }>[] | null {
  for (const node of nodes) {
    if (node.type === "page" && node.url === url) return [];
    if (node.type === "folder") {
      if (node.index?.url === url) return [node];
      const sub = findPath(node.children, url);
      if (sub) return [node, ...sub];
    }
  }
  return null;
}
