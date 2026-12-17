import { globToRegExp, type Raw } from "./util";

export interface CodeownersOptions {
  /** Entity id → a path in the repository that the entity lives in. */
  entities: Record<string, string>;
  /** Owner handle → team name as the catalog writes it. Default: the handle's last part, title-cased. */
  teams?: Record<string, string>;
}

/** CODEOWNERS → `owner` for each mapped entity. The last matching rule wins, as on code hosts. */
export function importCodeowners(text: string, opts: CodeownersOptions): Raw[] {
  const rules = text
    .split("\n")
    .map((l) => l.replace(/#.*/, "").trim())
    .filter(Boolean)
    .map((l) => {
      const [pattern, ...owners] = l.split(/\s+/);
      return { re: globToRegExp(pattern!), owners };
    });
  const team = (handle: string) =>
    opts.teams?.[handle] ??
    handle
      .replace(/^@/, "")
      .split("/")
      .at(-1)!
      .split(/[-_]/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  const out: Raw[] = [];
  for (const [id, p] of Object.entries(opts.entities).sort(([a], [b]) => a.localeCompare(b))) {
    const path = p.replace(/^\/+/, "");
    const rule = rules.filter((r) => r.re.test(path) || r.re.test(`${path.replace(/\/$/, "")}/x`)).at(-1);
    if (rule?.owners[0]) out.push({ id, owner: team(rule.owners[0]) });
  }
  return out;
}
