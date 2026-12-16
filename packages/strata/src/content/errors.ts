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
