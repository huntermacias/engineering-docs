import { test as base, expect } from "@playwright/test";

/**
 * Every test runs offline: any request that leaves localhost fails the test.
 * This proves the deployed site needs no CDN, font service or telemetry.
 */
export const test = base.extend<{ external: string[] }>({
  external: async ({ page }, use) => {
    const external: string[] = [];
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "localhost" || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
      external.push(url.href);
      return route.abort();
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await use(external);
    expect(external, "requests left localhost").toEqual([]);
    expect(errors, "uncaught page errors").toEqual([]);
  },
});
export { expect };
