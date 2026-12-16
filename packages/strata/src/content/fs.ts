import fs from "node:fs";
import path from "node:path";
import { ContentError } from "./errors";

/** Upper bound for any single content or data file read during the build. */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

export function readContentFile(contentRoot: string, absPath: string): string {
  assertInside(contentRoot, absPath);
  const stat = fs.statSync(absPath, { throwIfNoEntry: false });
  const rel = toRel(contentRoot, absPath);
  if (!stat) throw new ContentError(rel, "file does not exist");
  if (stat.size > MAX_FILE_BYTES) {
    throw new ContentError(rel, `file is ${(stat.size / 1e6).toFixed(1)} MB, above the ${MAX_FILE_BYTES / 1e6} MB limit`);
  }
  return fs.readFileSync(absPath, "utf8");
}

export function assertInside(root: string, target: string): void {
  const rel = path.relative(root, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new ContentError(target, "path resolves outside the content directory", "Use paths relative to the document or to content/data.");
  }
}

export function toRel(root: string, abs: string): string {
  return path.relative(path.dirname(root), abs).split(path.sep).join("/");
}

export function walk(dir: string, filter: (file: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(abs, filter));
    else if (filter(entry.name)) out.push(abs);
  }
  return out;
}
