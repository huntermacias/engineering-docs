import { transformerMetaHighlight, transformerNotationDiff, transformerNotationHighlight } from "@shikijs/transformers";
import { bundledLanguages, createHighlighter, type BundledLanguage, type Highlighter } from "shiki";

let highlighter: Promise<Highlighter> | null = null;

const THEMES = { light: "github-light-default", dark: "github-dark-default" } as const;
const ALIASES: Record<string, string> = { sh: "bash", shell: "bash", zsh: "bash", console: "bash", terminal: "bash", yml: "yaml", ts: "typescript", js: "javascript", txt: "text", plaintext: "text", http: "http" };

function getHighlighter() {
  highlighter ??= createHighlighter({ themes: [THEMES.light, THEMES.dark], langs: [] });
  return highlighter;
}

export interface CodeMeta {
  title?: string;
  lineNumbers: boolean;
  /** Raw highlight ranges such as "{1,3-4}", interpreted by Shiki. */
  highlight?: string;
  /** First line number when line numbers are shown. */
  startLine: number;
}

export function parseMeta(meta: string | undefined): CodeMeta {
  const m = meta ?? "";
  const title = /(?:title|filename)="([^"]+)"/.exec(m)?.[1];
  const highlight = /\{[\d,\s-]+\}/.exec(m)?.[0];
  const start = /startLine=(\d+)/.exec(m)?.[1];
  return { title, lineNumbers: /\b(showLineNumbers|lineNumbers)\b/.test(m), highlight, startLine: start ? Number(start) : 1 };
}

export async function highlight(code: string, lang: string | undefined, meta: string | undefined) {
  const hl = await getHighlighter();
  const requested = (lang ?? "text").toLowerCase();
  const resolved = ALIASES[requested] ?? requested;
  let language = "text";
  if (resolved !== "text" && resolved in bundledLanguages) {
    if (!hl.getLoadedLanguages().includes(resolved)) await hl.loadLanguage(resolved as BundledLanguage);
    language = resolved;
  }
  return hl.codeToHtml(code.replace(/\n$/, ""), {
    lang: language,
    themes: THEMES,
    defaultColor: false,
    meta: { __raw: meta ?? "" },
    transformers: [transformerMetaHighlight(), transformerNotationHighlight(), transformerNotationDiff()],
  });
}
