import { expect, test } from "./fixtures";

const page_ = "/docs/architecture/caching/cache-expiration/";

test("renders a document with several interactive components", async ({ page, external }) => {
  await page.goto(page_);
  await expect(page.locator("[data-component=topology] .react-flow__node")).toHaveCount(7);
  await expect(page.locator("[data-component=journey]")).toBeVisible();
  await expect(page.locator("[data-component=chart] svg").first()).toBeVisible();
  await expect(page.locator("[data-component=simulator]")).toContainText("invariant checks passed", { timeout: 15_000 });
  void external;
});

test("request journey drives the linked topology", async ({ page, external }) => {
  await page.goto(page_);
  const journey = page.locator("[data-component=journey]");
  await journey.getByRole("button", { name: "Next step" }).click();
  await journey.getByRole("button", { name: "Next step" }).click();
  await expect(journey).toContainText("3 / 9");
  await expect(page.locator("[data-component=topology]")).toContainText("3. GetProduct");
  await journey.getByRole("tab", { name: "Cache miss" }).click();
  await expect(journey).toContainText("1 / 12");
  void external;
});

test("topology supports selection and a text view", async ({ page, external }) => {
  await page.goto(page_);
  const topo = page.locator("[data-component=topology]");
  await topo.locator(".react-flow__node", { hasText: "Catalog Service" }).click();
  await expect(topo.getByRole("complementary", { name: "Catalog Service details" })).toContainText("Depends on");
  await topo.getByRole("button", { name: "List" }).click();
  await expect(topo.getByRole("table")).toContainText("Catalog Database");
  void external;
});

test("simulation reproduces results for the same seed and compares configurations", async ({ page, external }) => {
  await page.goto(page_);
  const sim = page.locator("[data-component=simulator]");
  await expect(sim).toContainText("invariant checks passed", { timeout: 15_000 });
  const summary = async () => (await sim.locator("dl").first().innerText()).replace(/\s+/g, " ");
  const first = await summary();
  await sim.getByLabel("Random seed").fill("7");
  await expect.poll(summary, { timeout: 15_000 }).not.toEqual(first);
  await sim.getByLabel("Random seed").fill("42");
  await expect.poll(summary, { timeout: 15_000 }).toEqual(first);

  await sim.getByRole("button", { name: "Compare" }).click();
  await sim.getByRole("switch", { name: "Request coalescing" }).click();
  await expect(sim).toContainText("was 584", { timeout: 15_000 });
  await expect(sim.getByText("Variant: cache state of the hottest keys")).toBeVisible();
  void external;
});

test("rejects unsafe simulation parameters with an explanation", async ({ page, external }) => {
  await page.goto(page_);
  const sim = page.locator("[data-component=simulator]");
  await expect(sim).toContainText("invariant checks passed", { timeout: 15_000 });
  await sim.getByLabel("Duration", { exact: true }).fill("900");
  await sim.getByLabel("Request rate", { exact: true }).fill("5000");
  await expect(sim.getByRole("alert")).toContainText("limit is 1,500,000");
  void external;
});

test("exports a scenario that the documentation accepts", async ({ page, external }) => {
  await page.goto(page_);
  const sim = page.locator("[data-component=simulator]");
  const download = page.waitForEvent("download");
  await sim.getByRole("button", { name: "Scenario", exact: true }).click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray();
  const scenario = JSON.parse(Buffer.concat(text).toString());
  expect(scenario.model).toBe("cache-expiration");
  const { cacheScenarioSchema } = await import("../../../packages/strata/src/sim/models/cache");
  expect(cacheScenarioSchema.safeParse(scenario).success).toBe(true);
  void external;
});
