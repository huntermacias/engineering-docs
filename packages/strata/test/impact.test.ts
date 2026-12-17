import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseDocument } from "yaml";
import { compareProjects, copyProject } from "../src/cli/impact";
import { diffModels } from "../src/model/diff";
import type { EntityJson, ModelJson } from "../src/model/export";
import { analyseImpact, formatImpactMarkdown } from "../src/model/impact";

const handbook = path.resolve(__dirname, "../../../apps/handbook");
// Inside the handbook so the copies resolve @strata/framework from its node_modules.
const work = path.join(handbook, ".strata", "test-impact");

function variant(name: string, edit?: (dir: string) => void) {
  const dir = path.join(work, name);
  copyProject(handbook, dir);
  edit?.(dir);
  return dir;
}

let base: string;
beforeAll(() => {
  base = variant("base");
});
afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

describe("strata impact on the handbook", () => {
  it("traces a renamed column to the response field, capability, tests and documents", async () => {
    const head = variant("rename", (dir) => {
      const fixture = path.join(handbook, "fixtures/rename-default-title");
      fs.cpSync(path.join(fixture, "sources"), path.join(dir, "sources"), { recursive: true });
    });
    const { report, base: b, head: h } = await compareProjects(base, head);
    const breaking = report.changes.filter((c) => c.severity === "breaking");
    expect(breaking).toHaveLength(1);
    const c = breaking[0]!;
    expect(c).toMatchObject({ entity: "products", subject: "column", kind: "renamed", key: "default_title", after: "base_title" });
    expect(c.reach.fields).toEqual([{ endpoint: "get-product", path: "title" }]);
    expect(c.reach.capabilities).toEqual(["product-discovery"]);
    expect(c.reach.tests.filter((t) => t.asserts).map((t) => t.name)).toContain("Title language fallback");
    expect(c.reach.docs.map((d) => d.slug)).toContain("architecture/caching/cache-expiration");
    expect(c.reach.annotations).toEqual(["content/catalog/endpoints/get-product.yaml"]);

    const md = formatImpactMarkdown(report, { ...b, entities: { ...b.entities, ...h.entities } });
    expect(md).toContain("Reaches **Product discovery**");
    expect(md).toContain("Get a product › `title`");
  });

  it("reports nothing when YAML is reformatted and prose is edited", async () => {
    const head = variant("reformat", (dir) => {
      const file = path.join(dir, "content/catalog/endpoints/get-product.yaml");
      const doc = parseDocument(fs.readFileSync(file, "utf8"));
      fs.writeFileSync(file, doc.toString({ indent: 4, collectionStyle: "block", lineWidth: 0 }));
      const md = path.join(dir, "content/docs/architecture/caching/cache-expiration.mdx");
      fs.writeFileSync(md, fs.readFileSync(md, "utf8").replace(/\n\n([A-Z])/, "\n\nReworded for clarity. $1"));
    });
    const { report } = await compareProjects(base, head);
    expect(report.changes).toEqual([]);
    expect(formatImpactMarkdown(report, { format: "strata-model", version: 1, site: "", asOf: "", entities: {}, docs: [] })).toContain("No change to the system model");
  });
});

const entity = (id: string, over: Partial<EntityJson> = {}): EntityJson => ({ id, type: "service", name: id, url: `/catalog/${id}`, file: `content/catalog/${id}.yaml`, relations: [], signals: [], tests: [], ...over });
const model = (...es: EntityJson[]): ModelJson => ({ format: "strata-model", version: 1, site: "t", asOf: "2026-01-01", entities: Object.fromEntries(es.map((e) => [e.id, e])), docs: [] });
const api = (fields: string[]) => ({ method: "GET", path: "/x", params: [], fields: fields.map((p) => ({ path: p, type: "string", nullable: false, lineage: [] })), scenarios: [], errors: [], rules: [] });

describe("semantic diff", () => {
  it("treats a removed response field as breaking and an added one as information", () => {
    const changes = diffModels(model(entity("ep", { type: "endpoint", interface: api(["a", "b"]) })), model(entity("ep", { type: "endpoint", interface: api(["a", "c"]) })));
    expect(changes.map((c) => [c.subject, c.kind, c.key, c.severity])).toEqual([
      ["field", "removed", "b", "breaking"],
      ["field", "added", "c", "info"],
    ]);
  });

  it("reports a changed failure behaviour with the entities whose state changes", () => {
    const rel = (onFailure: string) => [{ type: "dependsOn", target: "db", onFailure }];
    const b = model(entity("svc", { relations: rel("degrade") }), entity("db", { type: "database", failureImpact: [{ id: "svc", state: "degraded", assumed: false }] }));
    const h = model(entity("svc", { relations: rel("fail") }), entity("db", { type: "database", failureImpact: [{ id: "svc", state: "failed", assumed: false }] }));
    const report = analyseImpact(b, h);
    expect(report.changes).toHaveLength(1);
    expect(report.changes[0]).toMatchObject({ subject: "failure", severity: "behaviour" });
    expect(report.changes[0]!.reach.failure).toEqual([{ id: "svc", before: "degraded", after: "failed" }]);
  });

  it("is empty for identical models", () => {
    const m = model(entity("svc"), entity("ep", { type: "endpoint", interface: api(["a"]) }));
    expect(diffModels(m, structuredClone(m))).toEqual([]);
  });
});
