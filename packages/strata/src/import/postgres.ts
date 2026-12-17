import { clean, ImportError, kebab, type Raw } from "./util";

export interface PostgresOptions {
  /** Database entity the tables are stored in. */
  database?: string;
  storedInRelation?: string;
  tableType?: string;
  /** SQL table name → entity id. Default: the name in kebab case. */
  match?: Record<string, string>;
  /** Tables to leave out, e.g. migration bookkeeping. */
  exclude?: string[];
}

interface Column {
  name: string;
  type: string;
  nullable: boolean;
  key?: "primary" | "foreign" | "unique";
  references?: { table: string; column: string };
  comment?: string;
}

interface Table {
  name: string;
  columns: Column[];
  comment?: string;
}

const STOP = /^(not|null|primary|unique|references|default|check|constraint|generated|collate)$/i;

const unquote = (name: string) => name.replace(/"/g, "").replace(/^public\./i, "");

/** Splits on a separator at parenthesis depth 0, outside quotes. */
function splitTop(text: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let cur = "";
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === sep && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function stripComments(sql: string) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

function columnDef(def: string): Column {
  const m = /^("?[\w]+"?)\s+([\s\S]+)$/.exec(def.trim());
  if (!m) throw new Error(`cannot read column definition "${def}"`);
  const words = m[2]!.match(/(?:[^\s(]+(?:\([^)]*\))?)/g) ?? [];
  const typeWords: string[] = [];
  let i = 0;
  while (i < words.length && !STOP.test(words[i]!)) typeWords.push(words[i++]!);
  const rest = words.slice(i).join(" ");
  const col: Column = { name: unquote(m[1]!), type: typeWords.join(" ").toLowerCase(), nullable: !/\bnot\s+null\b/i.test(rest) };
  if (/\bprimary\s+key\b/i.test(rest)) {
    col.key = "primary";
    col.nullable = false;
  } else if (/\breferences\b/i.test(rest)) col.key = "foreign";
  else if (/\bunique\b/i.test(rest)) col.key = "unique";
  const ref = /\breferences\s+("?[\w.]+"?)\s*\(\s*("?\w+"?)\s*\)/i.exec(m[2]!);
  if (ref) col.references = { table: unquote(ref[1]!), column: unquote(ref[2]!) };
  if (/\bgenerated\s+always\s+as\s*\(/i.test(m[2]!)) col.type += " (generated)";
  const allowed = checkIn(m[2]!);
  if (allowed && allowed.column === col.name) col.type += ` (${allowed.values.join(" | ")})`;
  return col;
}

/** `CHECK (status IN ('draft', 'active'))` → the allowed values, which read better than the bare type. */
function checkIn(text: string): { column: string; values: string[] } | undefined {
  const m = /\bcheck\s*\(\s*("?\w+"?)\s+in\s*\(([^)]*)\)\s*\)/i.exec(text);
  if (!m) return undefined;
  const values = [...m[2]!.matchAll(/'((?:[^']|'')*)'/g)].map((v) => v[1]!.replace(/''/g, "'"));
  return values.length ? { column: unquote(m[1]!), values } : undefined;
}

/**
 * Applies Postgres DDL in order (CREATE TABLE, ALTER TABLE add/drop/rename/
 * alter column and constraints, DROP TABLE, RENAME, COMMENT ON) and returns the
 * resulting tables. Statements it does not understand (indexes, functions,
 * grants, data changes) are ignored, never guessed at.
 */
export function applyMigrations(files: { file: string; text: string }[]): Map<string, Table> {
  const tables = new Map<string, Table>();
  for (const { file, text } of files) {
    for (const raw of splitTop(stripComments(text), ";")) {
      const stmt = raw.replace(/\s+/g, " ").trim();
      if (!stmt) continue;
      try {
        let m: RegExpExecArray | null;
        if ((m = /^create table (?:if not exists )?("?[\w.]+"?) ?\(([\s\S]*)\)$/i.exec(stmt))) {
          const t: Table = { name: unquote(m[1]!), columns: [] };
          for (const part of splitTop(m[2]!, ",")) applyTablePart(t, part);
          tables.set(t.name, t);
        } else if ((m = /^alter table (?:if exists )?(?:only )?("?[\w.]+"?) ([\s\S]+)$/i.exec(stmt))) {
          const name = unquote(m[1]!);
          const t = tables.get(name);
          if (!t) throw new Error(`ALTER TABLE ${name} before it is created`);
          for (const action of splitTop(m[2]!, ",")) applyAlter(tables, t, action);
        } else if ((m = /^drop table (?:if exists )?([\s\S]+?)(?: cascade| restrict)?$/i.exec(stmt))) {
          for (const n of m[1]!.split(",")) tables.delete(unquote(n.trim()));
        } else if ((m = /^comment on table ("?[\w.]+"?) is '((?:[^']|'')*)'$/i.exec(stmt))) {
          const t = tables.get(unquote(m[1]!));
          if (t) t.comment = m[2]!.replace(/''/g, "'");
        } else if ((m = /^comment on column ("?[\w.]+"?)\.("?\w+"?) is '((?:[^']|'')*)'$/i.exec(stmt))) {
          const t = tables.get(unquote(m[1]!));
          const c = t?.columns.find((x) => x.name === unquote(m![2]!));
          if (c) c.comment = m[3]!.replace(/''/g, "'");
        }
      } catch (e) {
        throw new ImportError(file, (e as Error).message);
      }
    }
  }
  return tables;
}

function applyTablePart(t: Table, part: string) {
  let m: RegExpExecArray | null;
  const p = part.replace(/^constraint "?\w+"? /i, "");
  if ((m = /^primary key ?\(([^)]+)\)$/i.exec(p))) {
    for (const n of m[1]!.split(",")) {
      const c = t.columns.find((x) => x.name === unquote(n.trim()));
      if (c) Object.assign(c, { key: "primary", nullable: false });
    }
  } else if ((m = /^foreign key ?\(("?\w+"?)\) references ("?[\w.]+"?) ?\(("?\w+"?)\)/i.exec(p))) {
    const c = t.columns.find((x) => x.name === unquote(m![1]!));
    if (c) Object.assign(c, { key: c.key === "primary" ? "primary" : "foreign", references: { table: unquote(m[2]!), column: unquote(m[3]!) } });
  } else if ((m = /^unique ?\(("?\w+"?)\)$/i.exec(p))) {
    const c = t.columns.find((x) => x.name === unquote(m![1]!));
    if (c && !c.key) c.key = "unique";
  } else if (/^check\b/i.test(p)) {
    const allowed = checkIn(p);
    const c = allowed ? t.columns.find((x) => x.name === allowed.column) : undefined;
    if (c && allowed && !/\(/.test(c.type)) c.type += ` (${allowed.values.join(" | ")})`;
  } else if (!/^(check|exclude|unique|primary|foreign)\b/i.test(p)) {
    t.columns.push(columnDef(p));
  }
}

function applyAlter(tables: Map<string, Table>, t: Table, action: string) {
  let m: RegExpExecArray | null;
  const col = (n: string) => {
    const c = t.columns.find((x) => x.name === unquote(n));
    if (!c) throw new Error(`column ${t.name}.${unquote(n)} does not exist`);
    return c;
  };
  if ((m = /^add column (?:if not exists )?([\s\S]+)$/i.exec(action)) || (m = /^add (?!constraint|primary|foreign|unique|check)([\s\S]+)$/i.exec(action))) {
    t.columns.push(columnDef(m[1]!));
  } else if ((m = /^drop column (?:if exists )?("?\w+"?)/i.exec(action))) {
    t.columns = t.columns.filter((c) => c.name !== unquote(m![1]!));
  } else if ((m = /^rename column ("?\w+"?) to ("?\w+"?)$/i.exec(action))) {
    col(m[1]!).name = unquote(m[2]!);
  } else if ((m = /^rename to ("?\w+"?)$/i.exec(action))) {
    tables.delete(t.name);
    t.name = unquote(m[1]!);
    tables.set(t.name, t);
  } else if ((m = /^alter column ("?\w+"?) (?:set data )?type ([\s\S]+?)(?: using [\s\S]*)?$/i.exec(action))) {
    col(m[1]!).type = m[2]!.toLowerCase();
  } else if ((m = /^alter column ("?\w+"?) set not null$/i.exec(action))) {
    col(m[1]!).nullable = false;
  } else if ((m = /^alter column ("?\w+"?) drop not null$/i.exec(action))) {
    col(m[1]!).nullable = true;
  } else if ((m = /^add (constraint [\s\S]+|primary key[\s\S]+|foreign key[\s\S]+|unique[\s\S]+|check[\s\S]+)$/i.exec(action))) {
    applyTablePart(t, m[1]!);
  }
}

export function importPostgres(files: { file: string; text: string }[], opts: PostgresOptions = {}): Raw[] {
  const tables = applyMigrations(files);
  const idOf = (name: string) => opts.match?.[name] ?? kebab(name);
  const exclude = new Set(opts.exclude ?? []);
  return [...tables.values()]
    .filter((t) => !exclude.has(t.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) =>
      clean({
        id: idOf(t.name),
        type: opts.tableType ?? "table",
        name: t.name,
        summary: t.comment,
        relations: opts.database ? [{ type: opts.storedInRelation ?? "storedIn", target: opts.database }] : undefined,
        columns: t.columns.map((c) => {
          // A column comment that starts with "PII:" marks personal data.
          const pii = c.comment ? /^pii\b[:\s]*/i.test(c.comment) : false;
          return clean({
            name: c.name,
            type: c.type,
            key: c.key,
            references: c.references ? `${idOf(c.references.table)}.${c.references.column}` : undefined,
            nullable: c.nullable,
            description: c.comment ? c.comment.replace(/^pii\b[:\s]*/i, "") : undefined,
            pii: pii || undefined,
          });
        }),
      }),
    );
}
