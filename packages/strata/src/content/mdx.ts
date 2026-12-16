import { compile, run } from "@mdx-js/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentType } from "react";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import { ContentError } from "./errors";
import { remarkCodeBlocks, remarkHeadingIds, remarkResolveLinks } from "./remark";
import type { Source } from "./source";

export interface CompileTarget {
  file: string;
  absPath: string;
  body: string;
  bodyLineOffset: number;
}

const compiled = new Map<string, Promise<ComponentType<{ components?: MDXComponents }>>>();

/**
 * Compiles a trusted MDX document into a React component at build time.
 * MDX is executable code: only reviewed repository content should reach this.
 */
export function compileMdx(source: Source, target: CompileTarget) {
  const key = `${target.absPath}:${target.body.length}:${hash(target.body)}`;
  let pending = compiled.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        const code = await compile(target.body, {
          outputFormat: "function-body",
          development: false,
          remarkPlugins: [remarkGfm, remarkHeadingIds, [remarkResolveLinks, { source, file: target.file, absPath: target.absPath }], remarkCodeBlocks],
        });
        const mod = await run(code, { ...runtime, baseUrl: import.meta.url });
        return mod.default as ComponentType<{ components?: MDXComponents }>;
      } catch (error) {
        if (error instanceof ContentError) throw error;
        const e = error as Error & { line?: number; place?: { line?: number } };
        const line = e.line ?? e.place?.line;
        throw new ContentError(target.file, `MDX compile error${line ? ` at line ${line + target.bodyLineOffset}` : ""}: ${e.message}`);
      }
    })();
    compiled.set(key, pending);
  }
  return pending;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
