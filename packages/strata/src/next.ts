import type { NextConfig } from "next";

export interface StrataNextOptions {
  /**
   * Path prefix when the site is served from a sub-directory, e.g. "/handbook".
   * Defaults to the STRATA_BASE_PATH environment variable.
   */
  basePath?: string;
}

/**
 * Next.js configuration for a static Strata site. Produces a fully static
 * export (no server), directory-style URLs so that any static host serves
 * deep links, and no runtime image optimisation.
 */
export function withStrata(options: StrataNextOptions = {}, config: NextConfig = {}): NextConfig {
  const basePath = (options.basePath ?? process.env.STRATA_BASE_PATH ?? "").replace(/\/$/, "");
  if (basePath && !basePath.startsWith("/")) throw new Error(`basePath must start with "/" (received "${basePath}")`);
  return {
    ...config,
    output: "export",
    trailingSlash: true,
    basePath: basePath || undefined,
    images: { unoptimized: true },
    transpilePackages: ["@strata/framework", ...(config.transpilePackages ?? [])],
    env: { ...config.env, NEXT_PUBLIC_STRATA_BASE_PATH: basePath },
    poweredByHeader: false,
    reactStrictMode: true,
  };
}
