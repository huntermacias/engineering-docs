import { defineProject } from "@strata/framework/config";

/**
 * Halden is a fictional commerce platform. Every name, metric and identifier
 * in this handbook is synthetic and exists only to demonstrate Strata.
 */
export default defineProject({
  config: {
    name: "Halden Handbook",
    description: "Engineering handbook for the Halden commerce platform, a fictional system used to demonstrate Strata.",
    theme: { accent: "oklch(0.64 0.14 250)", defaultMode: "dark" },
    links: [],
    editUrl: "https://github.com/huntermacias/engineering-docs/blob/main/apps/handbook",
    verifyAfterDays: 120,
    // The handbook is a fixed demonstration, so it is judged as of one day rather than the build date.
    asOf: "2026-12-17",
    evidenceMaxAgeDays: 14,
    // Engineering artifacts Strata reads with `strata import`. All of them are synthetic, under sources/.
    imports: [
      { id: "storefront-api", importer: "openapi", path: "sources/openapi/storefront-api.yaml", options: { system: "storefront-api", servedByTag: { catalog: "catalog-service", cart: "cart-service", checkout: "checkout-service", taxonomy: "taxonomy-service" } } },
      { id: "catalog-db-schema", importer: "postgres", path: "sources/migrations/catalog-db", options: { database: "catalog-db" } },
      { id: "orders-db-schema", importer: "postgres", path: "sources/migrations/orders-db", options: { database: "orders-db" } },
      { id: "inventory-db-schema", importer: "postgres", path: "sources/migrations/inventory-db", options: { database: "inventory-db" } },
      { id: "taxonomy-db-schema", importer: "postgres", path: "sources/migrations/taxonomy-db", options: { database: "taxonomy-db" } },
      { id: "alert-rules", importer: "prometheus", path: "sources/alerts", options: { entityLabel: "component", docsBaseUrl: "https://handbook.halden.example/docs/" } },
      { id: "ci-tests", importer: "junit", path: ["sources/tests/ci/latest.xml", "sources/tests/ci/history"], options: { runs: "every-change" } },
      { id: "nightly-tests", importer: "junit", path: ["sources/tests/nightly/latest.xml", "sources/tests/nightly/history"], options: { runs: "nightly" } },
      { id: "release-tests", importer: "junit", path: ["sources/tests/release/latest.xml", "sources/tests/release/history"], options: { runs: "pre-release" } },
      {
        id: "owners",
        importer: "codeowners",
        path: "sources/CODEOWNERS",
        options: {
          teams: { "@halden/edge-traffic": "Edge & Traffic" },
          entities: {
            "edge-gateway": "services/edge-gateway", "catalog-service": "services/catalog-service", "pricing-service": "services/pricing-service",
            "cart-service": "services/cart-service", "checkout-service": "services/checkout-service", "payments-adapter": "services/payments-adapter",
            "inventory-service": "services/inventory-service", "order-worker": "services/order-worker", "web-storefront": "apps/web-storefront",
            "taxonomy-service": "services/taxonomy-service", "taxonomy-db": "db/taxonomy", "catalog-db": "db/catalog", "orders-db": "db/orders", "inventory-db": "db/inventory",
            "catalog-cache": "infra/catalog-cache", "session-store": "infra/session-store",
            "inventory-updates": "streams/inventory-updates", "order-events": "streams/order-events",
          },
        },
      },
    ],
    assessment: {
      criteria: [
        { id: "operability", label: "Operability", description: "Can someone who did not build it detect, diagnose and recover from problems?", levels: ["No signals", "Dashboards exist", "Alerts with runbooks", "Alerts, runbooks and practised recovery"] },
        { id: "resilience", label: "Resilience", description: "Are dependency failures bounded, and is the degraded behaviour designed and tested?", levels: ["Unknown behaviour", "Timeouts set", "Designed degradation", "Degradation tested regularly"] },
        { id: "verification", label: "Verification", description: "Do tests cover the behaviour that matters, including failure scenarios, and gate releases?", levels: ["Ad hoc", "Unit tests", "Contract and integration tests gate release", "Failure and load scenarios tested"] },
        { id: "performance", label: "Performance", description: "Are latency and capacity characteristics known, budgeted and measured?", levels: ["Unknown", "Measured", "Budgeted and alerting", "Load-tested against budget before release"] },
        { id: "security", label: "Security", description: "Is sensitive data classified and access controlled?", levels: ["Unreviewed", "Data classified", "Access reviewed", "Reviewed and continuously checked"] },
        { id: "knowledge", label: "Knowledge", description: "Could a new engineer understand, change and operate it from Strata alone?", levels: ["Tribal", "Basic docs", "Structured and linked", "Structured, linked, traced and verified"] },
      ],
    },
    catalog: {
      membershipRelation: "partOf",
      entityTypes: [
        { id: "capability", label: "Capability", plural: "Capabilities", icon: "target", inTopology: false, description: "Something the business does for customers. Capabilities are served by endpoints, which are served by services." },
        { id: "system", label: "System", plural: "Systems", icon: "layers", inTopology: false, description: "A product boundary made of services and data stores that are operated together." },
        {
          id: "service",
          label: "Service",
          plural: "Services",
          icon: "server",
          diagramKind: "service",
          description: "A deployable application that owns behaviour and, usually, data.",
          fields: [
            { key: "language", label: "Language", kind: "text" },
            { key: "runtime", label: "Runtime", kind: "text" },
            { key: "tier", label: "Tier", kind: "enum", options: ["critical", "important", "supporting"] },
            { key: "repository", label: "Repository", kind: "code" },
            { key: "oncall", label: "On-call rotation", kind: "code" },
            { key: "version", label: "Running version", kind: "code" },
          ],
        },
        { id: "gateway", label: "Gateway", plural: "Gateways", icon: "network", diagramKind: "gateway", fields: [{ key: "tier", label: "Tier", kind: "enum", options: ["critical", "important", "supporting"] }, { key: "runtime", label: "Runtime", kind: "text" }] },
        { id: "worker", label: "Worker", plural: "Workers", icon: "workflow", diagramKind: "worker", fields: [{ key: "language", label: "Language", kind: "text" }, { key: "tier", label: "Tier", kind: "enum", options: ["critical", "important", "supporting"] }] },
        { id: "client", label: "Client", plural: "Clients", icon: "app", diagramKind: "client", fields: [{ key: "platform", label: "Platform", kind: "text" }] },
        { id: "api", label: "API", plural: "APIs", icon: "braces", inTopology: false, description: "A published interface with a versioned contract.", fields: [{ key: "protocol", label: "Protocol", kind: "text" }, { key: "baseUrl", label: "Base path", kind: "code" }, { key: "version", label: "Version", kind: "text" }] },
        { id: "endpoint", label: "Endpoint", plural: "Endpoints", icon: "route", inTopology: false, description: "One operation of a published API, with its parameters, rules, scenarios and the origin of every response field." },
        { id: "table", label: "Table", plural: "Tables", icon: "table", inTopology: false, description: "A table in one of Halden's databases, with its columns and everything that reads them." },
        { id: "error", label: "Error", plural: "Errors", icon: "octagon", inTopology: false, description: "A stable error code callers can see: what it means, what causes it and how to handle it." },
        { id: "database", label: "Database", plural: "Databases", icon: "database", diagramKind: "database", fields: [{ key: "engine", label: "Engine", kind: "text" }, { key: "tier", label: "Tier", kind: "enum", options: ["critical", "important", "supporting"] }] },
        { id: "cache", label: "Cache", plural: "Caches", icon: "zap", diagramKind: "cache", description: "A derived, disposable copy of data held closer to its readers.", fields: [{ key: "engine", label: "Engine", kind: "text" }, { key: "ttl", label: "Default TTL", kind: "text" }, { key: "keyPattern", label: "Key pattern", kind: "code" }, { key: "eviction", label: "Eviction", kind: "text" }] },
        { id: "topic", label: "Topic", plural: "Topics", icon: "radio", diagramKind: "topic", fields: [{ key: "broker", label: "Broker", kind: "text" }, { key: "partitions", label: "Partitions", kind: "number" }, { key: "retention", label: "Retention", kind: "text" }] },
        {
          id: "experiment",
          label: "Experiment",
          plural: "Experiments",
          icon: "flask",
          inTopology: false,
          description: "A question about how the system behaves, the hypothesis being tested, how to reproduce it, and every recorded run.",
        },
        { id: "external", label: "External dependency", plural: "External dependencies", icon: "cloud", diagramKind: "external", description: "A third-party service outside Halden's control. All providers here are fictional.", fields: [{ key: "sla", label: "Contracted availability", kind: "text" }, { key: "support", label: "Support channel", kind: "text" }] },
      ],
      relationTypes: {
        partOf: { label: "part of", inverse: "contains" },
        calls: { label: "calls", inverse: "called by", edge: "sync" },
        readsFrom: { label: "reads from", inverse: "read by", edge: "data" },
        writesTo: { label: "writes to", inverse: "written by", edge: "data" },
        caches: { label: "caches", inverse: "cached by", edge: "data" },
        publishesTo: { label: "publishes to", inverse: "receives messages from", edge: "async" },
        consumes: { label: "consumes", inverse: "consumed by", edge: "async" },
        exposes: { label: "exposes", inverse: "exposed by" },
        servedBy: { label: "served by", inverse: "serves", edge: "sync" },
        routedThrough: { label: "routed through", inverse: "routes", edge: "sync" },
        supports: { label: "supports", inverse: "supported by" },
        storedIn: { label: "stored in", inverse: "stores" },
        raisedBy: { label: "raised by", inverse: "raises" },
      },
    },
  },
});
