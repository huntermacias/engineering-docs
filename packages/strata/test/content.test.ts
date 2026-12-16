import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defineProject } from "../src/config";
import { parseCsv } from "../src/content/data";
import { parseFrontmatter } from "../src/content/frontmatter";
import { getSource } from "../src/content/source";
import { compileMdx } from "../src/content/mdx";
import { extractStructure } from "../src/content/structure";
import { tokenize } from "../src/search/tokenize";
import { buildSearchRecords } from "../src/search/build";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** Creates a throwaway project from a map of file paths to contents. */
function project(files: Record<string, string>, config: Record<string, unknown> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "strata-"));
  dirs.push(root);
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(root, "content", rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return defineProject({
    root,
    config: {
      name: "Test",
      catalog: {
        entityTypes: [{ id: "service", label: "Service", plural: "Services", fields: [{ key: "tier", label: "Tier", kind: "enum", options: ["a", "b"] }] }],
        relationTypes: { calls: { label: "calls", inverse: "called by", edge: "sync" } },
      },
      ...config,
    },
  });
}

const doc = (title: string, body = "", extra = "") => `---\ntitle: ${title}\n${extra}---\n\n${body}\n`;

describe("frontmatter", () => {
  it("rejects unknown keys and names the file", () => {
    expect(() => parseFrontmatter("content/docs/a.mdx", "---\ntitle: A\nowenr: x\n---\n")).toThrow(/content\/docs\/a\.mdx: invalid frontmatter[\s\S]*owenr/);
  });
  it("validates dates", () => {
    expect(() => parseFrontmatter("a.mdx", "---\ntitle: A\nlastVerified: 2026-13\n---\n")).toThrow(/YYYY-MM-DD/);
  });
  it("reports YAML syntax errors", () => {
    expect(() => parseFrontmatter("a.mdx", "---\ntitle: [unclosed\n---\n")).toThrow(/not valid YAML/);
  });
});

describe("navigation", () => {
  it("orders pages from _meta.yaml with separators and rest", () => {
    const p = project({
      "docs/index.mdx": doc("Home"),
      "docs/b.mdx": doc("Bee"),
      "docs/c.mdx": doc("Sea"),
      "docs/a.mdx": doc("Ay"),
      "docs/_meta.yaml": "pages: [index, '---Group---', c, '...']",
    });
    const s = getSource(p);
    expect(s.nav.map((n) => ("title" in n ? n.title : ""))).toEqual(["Home", "Group", "Sea", "Ay", "Bee"]);
    expect(s.neighbours("/docs/c/")).toEqual({ previous: { title: "Home", url: "/docs/" }, next: { title: "Ay", url: "/docs/a/" } });
  });

  it("supports deeply nested folders", () => {
    const files: Record<string, string> = {};
    let dir = "docs";
    for (let i = 0; i < 6; i++) {
      dir += `/level-${i}`;
      files[`${dir}/index.mdx`] = doc(`Level ${i}`);
      files[`${dir}/page.mdx`] = doc(`Page ${i}`);
    }
    const s = getSource(project(files));
    expect(s.docs).toHaveLength(12);
    expect(s.getDoc(["level-0", "level-1", "level-2", "level-3", "level-4", "level-5", "page"])?.frontmatter.title).toBe("Page 5");
  });

  it("explains a _meta.yaml entry that does not exist", () => {
    const p = project({ "docs/a.mdx": doc("A"), "docs/_meta.yaml": "pages: [a, missing]" });
    expect(() => getSource(p)).toThrow(/_meta\.yaml: pages lists "missing"[\s\S]*Available: a/);
  });

  it("rejects file names that cannot be URLs", () => {
    expect(() => getSource(project({ "docs/My Page.mdx": doc("A") }))).toThrow(/not a valid URL segment/);
  });
});

describe("links and components", () => {
  it("fails the build on a broken relative link", async () => {
    const p = project({ "docs/a.mdx": doc("A", "[x](./nope.mdx)") });
    const s = getSource(p);
    await expect(compileMdx(s, s.docs[0]!)).rejects.toThrow(/content\/docs\/a\.mdx: broken link "\.\/nope\.mdx"/);
  });

  it("fails on a link to a missing heading", async () => {
    const p = project({ "docs/a.mdx": doc("A", "[x](./b.mdx#nope)"), "docs/b.mdx": doc("B", "## Real") });
    const s = getSource(p);
    await expect(compileMdx(s, s.getDoc(["a"])!)).rejects.toThrow(/has no heading with id "nope"/);
  });

  it("reports MDX syntax errors with the file and line", () => {
    const p = project({ "docs/a.mdx": doc("A", "Some text\n\n<Callout>\n") });
    expect(() => getSource(p)).toThrow(/content\/docs\/a\.mdx: MDX syntax error at line \d+/);
  });
});

describe("catalog", () => {
  it("builds inverse relations and documentation backlinks", () => {
    const s = getSource(
      project({
        "catalog/a.yaml": "id: a\ntype: service\nname: A\nrelations: [{ type: calls, target: b }]",
        "catalog/b.yaml": "id: b\ntype: service\nname: B",
        "docs/x.mdx": doc("X", "", "entities: [b]\n"),
      }),
    );
    const b = s.catalog.entities.get("b")!;
    expect(b.incoming[0]).toMatchObject({ source: "a", label: "called by" });
    expect(b.documentedIn[0]!.url).toBe("/docs/x/");
  });

  it("rejects relations to entities that do not exist", () => {
    const p = project({ "catalog/a.yaml": "id: a\ntype: service\nname: A\nrelations: [{ type: calls, target: ghost }]" });
    expect(() => getSource(p)).toThrow(/catalog\/a\.yaml: entity "a" relates to "ghost"/);
  });

  it("validates typed fields against the entity type", () => {
    const p = project({ "catalog/a.yaml": "id: a\ntype: service\nname: A\nfields: { tier: z }" });
    expect(() => getSource(p)).toThrow(/field "tier" must be one of a, b/);
    const q = project({ "catalog/a.yaml": "id: a\ntype: service\nname: A\nfields: { colour: blue }" });
    expect(() => getSource(q)).toThrow(/field "colour" is not defined for entity type "service"/);
  });

  it("rejects frontmatter references to unknown entities", () => {
    const p = project({ "docs/x.mdx": doc("X", "", "entities: [nope]\n") });
    expect(() => getSource(p)).toThrow(/frontmatter lists entity "nope"/);
  });
});

describe("data", () => {
  it("keeps missing CSV values as null instead of zero", () => {
    expect(parseCsv("a,b\n1,\n2,NA\n3,4.5")).toEqual([{ a: 1, b: null }, { a: 2, b: null }, { a: 3, b: 4.5 }]);
  });
});

describe("structure and search", () => {
  it("extracts a TOC with custom ids and code text", () => {
    const { toc, sections } = extractStructure("Intro\n\n## First [#one]\n\nText\n\n```ts\nconst cacheKey = 1\n```\n\n### Sub\n");
    expect(toc).toEqual([{ id: "one", text: "First", depth: 2 }, { id: "sub", text: "Sub", depth: 3 }]);
    expect(sections.find((s) => s.id === "one")!.text).toContain("cacheKey");
  });

  it("tokenizes identifiers, paths and camelCase", () => {
    const t = tokenize("GET /v1/products/{productId} catalog.cache_ttl CheckoutService");
    for (const x of ["/v1/products/{productid}", "products", "productid", "product", "id", "catalog.cache_ttl", "cache", "ttl", "checkoutservice", "checkout", "service"]) {
      expect(t).toContain(x);
    }
  });

  it("indexes documents, sections, entities and terms", () => {
    const s = getSource(
      project({
        "docs/a.mdx": doc("Alpha", "## Retry budget\n\nText"),
        "catalog/a.yaml": "id: svc-a\ntype: service\nname: Service A",
        "glossary.yaml": "- { id: ttl, term: TTL, definition: Time to live }",
      }),
    );
    const types = buildSearchRecords(s).map((r) => r.type).sort();
    expect(types).toEqual(["doc", "entity", "section", "term"]);
  });
});
