import { FileCode2, Terminal } from "lucide-react";
import { cn } from "../../ui/cn";
import { CopyButton } from "./copy-button";
import { highlight, parseMeta } from "./highlight";

const LANG_LABEL: Record<string, string> = { ts: "TypeScript", typescript: "TypeScript", tsx: "TSX", js: "JavaScript", json: "JSON", yaml: "YAML", yml: "YAML", bash: "Shell", sh: "Shell", go: "Go", sql: "SQL", http: "HTTP", python: "Python", java: "Java", toml: "TOML", diff: "Diff", text: "Text", proto: "Protobuf" };

/**
 * Fenced code blocks are rewritten to this component at build time.
 * Meta options: title="file.ts", {1,3-4} line highlights, showLineNumbers, startLine=10.
 */
export async function CodeBlock({ code, lang, meta, className }: { code: string; lang?: string; meta?: string; className?: string }) {
  const options = parseMeta(meta);
  const html = await highlight(code, lang, meta);
  const isShell = ["bash", "sh", "shell", "console", "terminal", "zsh"].includes((lang ?? "").toLowerCase());
  const label = options.title ?? (lang ? (LANG_LABEL[lang.toLowerCase()] ?? lang) : undefined);
  const HeaderIcon = isShell ? Terminal : FileCode2;

  return (
    <figure
      data-code-block
      data-line-numbers={options.lineNumbers || undefined}
      style={{ ["--start" as string]: options.startLine - 1 }}
      className={cn("not-prose group/code relative overflow-hidden rounded-lg border border-line bg-code", className)}
    >
      {options.title ? (
        <figcaption className="flex h-9 items-center gap-2 border-b border-line pl-3.5 pr-1.5 text-xs text-muted">
          <HeaderIcon size={13} className="text-subtle" aria-hidden />
          <span className="font-mono text-[0.75rem]">{label}</span>
          <CopyButton text={code} className="ml-auto" />
        </figcaption>
      ) : (
        <div className="absolute right-1.5 top-1.5 z-10 flex items-center gap-1 opacity-0 transition-opacity group-hover/code:opacity-100 group-focus-within/code:opacity-100">
          {label && <span className="px-1 text-2xs text-subtle">{label}</span>}
          <CopyButton text={code} className="bg-code" />
        </div>
      )}
      <div className="code-scroll overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
    </figure>
  );
}
