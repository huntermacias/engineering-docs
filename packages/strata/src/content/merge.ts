/**
 * Field-level merge of imported and authored knowledge.
 *
 * Importers write generated files; people write authored files. An authored
 * entity may annotate an imported one by using the same id. The merge runs on
 * raw YAML values, before schema defaults, so a default never masquerades as a
 * person's choice:
 *
 *   - a person's value wins; an imported value fills what a person left empty
 *   - arrays of named items (params, fields, columns, scenarios, signals, tests,
 *     relations) are matched by name, never by position
 *   - when a person's value differs from an imported fact (a type, nullability,
 *     a status code), the person's value is kept and the difference is reported
 *     as drift; prose (descriptions, summaries) is an override, recorded quietly
 *   - an authored item that only annotates (it lacks what an importer would
 *     provide) and matches nothing imported is reported as orphaned and dropped
 */

export type Raw = Record<string, unknown>;

export interface ImportOrigin {
  /** Import source id from strata.config. */
  source: string;
  importer: string;
  /** Generated file the value came from, project-relative. */
  file: string;
}

export interface Drift {
  path: string;
  authored: unknown;
  imported: unknown;
  origin: ImportOrigin;
}

export interface Override {
  path: string;
  origin: ImportOrigin;
}

export interface Orphan {
  path: string;
  /** Human description of what the annotation pointed at. */
  what: string;
}

export interface MergeResult {
  value: Raw;
  /** Leaf paths whose value came from an import, with where it came from. */
  derived: Map<string, ImportOrigin>;
  /** Leaf paths a person wrote. */
  declared: Set<string>;
  overrides: Override[];
  drift: Drift[];
  orphans: Orphan[];
}

/** Keys whose values are facts an importer can know; a disagreement on these is drift. */
const FACT_KEYS = new Set([
  "type", "nullable", "required", "in", "method", "path", "protocol", "status", "key", "references", "pattern", "kind",
  "severity", "condition", "retryable", "code", "default", "values", "min", "max", "pii", "idempotent", "auth", "result", "owner",
]);

/** For arrays at these paths, an item without these keys is an annotation that needs an imported match. */
const ANNOTATION_REQUIRES: { test: RegExp; keys: string[]; what: string }[] = [
  { test: /(^|\.)interface\.params$/, keys: ["in"], what: "parameter" },
  { test: /(^|\.)fields$/, keys: ["type"], what: "response field" },
  { test: /^columns$/, keys: ["type"], what: "column" },
  { test: /^interface\.scenarios$/, keys: ["status"], what: "scenario" },
  { test: /^signals$/, keys: ["kind"], what: "signal" },
  { test: /^verification\.tests$/, keys: ["kind"], what: "test" },
];

const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

/** Stable identity of an item in a named array, or undefined for plain arrays. */
export function itemKey(item: unknown): string | undefined {
  if (!isObj(item)) return undefined;
  if (typeof item.type === "string" && typeof item.target === "string") return `${item.target}:${item.type}`;
  if (typeof item.id === "string") return item.id;
  if (typeof item.name === "string") return item.name;
  if (typeof item.claim === "string") return item.claim;
  return undefined;
}

function leafPaths(value: unknown, path: string, out: string[]) {
  if (isObj(value)) {
    for (const [k, v] of Object.entries(value)) leafPaths(v, path ? `${path}.${k}` : k, out);
  } else if (Array.isArray(value) && value.length && value.every((x) => itemKey(x) !== undefined)) {
    for (const item of value) leafPaths(item, `${path}[${itemKey(item)}]`, out);
  } else {
    out.push(path);
  }
  return out;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Merges imported fragments (in source order) with an optional authored entity.
 * Imported fragments are first merged with each other the same way, earlier
 * sources taking precedence over later ones.
 */
export function mergeEntity(imported: { value: Raw; origin: ImportOrigin }[], authored: Raw | undefined): MergeResult {
  const result: MergeResult = { value: {}, derived: new Map(), declared: new Set(), overrides: [], drift: [], orphans: [] };

  // Fold imports into one value, remembering which origin supplied each leaf.
  let base: Raw = {};
  const originOf = new Map<string, ImportOrigin>();
  for (const frag of imported) {
    const before = new Set(originOf.keys());
    base = mergeValue(base, frag.value, "", {
      onDrift: () => {}, // two imports disagreeing: first source wins, quietly
      onOverride: () => {},
      onOrphan: () => {},
      hasImport: true,
    }) as Raw;
    for (const p of leafPaths(frag.value, "", [])) if (!before.has(p)) originOf.set(p, frag.origin);
  }
  const fallbackOrigin = imported[0]?.origin;
  const origin = (p: string) => {
    for (let q = p; q; q = q.replace(/(\.[^.[\]]+|\[[^\]]+\])$/, "")) {
      const o = originOf.get(q);
      if (o) return o;
      if (!/[.[]/.test(q)) break;
    }
    return fallbackOrigin!;
  };

  if (!authored) {
    result.value = base;
    for (const p of leafPaths(base, "", [])) result.derived.set(p, origin(p));
    return result;
  }

  result.value = mergeValue(authored, base, "", {
    onDrift: (path, a, i) => result.drift.push({ path, authored: a, imported: i, origin: origin(path) }),
    onOverride: (path) => result.overrides.push({ path, origin: origin(path) }),
    onOrphan: (path, what) => result.orphans.push({ path, what }),
    hasImport: imported.length > 0,
  }) as Raw;

  const authoredLeaves = new Set(leafPaths(authored, "", []));
  for (const p of leafPaths(result.value, "", [])) {
    if (authoredLeaves.has(p)) result.declared.add(p);
    else if (imported.length) result.derived.set(p, origin(p));
    else result.declared.add(p);
  }
  return result;
}

interface Hooks {
  onDrift(path: string, authored: unknown, imported: unknown): void;
  onOverride(path: string): void;
  onOrphan(path: string, what: string): void;
  hasImport: boolean;
}

function mergeValue(authored: unknown, imported: unknown, path: string, hooks: Hooks): unknown {
  if (authored === undefined) return imported;
  if (imported === undefined) return authored;
  if (isObj(authored) && isObj(imported)) {
    const out: Raw = {};
    for (const key of new Set([...Object.keys(imported), ...Object.keys(authored)])) {
      const p = path ? `${path}.${key}` : key;
      const a = authored[key];
      const i = imported[key];
      if (a !== undefined && i !== undefined && !isObj(a) && !Array.isArray(a) && !same(a, i)) {
        if (FACT_KEYS.has(key)) hooks.onDrift(p, a, i);
        else hooks.onOverride(p);
      }
      const v = mergeValue(a, i, p, hooks);
      if (v !== undefined) out[key] = v;
    }
    return out;
  }
  if (Array.isArray(authored) && Array.isArray(imported)) {
    const named = [...authored, ...imported].every((x) => itemKey(x) !== undefined);
    if (!named) {
      // Plain lists (tags, rule ids, error refs): a person's list replaces the import's.
      if (!same(authored, imported) && imported.length) hooks.onOverride(path);
      return authored;
    }
    // Imported order wins (it follows the source: a spec, a migration); items
    // only a person wrote follow, in the order they wrote them.
    const authoredByKey = new Map(authored.map((x) => [itemKey(x)!, x]));
    const importedKeys = new Set(imported.map((x) => itemKey(x)!));
    const rule = ANNOTATION_REQUIRES.find((r) => r.test.test(path));
    const out: unknown[] = [];
    for (const i of imported) {
      const key = itemKey(i)!;
      const a = authoredByKey.get(key);
      out.push(a === undefined ? i : mergeValue(a, i, `${path}[${key}]`, hooks));
    }
    for (const a of authored) {
      const key = itemKey(a)!;
      if (importedKeys.has(key)) continue;
      if (rule && hooks.hasImport && isObj(a) && rule.keys.some((k) => a[k] === undefined)) {
        hooks.onOrphan(`${path}[${key}]`, `${rule.what} "${key}"`);
      } else {
        out.push(a);
      }
    }
    return out;
  }
  // Scalars, or a type mismatch (object vs list): the person's value stands.
  return authored;
}
