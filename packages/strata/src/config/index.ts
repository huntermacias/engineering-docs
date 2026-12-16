import type { ComponentType } from "react";
import { siteConfigSchema, type SiteConfig, type SiteConfigInput } from "./schema";
import { formatZodIssues } from "../content/errors";

export * from "./schema";

/** A component an adopting project registers for use in MDX. */
export type RegisteredComponent = ComponentType<any>;

export interface StrataProject {
  config: SiteConfig;
  /** Absolute project root. Content paths are resolved from here. */
  root: string;
  /** Custom MDX components registered by the consuming project. */
  components: Record<string, RegisteredComponent>;
}

export interface DefineProjectInput {
  config: SiteConfigInput;
  root?: string;
  components?: Record<string, RegisteredComponent>;
}

/**
 * Validates the consuming project's configuration once, at module load.
 * A malformed config fails the build with a readable list of issues.
 */
export function defineProject(input: DefineProjectInput): StrataProject {
  const parsed = siteConfigSchema.safeParse(input.config);
  if (!parsed.success) {
    throw new Error(
      `Invalid strata.config: \n${formatZodIssues(parsed.error.issues)}\n\nSee docs/authoring/configuration.md for the full contract.`,
    );
  }
  return {
    config: parsed.data,
    root: input.root ?? process.cwd(),
    components: input.components ?? {},
  };
}

/** Client-safe subset of the configuration, passed into client components. */
export interface PublicSiteConfig {
  name: string;
  description: string;
  logo?: SiteConfig["logo"];
  links: SiteConfig["links"];
  features: SiteConfig["features"];
  basePath: string;
}

export function toPublicConfig(config: SiteConfig): PublicSiteConfig {
  return {
    name: config.name,
    description: config.description,
    logo: config.logo,
    links: config.links,
    features: config.features,
    basePath: process.env.NEXT_PUBLIC_STRATA_BASE_PATH ?? "",
  };
}
