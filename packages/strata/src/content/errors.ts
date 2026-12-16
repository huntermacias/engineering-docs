import type { z } from "zod";

/**
 * An authoring error tied to a specific file. The message is written for a
 * documentation author, not a framework developer.
 */
export class ContentError extends Error {
  readonly file: string;
  readonly hint: string | undefined;

  constructor(file: string, message: string, hint?: string) {
    super(`${file}: ${message}${hint ? `\n  Hint: ${hint}` : ""}`);
    this.name = "ContentError";
    this.file = file;
    this.hint = hint;
  }
}

export function formatZodIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "(root)";
      return `  • ${path}: ${issue.message}`;
    })
    .join("\n");
}

/** Best-effort line number from an MDX/micromark error, relative to the parsed body. */
export function errorLine(error: unknown): number | undefined {
  const e = error as { line?: number; place?: { line?: number; start?: { line?: number } }; message?: string };
  const direct = e.line ?? e.place?.line ?? e.place?.start?.line;
  if (typeof direct === "number") return direct;
  const m = /\((\d+):\d+(?:-\d+:\d+)?\)/.exec(e.message ?? "");
  return m ? Number(m[1]) : undefined;
}
