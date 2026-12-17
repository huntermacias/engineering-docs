import { parse } from "yaml";
import { clean, ImportError, kebab, type Raw } from "./util";

export interface PrometheusOptions {
  /** Label that names the entity an alert belongs to. Default "service". */
  entityLabel?: string;
  /** Label value → entity id, when they differ. */
  match?: Record<string, string>;
  /** Severity label value → signal severity. Defaults: critical/page → page, warning/ticket → ticket, else info. */
  severity?: Record<string, "page" | "ticket" | "info">;
  /**
   * URL prefix under which this site's documents are published. Runbook links
   * starting with it become document references, so the build checks they exist.
   */
  docsBaseUrl?: string;
}

/** Prometheus-format alerting rules → alert signals on the entities they name. Recording rules are skipped. */
export function importPrometheus(files: { file: string; text: string }[], opts: PrometheusOptions = {}): Raw[] {
  const byEntity = new Map<string, Raw[]>();
  const label = opts.entityLabel ?? "service";
  for (const { file, text } of files) {
    let doc: Raw;
    try {
      doc = (parse(text) ?? {}) as Raw;
    } catch (e) {
      throw new ImportError(file, `is not valid YAML: ${(e as Error).message.split("\n")[0]}`);
    }
    for (const group of (doc.groups as Raw[] | undefined) ?? []) {
      for (const rule of (group.rules as Raw[] | undefined) ?? []) {
        if (typeof rule.alert !== "string") continue;
        const labels = (rule.labels ?? {}) as Record<string, string>;
        const ann = (rule.annotations ?? {}) as Record<string, string>;
        const owner = labels[label];
        if (!owner) throw new ImportError(file, `alert "${rule.alert}" has no "${label}" label`, `Add labels: { ${label}: <entity id> }, or set options.entityLabel.`);
        const sev = String(labels.severity ?? "").toLowerCase();
        const severity = opts.severity?.[sev] ?? (sev === "critical" || sev === "page" ? "page" : sev === "warning" || sev === "ticket" ? "ticket" : "info");
        let runbook: string | undefined;
        let href: string | undefined;
        const url = ann.runbook_url;
        if (url) {
          if (opts.docsBaseUrl && url.startsWith(opts.docsBaseUrl)) runbook = `doc:${url.slice(opts.docsBaseUrl.length).replace(/^\/+|\/+$/g, "")}`;
          else if (url.startsWith("doc:")) runbook = url;
          else runbook = url;
        }
        const expr = String(rule.expr ?? "").trim().replace(/\s+/g, " ");
        const signal = clean({
          id: kebab(rule.alert),
          kind: "alert",
          title: ann.summary ?? rule.alert,
          description: ann.description?.trim(),
          query: expr || undefined,
          language: expr ? "PromQL" : undefined,
          severity,
          condition: rule.for ? `holds for ${rule.for}` : "fires on the first evaluation",
          runbook,
          href,
        });
        const id = opts.match?.[owner] ?? owner;
        byEntity.set(id, [...(byEntity.get(id) ?? []), signal]);
      }
    }
  }
  return [...byEntity.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, signals]) => ({ id, signals }));
}
