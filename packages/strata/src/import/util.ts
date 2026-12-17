/** Small helpers shared by importers. Importers are pure: files in, entity fragments out. */

export type Raw = Record<string, unknown>;

/** getProduct, GetProduct, get_product, "GET /v1/x" → get-product, get-product, get-product, get-v1-x */
export function kebab(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Drops undefined values and empty arrays so generated files stay minimal and stable. */
export function clean<T extends Raw>(obj: T): T {
  const out: Raw = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0) continue;
    out[k] = v;
  }
  return out as T;
}

// No parameter properties here or anywhere the CLI loads: Node strips types but does not transform syntax.
export class ImportError extends Error {
  readonly file: string;
  readonly hint?: string;
  constructor(file: string, message: string, hint?: string) {
    super(`${file}: ${message}${hint ? `\n  ${hint}` : ""}`);
    this.file = file;
    this.hint = hint;
  }
}

/** Minimal glob for CODEOWNERS-style patterns: `*` within a segment, `**` across segments, trailing `/` for directories. */
export function globToRegExp(pattern: string): RegExp {
  let p = pattern.trim();
  const anchored = p.startsWith("/");
  if (anchored) p = p.slice(1);
  if (p.endsWith("/")) p += "**";
  const body = p
    .split("**")
    .map((part) => part.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]"))
    .join(".*");
  return new RegExp(`${anchored || p.includes("/") ? "^" : "(^|/)"}${body}(/.*)?$`);
}
