import { descendants, parseXml } from "./xml";
import { clean, ImportError, kebab, type Raw } from "./util";

export interface JunitOptions {
  /** testsuite name → entity id. Default: the suite name itself. */
  suites?: Record<string, string>;
  /** Kind for tests without a @kind tag. */
  kind?: "unit" | "contract" | "integration" | "e2e" | "load" | "chaos" | "synthetic";
  runs?: "every-change" | "nightly" | "pre-release" | "manual" | "continuous";
}

const TAG = /@(covers|asserts|injects|kind|id|entity)\s+([^\s@]+)/g;

/**
 * JUnit XML reports → tests on the entities their suites name. The first file
 * is the latest run; any further files are earlier runs, used for history.
 * Tags in a test's name say what it covers and asserts:
 *   "pricing timeout degrades price @covers get-product#pricing-degraded @asserts price,purchasable,R2"
 */
export function importJunit(files: { file: string; text: string }[], opts: JunitOptions = {}): Raw[] {
  interface Case { entity: string; id: string; name: string; tags: Record<string, string[]>; location?: string; results: { date: string; result: "passed" | "failed" | "skipped"; ms?: number }[] }
  const cases = new Map<string, Case>();
  files.forEach(({ file, text }, runIndex) => {
    let root;
    try {
      root = parseXml(text);
    } catch (e) {
      throw new ImportError(file, `is not a readable JUnit report: ${(e as Error).message}`);
    }
    for (const suite of descendants(root, "testsuite")) {
      const date = (suite.attrs.timestamp ?? "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ImportError(file, `testsuite "${suite.attrs.name}" has no timestamp`, "Strata needs the run date to judge how fresh the evidence is.");
      for (const tc of suite.children.filter((c) => c.name === "testcase")) {
        const tags: Record<string, string[]> = {};
        for (const m of (tc.attrs.name ?? "").matchAll(TAG)) tags[m[1]!] = [...(tags[m[1]!] ?? []), ...m[2]!.split(",").filter(Boolean)];
        const name = (tc.attrs.name ?? "").replace(TAG, "").replace(/\s+/g, " ").trim();
        const suiteName = suite.attrs.name ?? "";
        const entity = tags.entity?.[0] ?? opts.suites?.[suiteName] ?? suiteName;
        const id = tags.id?.[0] ?? kebab(name);
        const key = `${entity}/${id}`;
        const result = tc.children.some((c) => c.name === "failure" || c.name === "error") ? "failed" : tc.children.some((c) => c.name === "skipped") ? "skipped" : "passed";
        const entry = cases.get(key) ?? { entity, id, name, tags, location: tc.attrs.file ?? tc.attrs.classname, results: [] };
        if (runIndex === 0) Object.assign(entry, { name, tags, location: tc.attrs.file ?? tc.attrs.classname });
        entry.results[runIndex] = { date, result, ms: tc.attrs.time ? Math.round(Number(tc.attrs.time) * 1000) : undefined };
        cases.set(key, entry);
      }
    }
  });

  const byEntity = new Map<string, Raw[]>();
  for (const c of [...cases.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const latest = c.results[0];
    if (!latest) continue; // only in older runs: the test was removed
    const history = c.results.filter(Boolean);
    const failures = history.filter((r) => r.result === "failed").length;
    const status = latest.result === "failed" ? "failing" : failures > 0 ? "flaky" : latest.result === "skipped" ? "planned" : "passing";
    const test = clean({
      id: c.id,
      name: c.name,
      kind: c.tags.kind?.[0] ?? opts.kind ?? "integration",
      covers: c.tags.covers,
      location: c.location,
      status,
      runs: opts.runs,
      asserts: c.tags.asserts,
      injects: c.tags.injects,
      lastRun: clean({ date: latest.date, result: latest.result, durationMs: latest.ms, runs: history.length, failures }),
    });
    byEntity.set(c.entity, [...(byEntity.get(c.entity) ?? []), test]);
  }
  return [...byEntity.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, tests]) => ({ id, verification: { tests } }));
}
