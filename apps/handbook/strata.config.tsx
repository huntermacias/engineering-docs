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
    catalog: {
      membershipRelation: "partOf",
      entityTypes: [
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
          ],
        },
        { id: "gateway", label: "Gateway", plural: "Gateways", icon: "network", diagramKind: "gateway", fields: [{ key: "tier", label: "Tier", kind: "enum", options: ["critical", "important", "supporting"] }, { key: "runtime", label: "Runtime", kind: "text" }] },
        { id: "worker", label: "Worker", plural: "Workers", icon: "workflow", diagramKind: "worker", fields: [{ key: "language", label: "Language", kind: "text" }, { key: "tier", label: "Tier", kind: "enum", options: ["critical", "important", "supporting"] }] },
        { id: "client", label: "Client", plural: "Clients", icon: "app", diagramKind: "client", fields: [{ key: "platform", label: "Platform", kind: "text" }] },
        { id: "api", label: "API", plural: "APIs", icon: "braces", inTopology: false, description: "A published interface with a versioned contract.", fields: [{ key: "protocol", label: "Protocol", kind: "text" }, { key: "baseUrl", label: "Base path", kind: "code" }, { key: "version", label: "Version", kind: "text" }] },
        { id: "database", label: "Database", plural: "Databases", icon: "database", diagramKind: "database", fields: [{ key: "engine", label: "Engine", kind: "text" }, { key: "tier", label: "Tier", kind: "enum", options: ["critical", "important", "supporting"] }] },
        { id: "cache", label: "Cache", plural: "Caches", icon: "zap", diagramKind: "cache", description: "A derived, disposable copy of data held closer to its readers.", fields: [{ key: "engine", label: "Engine", kind: "text" }, { key: "ttl", label: "Default TTL", kind: "text" }, { key: "keyPattern", label: "Key pattern", kind: "code" }, { key: "eviction", label: "Eviction", kind: "text" }] },
        { id: "topic", label: "Topic", plural: "Topics", icon: "radio", diagramKind: "topic", fields: [{ key: "broker", label: "Broker", kind: "text" }, { key: "partitions", label: "Partitions", kind: "number" }, { key: "retention", label: "Retention", kind: "text" }] },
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
      },
    },
  },
});
