import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { defineProject } from "../src/config";
import { getSource } from "../src/content/source";
import type { SiteConfigInput } from "../src/config/schema";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const config: SiteConfigInput = {
  name: "Test",
  asOf: "2026-12-17",
  catalog: {
    entityTypes: [
      { id: "service", label: "Service", plural: "Services", diagramKind: "service", fields: [{ key: "version", label: "Version", kind: "code" }] },
      { id: "database", label: "Database", plural: "Databases", diagramKind: "database" },
      { id: "experiment", label: "Experiment", plural: "Experiments", inTopology: false },
    ],
    relationTypes: {
      reads: { label: "reads", inverse: "read by", edge: "data" },
    },
  },
};

const svc = (version = "1.2") => `id: lists
type: service
name: Lists
owner: Core
fields: { version: "${version}" }
relations:
  - { type: reads, target: db, failure: { onFailure: degrade, behaviour: "Serves the cached list." } }
anatomy:
  stack: Java 21
  parts:
    - { id: service, kind: service, name: ListService, does: "Cache-aside read.", calls: [repo] }
    - { id: repo, kind: repository, name: ListRepository, does: "One query." }
claims:
  - id: coalesced
    text: "Concurrent misses cost one query per instance."
    about: [lists/service, db]
    revisions:
      - { until: 2026-12-12, text: "Concurrent misses cost one query.", because: "Three replicas made three queries." }
  - id: untested-one
    text: "Nobody checked this."
`;

const experiment = `id: burst
type: experiment
name: Burst
owner: Core
experiment:
  kind: concurrency
  status: concluded
  question: "How many queries?"
  hypothesis: "One per instance."
  why: "Flushes happen at peak."
  tests: ["claim:lists#coalesced", "claim:lists#failure:db"]
  variables: [{ id: replicas, label: Replicas }]
  measures: [{ id: db_queries, label: Queries, how: counter }]
`;

const run = (id: string, date: string, verdict: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: "strata-run",
    version: 1,
    experiment: "burst",
    id,
    date,
    by: "Core",
    environment: { kind: "local" },
    subject: { entity: "lists", version: "1.1" },
    conditions: { replicas: 1 },
    results: { db_queries: 1 },
    outcome: [{ claim: "claim:lists#coalesced", verdict }],
    synthetic: true,
    ...extra,
  });

function project(files: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "strata-exp-"));
  dirs.push(root);
  const all = { "catalog/lists.yaml": svc(), "catalog/db.yaml": "id: db\ntype: database\nname: DB\nowner: Core", "catalog/burst.yaml": experiment, ...files };
  for (const [rel, text] of Object.entries(all)) {
    const abs = path.join(root, "content", rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return getSource(defineProject({ root, config }));
}

describe("claims and evidence", () => {
  it("applies records dated before a revision to the old wording", () => {
    const s = project({
      "evidence/burst/a.json": run("a", "2026-12-08", "contradicts"),
      "evidence/burst/b.json": run("b", "2026-12-12", "supports", { subject: { entity: "lists", version: "1.2" } }),
    });
    const c = s.knowledge.claim("claim:lists#coalesced")!;
    expect(c.state).toBe("supported");
    expect(c.earlier).toHaveLength(1);
    expect(c.earlier[0]!.wording).toBe("Concurrent misses cost one query.");
    expect(c.current.map((r) => r.experiment?.run)).toEqual(["b"]);
    expect(c.versionDrift).toBeUndefined();
    expect(c.onlyLocal).toBe(true);
  });

  it("reports a contradiction of the current wording", () => {
    const s = project({ "evidence/burst/a.json": run("a", "2026-12-14", "contradicts") });
    expect(s.knowledge.claim("claim:lists#coalesced")!.state).toBe("contradicted");
  });

  it("flags evidence from a version other than the one running", () => {
    const s = project({ "evidence/burst/a.json": run("a", "2026-12-14", "supports") });
    expect(s.knowledge.claim("claim:lists#coalesced")!.versionDrift).toEqual({ tested: "1.1", running: "1.2" });
  });

  it("marks evidence older than the freshness window as aged", () => {
    const s = project({
      "catalog/lists.yaml": svc().replace("until: 2026-12-12", "until: 2026-01-01"),
      "evidence/burst/a.json": run("a", "2026-02-01", "supports", { subject: { entity: "lists", version: "1.2" } }),
    });
    expect(s.knowledge.claim("claim:lists#coalesced")!.aged).toBeGreaterThan(90);
  });

  it("lets a run contradict designed failure behaviour", () => {
    const s = project({
      "evidence/burst/a.json": run("a", "2026-12-14", "contradicts", { outcome: [{ claim: "claim:lists#failure:db", verdict: "contradicts", observedOnFailure: "fail" }] }),
    });
    const b = s.knowledge.behaviour(s.catalog.entities.get("lists")!.outgoing.find((r) => r.target === "db")!);
    expect(b.state).toBe("disputed");
    expect(Object.fromEntries(s.graph.impact("db").map((n) => [n.id, n.state])).lists).toBe("down");
  });

  it("keeps untested claims untested", () => {
    const s = project({});
    expect(s.knowledge.claims(s.catalog.entities.get("lists")!).find((c) => c.id === "untested-one")!.state).toBe("untested");
  });
});

describe("run validation", () => {
  it("rejects a run whose directory does not match its experiment", () => {
    expect(() => project({ "evidence/other/a.json": run("a", "2026-12-14", "supports") })).toThrow(/live in content\/evidence\/burst/);
  });
  it("rejects an outcome for a claim the experiment does not test", () => {
    expect(() => project({ "evidence/burst/a.json": run("a", "2026-12-14", "supports", { outcome: [{ claim: "claim:lists#untested-one", verdict: "supports" }] }) })).toThrow(/does not test/);
  });
  it("rejects results for a measure the experiment does not define", () => {
    expect(() => project({ "evidence/burst/a.json": run("a", "2026-12-14", "supports", { results: { p99: 3 } }) })).toThrow(/measure/);
  });
  it("rejects duplicate run ids", () => {
    expect(() => project({ "evidence/burst/a.json": run("a", "2026-12-14", "supports"), "evidence/burst/b.json": run("a", "2026-12-15", "supports") })).toThrow(/a/);
  });
  it("rejects an experiment that tests something other than a claim", () => {
    expect(() => project({ "catalog/burst.yaml": experiment.replace('"claim:lists#failure:db"', '"db"') })).toThrow(/not a claim/);
  });
});

describe("knowledge changes in impact", () => {
  it("reports a version bump that leaves supported claims resting on older evidence", async () => {
    const { exportModel } = await import("../src/model/export");
    const { diffModels } = await import("../src/model/diff");
    const runFile = { "evidence/burst/a.json": run("a", "2026-12-14", "supports") };
    const base = exportModel(project({ "catalog/lists.yaml": svc("1.1"), ...runFile }));
    const head = exportModel(project({ "catalog/lists.yaml": svc("1.2"), ...runFile }));
    const v = diffModels(base, head).find((c) => c.subject === "version")!;
    expect(v.severity).toBe("behaviour");
    expect(v.summary).toMatch(/coalesced/);
  });

  it("reports a new contradicting run as a change of claim state", async () => {
    const { exportModel } = await import("../src/model/export");
    const { diffModels } = await import("../src/model/diff");
    const a = run("a", "2026-12-14", "supports", { subject: { entity: "lists", version: "1.2" } });
    const base = exportModel(project({ "evidence/burst/a.json": a }));
    const head = exportModel(project({ "evidence/burst/a.json": a, "evidence/burst/b.json": run("b", "2026-12-15", "contradicts") }));
    const changes = diffModels(base, head).filter((c) => c.subject === "claim");
    expect(changes.find((c) => c.key === "coalesced:state")).toMatchObject({ before: "supported", after: "contradicted", severity: "behaviour" });
    expect(changes.some((c) => c.key === "coalesced:run:burst/b")).toBe(true);
  });
});

describe("strata record", () => {
  it("reads a k6 summary into the experiment's measures", async () => {
    const { fromK6 } = await import("../src/cli/experiment");
    const r = fromK6({ metrics: { http_reqs: { count: 100 }, http_req_duration: { med: 509.84, "p(95)": 548.7 }, http_req_failed: { passes: 2, fails: 98 } } });
    expect(r.results).toEqual({ requests: 100, p50_ms: 509.8, p95_ms: 548.7, errors: 2 });
  });
});
