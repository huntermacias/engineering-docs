import type { SiteConfig } from "../config/schema";
import type { Catalog, Entity } from "./catalog";
import type { ClaimStatus } from "./evidence";
import type { Knowledge } from "./knowledge";

/**
 * Knowledge health as answers to questions, not a score. Every item says why
 * it is listed, in words a reader can check: what the evidence says, what
 * would be affected if the claim were wrong, and what to do next. Ordering
 * uses the same facts: contradiction before drift before silence, then reach
 * (capabilities, then endpoints), then tier.
 */

export interface Reach {
  endpoints: { id: string; name: string; url: string }[];
  capabilities: { id: string; name: string; url: string }[];
  tier: string;
}

export interface ClaimFinding {
  claim: ClaimStatus;
  owner: { id: string; name: string; url: string };
  url: string;
  reach: Reach;
  /** Why it is listed, one short sentence each. */
  why: string[];
  next: string;
  /** A command that starts the next step, when there is one. */
  command?: string;
  weight: number;
}

export interface InvestigationFinding {
  question: string;
  experiment?: { id: string; name: string; url: string; status: string };
  raisedBy?: { name: string; url: string };
  why: string[];
  weight: number;
}

export interface KnowledgeQuestions {
  totals: { claims: number; supported: number; contradicted: number; untested: number; inconclusive: number; drifted: number; failureClaims: number; failureChecked: number };
  contradicted: ClaimFinding[];
  invalidated: ClaimFinding[];
  assumptions: ClaimFinding[];
  investigate: InvestigationFinding[];
}

const TIER_RANK: Record<string, number> = { critical: 3, important: 2, supporting: 1 };

export function reachOf(catalog: Catalog, config: SiteConfig, entity: Entity, about: string[] = []): Reach {
  const capRel = config.catalog.capabilityRelation;
  const endpoints = new Map<string, Entity>();
  const add = (e: Entity | undefined) => e?.interface && endpoints.set(e.id, e);
  if (entity.interface) add(entity);
  for (const r of entity.incoming) if (r.type === "servedBy") add(catalog.entities.get(r.source));
  // Keys a claim is about back endpoints of their own.
  for (const ref of about) {
    const [owner, sub] = ref.split("/");
    const key = sub ? catalog.entities.get(owner!)?.keys.find((k) => k.id === sub) : undefined;
    for (const b of key?.backs ?? []) add(catalog.entities.get(b));
  }
  const caps = new Map<string, Entity>();
  for (const ep of endpoints.values()) for (const r of ep.outgoing) if (r.type === capRel) caps.set(r.target, catalog.entities.get(r.target)!);
  const tier = (entity.fields.tier as string | undefined) ?? [...endpoints.values()].map((ep) => catalog.entities.get(ep.outgoing.find((r) => r.type === "servedBy")?.target ?? "")?.fields.tier as string | undefined).find(Boolean) ?? "supporting";
  const brief = (e: Entity) => ({ id: e.id, name: e.interface?.method ? `${e.interface.method} ${e.interface.path}` : e.name, url: e.url });
  return { endpoints: [...endpoints.values()].map(brief), capabilities: [...caps.values()].map(brief), tier };
}

function reachWords(r: Reach) {
  if (!r.endpoints.length && !r.capabilities.length) return "Nothing customer-facing depends on it directly.";
  const caps = r.capabilities.map((c) => c.name);
  return `If wrong, it affects ${r.endpoints.length} endpoint${r.endpoints.length === 1 ? "" : "s"}${caps.length ? ` and ${caps.join(", ")}` : ""} (${r.tier} tier).`;
}

const weightOf = (r: Reach) => r.capabilities.length * 10 + r.endpoints.length * 3 + (TIER_RANK[r.tier] ?? 1);

export function knowledgeQuestions(catalog: Catalog, config: SiteConfig, k: Knowledge): KnowledgeQuestions {
  const findings: ClaimFinding[] = [];
  let failureClaims = 0;
  let failureChecked = 0;
  for (const e of catalog.entities.values()) {
    for (const c of e.claims) {
      const st = k.claim(`claim:${e.id}#${c.id}`)!;
      const reach = reachOf(catalog, config, e, c.about);
      findings.push({ claim: st, owner: { id: e.id, name: e.name, url: e.url }, url: `${e.url}#claim-${c.id}`, reach, why: [], next: "", weight: weightOf(reach) });
    }
    if (!["service", "gateway", "worker"].includes(e.typeConfig.diagramKind ?? "")) continue;
    for (const r of e.outgoing) {
      if (!r.failure || r.failure.onFailure === "unknown") continue;
      failureClaims++;
      const b = k.behaviour(r);
      if (b.state === "verified" || b.state === "observed") {
        failureChecked++;
        continue;
      }
      const st = k.claim(`claim:${e.id}#failure:${r.target}`);
      if (!st) continue;
      const reach = reachOf(catalog, config, e);
      // A failure claim's state follows the behaviour evidence, which also counts injection tests.
      const state = b.state === "disputed" ? "contradicted" : st.state;
      findings.push({ claim: { ...st, state }, owner: { id: e.id, name: e.name, url: e.url }, url: `${e.url}#claim-failure-${r.target}`, reach, why: [], next: "", weight: weightOf(reach) });
    }
  }

  const experimentsFor = (ref: string) => [...catalog.entities.values()].filter((x) => x.experiment?.tests.includes(ref));

  const contradicted = findings
    .filter((f) => f.claim.state === "contradicted")
    .map((f) => ({
      ...f,
      why: [f.claim.headline, reachWords(f.reach)],
      next: "Fix the behaviour or rewrite the claim to match what was seen, then record a run that supports the new wording.",
    }))
    .sort((a, b) => b.weight - a.weight);

  const invalidated = findings
    .filter((f) => f.claim.state === "supported" && (f.claim.versionDrift || f.claim.aged))
    .map((f) => ({
      ...f,
      why: [
        f.claim.versionDrift ? `Last supported on ${f.claim.versionDrift.tested}; ${f.claim.versionDrift.running} runs now.` : `Newest supporting evidence is ${f.claim.aged} days old.`,
        ...(f.claim.onlyLocal ? ["All of its evidence comes from local or CI runs."] : []),
        reachWords(f.reach),
      ],
      next: f.claim.latest?.experiment
        ? `Repeat “${f.claim.latest.experiment.name}” on ${f.claim.versionDrift?.running ?? "the running version"} and record the run.`
        : "Check it against the running version and record what you saw.",
    }))
    .sort((a, b) => b.weight - a.weight);

  const assumptions = findings
    .filter((f) => f.claim.state === "untested" || f.claim.state === "inconclusive")
    .map((f) => {
      const planned = experimentsFor(f.claim.ref).filter((x) => x.experiment!.status !== "concluded");
      return {
        ...f,
        why: [f.claim.state === "untested" ? (f.claim.earlier.length ? "Reworded after earlier evidence; nobody has checked the new wording." : "Nobody has checked it.") : "Checked, but the result did not settle it.", reachWords(f.reach)],
        next: planned.length ? `Run the planned experiment “${planned[0]!.name}”.` : "Write an experiment that could prove it wrong:",
        command: planned.length ? undefined : `strata new experiment ${f.owner.id}-${f.claim.id.replace(/^failure:/, "")} --tests ${f.claim.ref}`,
      };
    })
    .sort((a, b) => b.weight - a.weight);

  const weightByRef = new Map(findings.map((f) => [f.claim.ref, f]));
  const investigate: InvestigationFinding[] = [];
  for (const x of catalog.entities.values()) {
    if (!x.experiment) continue;
    if (x.experiment.status !== "concluded") {
      const tested = x.experiment.tests.map((ref) => weightByRef.get(ref) ?? (k.claim(ref) ? { claim: k.claim(ref)!, weight: 0, reach: undefined } : undefined)).filter((f) => !!f);
      const top = [...tested].sort((a, b) => b.weight - a.weight)[0];
      const why: string[] = [];
      for (const f of tested) why.push(`Tests a claim that is ${f.claim.state === "untested" ? "unchecked" : f.claim.state}: “${f.claim.text.length > 110 ? `${f.claim.text.slice(0, 108)}…` : f.claim.text}”`);
      if (top?.reach) why.push(reachWords(top.reach));
      investigate.push({ question: x.experiment.question, experiment: { id: x.id, name: x.name, url: x.url, status: x.experiment.status }, why, weight: (top?.weight ?? 0) + (tested.some((f) => f.claim.state === "untested" || f.claim.state === "contradicted") ? 5 : 0) });
    } else {
      for (const u of x.experiment.followUps) {
        if (u.experiment) continue;
        const parent = x.experiment.tests.map((ref) => weightByRef.get(ref)).filter((f) => !!f).sort((a, b) => b.weight - a.weight)[0];
        investigate.push({ question: u.question, raisedBy: { name: x.name, url: `${x.url}#next` }, why: ["Raised by a concluded experiment; no experiment answers it yet.", ...(parent ? [reachWords(parent.reach)] : [])], weight: (parent?.weight ?? 0) - 1 });
      }
    }
  }
  investigate.sort((a, b) => b.weight - a.weight);

  const declared = findings.filter((f) => !f.claim.id.startsWith("failure:"));
  return {
    totals: {
      claims: declared.length,
      supported: declared.filter((f) => f.claim.state === "supported").length,
      contradicted: declared.filter((f) => f.claim.state === "contradicted").length,
      untested: declared.filter((f) => f.claim.state === "untested").length,
      inconclusive: declared.filter((f) => f.claim.state === "inconclusive").length,
      drifted: declared.filter((f) => f.claim.state === "supported" && (f.claim.versionDrift || f.claim.aged)).length,
      failureClaims,
      failureChecked,
    },
    contradicted,
    invalidated,
    assumptions,
    investigate,
  };
}
