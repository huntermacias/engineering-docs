import { File, Folder } from "lucide-react";

/**
 * Renders an indented plain-text tree:
 *   <FileTree>{`
 *   content/
 *     docs/
 *       index.mdx   # comment
 *   `}</FileTree>
 */
export function FileTree({ children, title }: { children: string; title?: string }) {
  const lines = String(children).replace(/^\n+|\s+$/g, "").split("\n");
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
  return (
    <figure className="not-prose overflow-x-auto rounded-lg border border-line bg-code py-2.5 font-mono text-[0.78125rem] leading-6">
      {title && <figcaption className="mb-1.5 border-b border-line px-4 pb-2 font-sans text-xs text-muted">{title}</figcaption>}
      <ul role="tree" aria-label={title ?? "File tree"}>
        {lines.map((line, i) => {
          if (!line.trim()) return null;
          const depth = Math.floor((line.length - line.trimStart().length - indent) / 2);
          const [name = "", comment] = line.trim().split(/\s+#\s?/);
          const isDir = name.endsWith("/");
          return (
            <li key={i} role="treeitem" aria-level={depth + 1} className="flex items-center gap-2 whitespace-nowrap pr-4" style={{ paddingLeft: `${16 + depth * 18}px` }}>
              {isDir ? <Folder size={13} className="text-subtle" aria-hidden /> : <File size={13} className="text-subtle" aria-hidden />}
              <span className={isDir ? "text-fg" : "text-muted"}>{name}</span>
              {comment && <span className="text-subtle">— {comment}</span>}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
