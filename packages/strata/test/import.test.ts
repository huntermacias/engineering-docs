import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defineProject } from "../src/config";
import type { SiteConfigInput } from "../src/config/schema";
import { loadCatalog } from "../src/content/catalog";
import { mergeEntity } from "../src/content/merge";
import { importCodeowners } from "../src/import/codeowners";
import { importJunit } from "../src/import/junit";
import { importOpenApi } from "../src/import/openapi";
import { applyMigrations, importPostgres } from "../src/import/postgres";
import { importPrometheus } from "../src/import/prometheus";
import { runImports } from "../src/import/run";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const origin = { source: "api", importer: "openapi", file: "content/catalog/.imported/api.yaml" };

describe("merge", () => {
  it("lets people win, fills gaps from imports and matches named items by name, in source order", () => {
    const r = mergeEntity(
      [{ value: { id: "e", type: "endpoint", name: "getProduct", interface: { path: "/p", params: [{ name: "id", in: "path", type: "string" }, { name: "q", in: "query" }] } }, origin }],
      { id: "e", name: "Get a product", interface: { params: [{ name: "q", description: "Search." }] } },
    );
    expect(r.value).toEqual({
      id: "e",
      type: "endpoint",
      name: "Get a product",
      interface: { path: "/p", params: [{ name: "id", in: "path", type: "string" }, { name: "q", in: "query", description: "Search." }] },
    });
    expect(r.derived.get("interface.params[id].type")).toEqual(origin);
    expect(r.declared.has("interface.params[q].description")).toBe(true);
    expect(r.overrides.map((o) => o.path)).toEqual(["name"]);
    expect(r.drift).toEqual([]);
  });

  it("reports drift on facts instead of overwriting either side", () => {
    const r = mergeEntity([{ value: { id: "t", columns: [{ name: "email", type: "text", nullable: false }] }, origin }], { id: "t", columns: [{ name: "email", nullable: true }] });
    expect((r.value.columns as { nullable: boolean }[])[0]!.nullable).toBe(true);
    expect(r.drift).toEqual([{ path: "columns[email].nullable", authored: true, imported: false, origin }]);
  });

  it("reports an annotation whose imported subject is gone as orphaned and drops it", () => {
    const r = mergeEntity(
      [{ value: { id: "e", interface: { response: { fields: [{ name: "title", type: "string" }] } } }, origin }],
      { id: "e", interface: { response: { fields: [{ name: "compareAt", lineage: [{ at: "x", op: "source" }] }] } } },
    );
    expect(r.orphans).toEqual([{ path: "interface.response.fields[compareAt]", what: 'response field "compareAt"' }]);
    expect((r.value.interface as { response: { fields: unknown[] } }).response.fields).toEqual([{ name: "title", type: "string" }]);
  });

  it("keeps relations distinct by target and type", () => {
    const r = mergeEntity(
      [{ value: { id: "e", relations: [{ type: "servedBy", target: "svc" }] }, origin }],
      { id: "e", relations: [{ type: "servedBy", target: "svc", failure: { onFailure: "fail", behaviour: "503" } }, { type: "supports", target: "cap" }] },
    );
    expect(r.value.relations).toEqual([
      { type: "servedBy", target: "svc", failure: { onFailure: "fail", behaviour: "503" } },
      { type: "supports", target: "cap" },
    ]);
  });
});

const spec = `openapi: 3.1.0
info: { title: Storefront, version: "1" }
paths:
  /v1/products/{productId}:
    get:
      operationId: getProduct
      summary: Get a product
      security: [{ session: [] }]
      parameters:
        - { name: productId, in: path, required: true, schema: { type: string, pattern: "^p-\\\\d{5}$" }, example: p-48213 }
        - { name: region, in: query, schema: { type: string, enum: [EU, UK], default: EU } }
      responses:
        "200":
          description: The product
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Product" }
              examples:
                hit: { summary: Cache hit, value: { id: p-48213, price: { amountMinor: 14900 } } }
        "404":
          description: No visible product has this id.
          content:
            application/json:
              examples:
                not-found: { summary: Retired product, value: { error: { code: PRODUCT_NOT_FOUND } } }
components:
  schemas:
    Product:
      type: object
      properties:
        id: { type: string, description: Product id. }
        price:
          type: [object, "null"]
          properties:
            amountMinor: { type: integer }
        variants: { type: array, items: { type: object, properties: { sku: { type: string } } } }
        updatedAt: { type: string, format: date-time }
`;

describe("OpenAPI importer", () => {
  it("produces endpoints with params, field trees, scenarios and errors", () => {
    const [ep, err] = importOpenApi("api.yaml", spec, { servedBy: "catalog-service", system: "storefront-api" });
    expect(ep).toMatchObject({
      id: "get-product",
      type: "endpoint",
      name: "Get a product",
      relations: [{ type: "partOf", target: "storefront-api" }, { type: "servedBy", target: "catalog-service" }],
      interface: { method: "GET", path: "/v1/products/{productId}", auth: "session", errors: ["product-not-found"] },
    });
    const api = ep!.interface as Record<string, unknown>;
    expect(api.params).toEqual([
      { name: "productId", in: "path", type: "string", required: true, example: "p-48213", pattern: "^p-\\d{5}$" },
      { name: "region", in: "query", type: "enum", default: "EU", values: ["EU", "UK"] },
    ]);
    expect((api.response as { fields: unknown[] }).fields).toEqual([
      { name: "id", type: "string", description: "Product id.", nullable: false },
      { name: "price", type: "object", nullable: true, fields: [{ name: "amountMinor", type: "integer", nullable: false }] },
      { name: "variants", type: "object[]", nullable: false, fields: [{ name: "sku", type: "string", nullable: false }] },
      { name: "updatedAt", type: "string (RFC 3339)", nullable: false },
    ]);
    expect((api.scenarios as { id: string; status: number; error?: string }[]).map((s) => [s.id, s.status, s.error])).toEqual([
      ["hit", 200, undefined],
      ["not-found", 404, "product-not-found"],
    ]);
    expect(err).toMatchObject({ id: "product-not-found", type: "error", name: "PRODUCT_NOT_FOUND", error: { code: "PRODUCT_NOT_FOUND", status: 404 } });
  });

  it("refuses external references with a clear message", () => {
    expect(() => importOpenApi("api.yaml", spec.replace("#/components/schemas/Product", "other.yaml#/Product"))).toThrow(/api\.yaml: uses an external \$ref/);
  });
});

describe("Postgres importer", () => {
  const migrations = [
    { file: "0001.sql", text: "CREATE TABLE products (id text PRIMARY KEY, title text NOT NULL, -- display title\n brand text);\nCOMMENT ON TABLE products IS 'Catalog products.';" },
    { file: "0002.sql", text: "CREATE TABLE price_rules (product_id text NOT NULL REFERENCES products(id), base_amount_minor bigint NOT NULL, email text);\nCOMMENT ON COLUMN price_rules.email IS 'PII: buyer contact';" },
    { file: "0003.sql", text: "ALTER TABLE products RENAME COLUMN title TO default_title, ADD COLUMN status text NOT NULL DEFAULT 'draft';\nALTER TABLE products DROP COLUMN brand;\nCREATE INDEX x ON products (status);" },
  ];

  it("applies migrations in order", () => {
    const t = applyMigrations(migrations);
    expect(t.get("products")!.columns.map((c) => c.name)).toEqual(["id", "default_title", "status"]);
  });

  it("produces table entities with keys, references, comments and personal data", () => {
    const [prices, products] = importPostgres(migrations, { database: "catalog-db" });
    expect(products).toMatchObject({ id: "products", name: "products", summary: "Catalog products.", relations: [{ type: "storedIn", target: "catalog-db" }] });
    expect(prices!.columns).toEqual([
      { name: "product_id", type: "text", key: "foreign", references: "products.id", nullable: false },
      { name: "base_amount_minor", type: "bigint", nullable: false },
      { name: "email", type: "text", nullable: true, description: "buyer contact", pii: true },
    ]);
  });
});

describe("Prometheus importer", () => {
  it("turns alerting rules into signals on the entity they name", () => {
    const out = importPrometheus(
      [{ file: "a.yml", text: `groups:\n  - name: catalog\n    rules:\n      - record: x:rate\n        expr: sum(x)\n      - alert: CatalogHitRatioLow\n        expr: hit_ratio < 0.8\n        for: 10m\n        labels: { service: catalog-cache, severity: critical }\n        annotations: { summary: "Hit ratio below 80%", runbook_url: "https://docs.example/docs/operations/runbooks/stampede/" }\n` }],
      { docsBaseUrl: "https://docs.example/docs/" },
    );
    expect(out).toEqual([
      { id: "catalog-cache", signals: [{ id: "catalog-hit-ratio-low", kind: "alert", title: "Hit ratio below 80%", query: "hit_ratio < 0.8", language: "PromQL", severity: "page", condition: "holds for 10m", runbook: "doc:operations/runbooks/stampede" }] },
    ]);
  });
});

describe("JUnit importer", () => {
  const run = (date: string, failSecond: boolean) =>
    `<?xml version="1.0"?><testsuites><testsuite name="catalog-service" timestamp="${date}T03:00:00Z"><testcase name="GetProduct contract @kind contract @covers get-product#hit @asserts id,price" classname="contract.GetProductTest" time="0.42"/><testcase name="pricing timeout @covers get-product#pricing-degraded" time="1.5">${failSecond ? "<failure message='timeout'/>" : ""}</testcase></testsuite></testsuites>`;

  it("reads tags, the latest result and flakiness across runs", () => {
    const [entity] = importJunit([
      { file: "latest.xml", text: run("2026-12-15", false) },
      { file: "prev.xml", text: run("2026-12-14", true) },
    ]);
    expect(entity).toEqual({
      id: "catalog-service",
      verification: {
        tests: [
          { id: "get-product-contract", name: "GetProduct contract", kind: "contract", covers: ["get-product#hit"], location: "contract.GetProductTest", status: "passing", asserts: ["id", "price"], lastRun: { date: "2026-12-15", result: "passed", durationMs: 420, runs: 2, failures: 0 } },
          { id: "pricing-timeout", name: "pricing timeout", kind: "integration", covers: ["get-product#pricing-degraded"], status: "flaky", lastRun: { date: "2026-12-15", result: "passed", durationMs: 1500, runs: 2, failures: 1 } },
        ],
      },
    });
  });
});

describe("CODEOWNERS importer", () => {
  it("applies the last matching rule", () => {
    const text = "* @acme/platform\nservices/catalog/ @acme/catalog-platform\nservices/catalog/pricing/ @acme/pricing\n";
    expect(importCodeowners(text, { entities: { "catalog-service": "services/catalog/", "pricing-service": "services/catalog/pricing/", web: "web/" }, teams: { "@acme/pricing": "Pricing & Promotions" } })).toEqual([
      { id: "catalog-service", owner: "Catalog Platform" },
      { id: "pricing-service", owner: "Pricing & Promotions" },
      { id: "web", owner: "Platform" },
    ]);
  });
});

describe("strata import", () => {
  const config: SiteConfigInput = {
    name: "T",
    catalog: {
      entityTypes: [
        { id: "service", label: "Service", plural: "Services" },
        { id: "endpoint", label: "Endpoint", plural: "Endpoints" },
        { id: "error", label: "Error", plural: "Errors" },
      ],
      relationTypes: { servedBy: { label: "served by", inverse: "serves", edge: "sync" } },
    },
    imports: [{ id: "storefront", importer: "openapi", path: "sources/api.yaml", options: { servedBy: "catalog-service" } }],
  };

  function setup() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "strata-import-"));
    dirs.push(root);
    fs.mkdirSync(path.join(root, "sources"));
    fs.writeFileSync(path.join(root, "sources/api.yaml"), spec);
    fs.mkdirSync(path.join(root, "content/catalog/endpoints"), { recursive: true });
    fs.writeFileSync(path.join(root, "content/catalog/svc.yaml"), "id: catalog-service\ntype: service\nname: Catalog Service\n");
    const project = defineProject({ root, config });
    return { root, project };
  }

  it("is deterministic, checkable and never touches authored files", () => {
    const { root, project } = setup();
    const authored = path.join(root, "content/catalog/endpoints/get-product.yaml");
    fs.writeFileSync(authored, "id: get-product\npurpose: Powers the product page.\ninterface:\n  response:\n    fields:\n      - name: price\n        nullWhen: Pricing timed out.\n");
    const first = runImports(root, project.config, { today: "2026-12-16" });
    expect(first.reports[0]).toMatchObject({ status: "created", added: ["get-product", "product-not-found"] });
    const generated = fs.readFileSync(path.join(root, "content/catalog/.imported/storefront.yaml"), "utf8");
    expect(generated).toMatch(/^# Generated by `strata import` from sources\/api\.yaml/);

    const second = runImports(root, project.config, { today: "2026-12-20" });
    expect(second.changed).toBe(false);
    expect(fs.readFileSync(path.join(root, "content/catalog/.imported/storefront.yaml"), "utf8")).toBe(generated);
    expect(JSON.parse(fs.readFileSync(path.join(root, "strata.lock"), "utf8")).sources.storefront.asOf).toBe("2026-12-16");

    fs.writeFileSync(path.join(root, "sources/api.yaml"), spec.replace("Get a product", "Fetch a product"));
    expect(runImports(root, project.config, { check: true }).changed).toBe(true);
    expect(fs.readFileSync(path.join(root, "content/catalog/.imported/storefront.yaml"), "utf8")).toBe(generated);
    const third = runImports(root, project.config, { today: "2026-12-21" });
    expect(third.reports[0]).toMatchObject({ status: "updated", changed: ["get-product"] });
    expect(fs.readFileSync(authored, "utf8")).toContain("Powers the product page.");

    const catalog = loadCatalog(path.join(root, "content"), project.config, "", root);
    const ep = catalog.entities.get("get-product")!;
    expect(ep.purpose).toBe("Powers the product page.");
    expect(ep.interface!.response.fields.find((f) => f.name === "price")).toMatchObject({ nullable: true, nullWhen: "Pricing timed out.", type: "object" });
    expect(ep.provenance.authoredFile).toBe("content/catalog/endpoints/get-product.yaml");
    expect(ep.provenance.derived.get("interface.path")?.source).toBe("storefront");
    expect(catalog.entities.get("product-not-found")!.provenance.authoredFile).toBeUndefined();
  });

  it("refuses a generated file that was edited by hand", () => {
    const { root, project } = setup();
    runImports(root, project.config, { today: "2026-12-16" });
    const file = path.join(root, "content/catalog/.imported/storefront.yaml");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("Get a product", "Hand edit"));
    expect(() => loadCatalog(path.join(root, "content"), project.config, "", root)).toThrow(/storefront\.yaml: was changed by hand/);
  });

  it("reports annotations for things no import provides", () => {
    const { root, project } = setup();
    fs.writeFileSync(path.join(root, "content/catalog/endpoints/gone.yaml"), "id: delete-product\npurpose: Removed last year.\n");
    runImports(root, project.config, { today: "2026-12-16" });
    const catalog = loadCatalog(path.join(root, "content"), project.config, "", root);
    expect(catalog.entities.has("delete-product")).toBe(false);
    expect(catalog.orphans).toMatchObject([{ entityId: "delete-product", file: "content/catalog/endpoints/gone.yaml", line: 1 }]);
  });
});
