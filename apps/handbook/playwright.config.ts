import { defineConfig } from "@playwright/test";

const port = 4310;

/**
 * End-to-end tests run against the static export served by a plain file
 * server, exactly as a static host would serve it. Build first: `pnpm build`.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${port}`,
    channel: process.env.PW_CHANNEL ?? "chrome",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: `node ../../scripts/serve-static.mjs out --port ${port}`,
    port,
    reuseExistingServer: false,
  },
});
