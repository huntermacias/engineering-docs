/**
 * Tokenizer shared by index construction and querying. Engineering text is
 * full of identifiers, so a token such as "GET /v1/orders/{orderId}" yields:
 *   - the whole identifier ("/v1/orders/{orderid}") for exact lookups,
 *   - its path or dotted segments ("v1", "orders", "orderid"),
 *   - camelCase and snake_case parts ("order", "id").
 */
const SPLIT = /[\s,;:!?()[\]"'`<>|=+*~^]+/;
const SEGMENT = /[/.\-_{}@#$%&\\]+/;

export function tokenize(text: string): string[] {
  const out = new Set<string>();
  for (const raw of text.split(SPLIT)) {
    const token = raw.replace(/^[.\-_]+|[.\-_]+$/g, "");
    if (!token) continue;
    const lower = token.toLowerCase();
    out.add(lower);
    const segments = token.split(SEGMENT).filter(Boolean);
    if (segments.length > 1) for (const s of segments) out.add(s.toLowerCase());
    for (const seg of segments) {
      const parts = seg.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
      if (parts.length > 1) for (const p of parts) out.add(p.toLowerCase());
    }
  }
  return [...out].filter((t) => t.length > 0 && t.length < 64);
}

export function processTerm(term: string): string | null {
  const t = term.toLowerCase();
  return STOP.has(t) ? null : t;
}

const STOP = new Set(["a", "an", "and", "the", "of", "to", "in", "is", "it", "or", "for", "on", "be", "as", "by", "with", "that", "this"]);

export type SearchRecordType = "doc" | "section" | "entity" | "term" | "simulation" | "fact";

export interface SearchRecord {
  id: string;
  type: SearchRecordType;
  title: string;
  /** Section heading for section records. */
  heading?: string;
  url: string;
  /** Human-readable location, e.g. "Architecture › Caching". */
  location: string;
  /** Short qualifier: document kind or entity type label. */
  badge?: string;
  keywords?: string;
  /** Canonical identifier (entity id, document slug, term id). An exact query match ranks first. */
  ident?: string;
  text: string;
}
