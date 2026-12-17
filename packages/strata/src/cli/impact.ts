import type { StrataProject } from "../config";

export async function impactCommand(_project: StrataProject, _args: string[]): Promise<number> {
  console.error("strata impact is not implemented yet.");
  return 1;
}
