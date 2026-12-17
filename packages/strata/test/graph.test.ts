import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defineProject } from "../src/config";
import { getSource } from "../src/content/source";
import { buildSearchRecords } from "../src/search/build";
import type { SiteConfigInput } from "../src/config/schema";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const config: SiteConfigInput = {
  name: "Test",
  verifyAfterDays: 100,
  catalog: {
    entityTypes: [
      { id: "service", label: "Service", plural: "Services", diagramKind: "service" },
      { id: "database", label: "Database", plural: "Databases", diagramKind: "database" },
      { id: "topic", label: "Topic", plural: "Topics", diagramKind: "topic" },
      { id: "endpoint", label: "Endpoint", plural: "Endpoints" },
      { id: "table", label: "Table", plural: "Tables" },
      { id: "capability", label: "Capability", plural: "Capabilities" },
    ],
    relationTypes: {
      calls: { label: "calls", inverse: "called by", edge: "sync" },
      reads: { label: "reads", inverse: "read by", edge: "data" },
      publishes: { label: "publishes to", inverse: "receives from", edge: "async" },
      servedBy: { label: "served by", inverse: "serves", edge: "sync" },
      storedIn: { label: "stored in", inverse: "stores", edge: "none" },
      supports: { label: "supports", inverse: "supported by", edge: "none" },
    },
  },
};

/** A small system: gateway → api → (cache-like fallback) prices, api reads db, api publishes events. */
const system: Record<string, string> = {
  "catalog/gateway.yaml": `id: gateway
type: service
name: Gateway
owner: Edge
lastVerified: 2026-12-01
relations:
  - { type: calls, target: api, failure: { onFailure: isolate, behaviour: "Only routes to the API fail." } }`,
  "catalog/api.yaml": `id: api
type: service
name: API
owner: Core
purpose: Serves products.
lastVerified: 2026-01-01
relations:
  - { type: calls, target: prices, failure: { onFailure: fallback, behaviour: "Prices are omitted." } }
  - { type: reads, target: db }
  - { type: publishes, target: events }
signals:
  - { id: api-errors, kind: alert, title: "API errors above 1%", severity: page, condition: "rate > 1%" }
verification:
  tests:
    - { id: api-hit, name: "Product hit", kind: integration, covers: ["get-product#hit"] }
    - { id: api-flaky, name: "Flaky thing", kind: integration, status: flaky }`,
  "catalog/prices.yaml": "id: prices\ntype: service\nname: Prices\nowner: Core",
  "catalog/db.yaml": "id: db\ntype: database\nname: DB\nowner: Core",
  "catalog/events.yaml": "id: events\ntype: topic\nname: Events\nowner: Core",
  "catalog/products.yaml": `id: products
type: table
name: products
relations: [{ type: storedIn, target: db }]
columns:
  - { name: id, type: text, key: primary }
  - { name: title, type: text }`,
  "catalog/browse.yaml": "id: browse\ntype: capability\nname: Browse\nowner: Core",
  "catalog/get-product.yaml": `id: get-product
type: endpoint
name: Get product
owner: Core
relations:
  - { type: servedBy, target: api }
  - { type: supports, target: browse }
interface:
  method: GET
  path: /products/{productId}
  params:
    - { name: productId, in: path, type: string, required: true, description: "Product id." }
  pipeline:
    - { at: api, kind: fetch, title: "Load product", template: "SELECT … WHERE id = {productId}" }
  response:
    fields:
      - name: title
        type: string
        description: Display title.
        lineage:
          - { at: api, op: copy }
          - { at: products, field: title, op: source }
      - name: price
        type: integer
        nullable: true
        description: Price.
  scenarios:
    - { id: hit, label: Found, when: "The product exists.", status: 200 }
    - { id: miss, label: Missing, when: "No product.", status: 404 }`,
};

function project(overrides: Record<string, string> = {}, extra: Partial<SiteConfigInput> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "strata-graph-"));
  dirs.push(root);
  for (const [rel, text] of Object.entries({ ...system, ...overrides })) {
    const abs = path.join(root, "content", rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return getSource(defineProject({ root, config: { ...config, ...extra } }));
}

const states = (s: ReturnType<typeof project>, id: string) => Object.fromEntries(s.graph.impact(id).map((n) => [n.id, n.state]));

describe("failure impact", () => {
  it("follows designed behaviour: fallback degrades, isolate contains, capabilities inherit", () => {
    const s = project();
    expect(states(s, "prices")).toEqual({ prices: "down", api: "degraded", "get-product": "degraded", browse: "degraded", gateway: "contained" });
  });

  it("assumes a data dependency without recorded behaviour fails, and says so", () => {
    const s = project();
    const impact = s.graph.impact("db");
    const api = impact.find((n) => n.id === "api")!;
    expect(api.state).toBe("down");
    expect(api.assumed).toBe(true);
    expect(impact.find((n) => n.id === "browse")?.state).toBe("down");
  });

  it("treats async consumers as delayed rather than down", () => {
    const s = project({ "catalog/worker.yaml": "id: worker\ntype: service\nname: Worker\nrelations: [{ type: publishes, target: events }]" });
    // The publisher is the dependent of the topic: queued work is delayed, never failed.
    expect(states(s, "events").api).toBe("delayed");
  });
});

describe("lineage and coverage", () => {
  it("indexes where each source column surfaces", () => {
    const s = project();
    const uses = s.graph.lineageUsages.get("products.title") ?? [];
    expect(uses.map((u) => `${u.endpoint.id}:${u.fieldPath}`)).toEqual(["get-product:title"]);
  });

  it("resolves scenario refs to the tests that cover them", () => {
    const s = project();
    expect(s.graph.testsCovering("get-product#hit").map((t) => t.test.id)).toEqual(["api-hit"]);
    expect(s.graph.resolve("get-product#miss")?.kind).toBe("scenario");
  });

  it("rejects lineage that names an unknown entity, with the file", () => {
    const bad = system["catalog/get-product.yaml"]!.replace("at: products, field: title", "at: ghost, field: title");
    expect(() => project({ "catalog/get-product.yaml": bad })).toThrow(/get-product\.yaml[\s\S]*ghost/);
  });

  it("rejects templates that use undeclared parameters", () => {
    const bad = system["catalog/get-product.yaml"]!.replace("id = {productId}", "id = {sku}");
    expect(() => project({ "catalog/get-product.yaml": bad })).toThrow(/sku/);
  });

  it("rejects tests that cover a scenario that does not exist", () => {
    const bad = system["catalog/api.yaml"]!.replace("get-product#hit", "get-product#nope");
    expect(() => project({ "catalog/api.yaml": bad })).toThrow(/nope/);
  });
});

describe("knowledge gaps", () => {
  const gaps = (s: ReturnType<typeof project>) => s.graph.gaps(new Date("2026-12-16T00:00:00Z"));

  it("finds what is missing, stale or unproven, each pointing at a file and line", () => {
    const s = project();
    const list = gaps(s);
    const has = (subject: string, re: RegExp) => list.some((g) => g.subject.id === subject && re.test(g.message));
    expect(has("api", /no runbook/i)).toBe(true);
    expect(has("api", /flaky/i)).toBe(true);
    expect(has("api", /verified 349 days ago/i)).toBe(true);
    expect(s.gaps().some((g) => g.subject.id === "get-product" && /"Missing" is at level 0/.test(g.message))).toBe(true); // untested scenario
    expect(has("get-product", /price/)).toBe(true); // field without lineage
    expect(has("gateway", /verified/i)).toBe(false);
    for (const g of list) expect(g.file).toMatch(/^content\/catalog\//);
    const runbook = list.find((g) => /no runbook/i.test(g.message))!;
    expect(runbook.line).toBeGreaterThan(1);
  });
});

describe("disputed failure behaviour", () => {
  it("predicts with what a check saw, marks the step disputed and reports the gap", () => {
    const api = system["catalog/api.yaml"]!.replace("verification:", `attestations:
  - { claim: "failure:prices", method: drill, by: Core, on: 2026-12-01, contradicts: { onFailure: fail, observed: "Returned 500 instead of omitting prices." } }
verification:`);
    const s = project({ "catalog/api.yaml": api }, { asOf: "2026-12-16" });
    const step = s.graph.impact("prices").find((n) => n.id === "api")!;
    expect(step.state).toBe("down");
    expect(step.disputed).toMatchObject({ designed: "fallback", observed: "fail", method: "drill" });
    const r = s.catalog.entities.get("api")!.outgoing.find((x) => x.target === "prices")!;
    expect(s.knowledge.behaviour(r).state).toBe("disputed");
    expect(s.gaps().some((g) => g.id === "api:disputed:prices" && g.severity === "high")).toBe(true);
  });
});

describe("evidence", () => {
  const asOf = { asOf: "2026-12-16" };
  const withTest = (test: string, extraApi = "") =>
    system["catalog/api.yaml"]!.replace(`    - { id: api-hit, name: "Product hit", kind: integration, covers: ["get-product#hit"] }`, `    - ${test}`) + extraApi;
  const level = (s: ReturnType<typeof project>, scenario = "hit") => {
    const ep = s.catalog.entities.get("get-product")!;
    return s.knowledge.coverage(ep, ep.interface!.scenarios.find((x) => x.id === scenario)!);
  };

  it("treats a linked test without a recorded run as a claim, not evidence", () => {
    const c = level(project({}, asOf));
    expect(c.level).toBe(1);
    expect(c.headline).toMatch(/no run recorded/);
  });

  it("counts a recent passing run, and asks for assertions on what makes the situation distinct", () => {
    const run = `lastRun: { date: 2026-12-15, result: passed }`;
    const partial = level(project({ "catalog/api.yaml": withTest(`{ id: t, name: T, kind: integration, covers: ["get-product#hit"], asserts: [title], ${run} }`) }, asOf));
    expect(partial.level).toBe(2);
    expect(partial.missing).toEqual(["price"]);
    const full = level(project({ "catalog/api.yaml": withTest(`{ id: t, name: T, kind: integration, covers: ["get-product#hit"], asserts: [title, price], ${run} }`) }, asOf));
    expect(full.level).toBe(3);
    expect(full.max).toBe(3);
  });

  it("lets evidence decay with age", () => {
    const c = level(project({ "catalog/api.yaml": withTest(`{ id: t, name: T, kind: integration, covers: ["get-product#hit"], asserts: [title, price], lastRun: { date: 2026-11-01, result: passed } }`) }, asOf));
    expect(c.level).toBe(1);
    expect(c.headline).toMatch(/last passed 45 days ago/);
  });

  it("reaches level 4 only when the dependency failure behind a situation is injected", () => {
    const ep = system["catalog/get-product.yaml"]!.replace(`{ id: miss, label: Missing, when: "No product.", status: 404 }`, `{ id: miss, label: Missing, when: "No product.", status: 404, failureOf: db, expects: [] }`);
    const test = (inj: string) => withTest(`{ id: t, name: T, kind: chaos, covers: ["get-product#miss"], ${inj} lastRun: { date: 2026-12-15, result: passed } }`);
    expect(level(project({ "catalog/get-product.yaml": ep, "catalog/api.yaml": test("") }, asOf), "miss")).toMatchObject({ level: 3, max: 4 });
    expect(level(project({ "catalog/get-product.yaml": ep, "catalog/api.yaml": test("injects: [db],") }, asOf), "miss")).toMatchObject({ level: 4 });
  });

  it("grades failure behaviour by what confirms it", () => {
    const behaviour = (s: ReturnType<typeof project>) => s.knowledge.behaviour(s.catalog.entities.get("api")!.outgoing.find((r) => r.target === "prices")!).state;
    expect(behaviour(project({}, asOf))).toBe("designed");
    const incident = system["catalog/api.yaml"]! + `\nattestations:\n  - { claim: "failure:prices", method: incident, by: Core, on: 2026-10-01 }`;
    expect(behaviour(project({ "catalog/api.yaml": incident }, asOf))).toBe("observed");
    const injected = withTest(`{ id: t, name: T, kind: chaos, injects: [prices], covers: [prices], lastRun: { date: 2026-12-14, result: passed } }`);
    expect(behaviour(project({ "catalog/api.yaml": injected }, asOf))).toBe("verified");
    const api = s0().catalog.entities.get("api")!;
    expect(s0().knowledge.behaviour(api.outgoing.find((r) => r.target === "db")!).state).toBe("assumed");
  });

  it("rejects attestations about a dependency that does not exist", () => {
    const bad = system["catalog/api.yaml"]! + `\nattestations:\n  - { claim: "failure:nowhere", method: drill, by: Core, on: 2026-10-01 }`;
    expect(() => project({ "catalog/api.yaml": bad })).toThrow(/nowhere/);
  });
});

const s0 = () => project({}, { asOf: "2026-12-16" });

describe("search", () => {
  it("indexes response fields, columns, alerts and scenarios as facts", () => {
    const s = project();
    const facts = buildSearchRecords(s).filter((r) => r.type === "fact");
    const field = facts.find((r) => r.badge === "Field" && r.ident === "title")!;
    expect(field.url).toBe("/catalog/endpoint/get-product/?field=title#interface");
    expect(field.text).toMatch(/Originates in products\.title/);
    expect(facts.some((r) => r.badge === "Column" && r.title === "products.id")).toBe(true);
    expect(facts.some((r) => r.badge === "Alert" && r.ident === "api-errors")).toBe(true);
    expect(facts.some((r) => r.badge === "Scenario" && r.url.includes("?scenario=miss"))).toBe(true);
  });
});
