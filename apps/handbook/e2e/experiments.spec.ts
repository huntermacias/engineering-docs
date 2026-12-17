import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test("steps through a request and shows the data at each step", async ({ page, external }) => {
  await page.goto("/catalog/endpoint/list-categories/lifecycle/");
  await page.getByRole("button", { name: /Cold cache/ }).click();
  await expect(page).toHaveURL(/situation=cold/);
  const steps = page.getByRole("listbox", { name: /Steps for Cold cache/ });
  await steps.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
  const inspector = page.getByRole("article");
  await expect(inspector).toContainText("SELECT the whole table");
  await expect(inspector).toContainText("ORDER BY sort_order");
  await page.keyboard.press("End");
  await expect(inspector).toContainText("HTTP/1.1 200 OK");
  await expect(page).toHaveURL(/step=9/);
  void external;
});

test("marks predicted steps and links load situations to their experiment", async ({ page, external }) => {
  await page.goto("/catalog/endpoint/list-categories/lifecycle/?situation=cache-down&step=3");
  await expect(page.getByRole("article")).toContainText("Predicted from reading the code");
  await page.getByRole("button", { name: /100 concurrent misses/ }).click();
  await expect(page.getByRole("main")).toContainText("It is investigated in");
  await page.getByRole("listbox").focus();
  await page.keyboard.press("Home");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("article")).toContainText("Synthetic record");
  void external;
});

test("compares two situations and names where they split", async ({ page, external }) => {
  await page.goto("/catalog/endpoint/list-categories/lifecycle/?situation=warm");
  await page.getByRole("button", { name: "Compare two situations" }).click();
  await page.getByRole("button", { name: /Database down/ }).click();
  await expect(page.getByRole("main")).toContainText("The paths split at GET categories::all");
  await expect(page).toHaveURL(/compare=db-down/);
  void external;
});

test("the stampede model responds to the strategy and stays labelled as a model", async ({ page, external }) => {
  await page.goto("/catalog/experiment/category-stampede/");
  const model = page.locator("#model");
  await expect(model).toContainText("Illustrative, not evidence");
  await expect(model).toContainText("100 database queries for 100 requests");
  await model.getByLabel("Strategy", { exact: true }).selectOption("single-flight");
  await expect(model).toContainText("1 database query for 100 requests");
  await model.getByLabel("Instances", { exact: true }).fill("3");
  await expect(model).toContainText("3 database queries for 100 requests on 3 instances");
  void external;
});

test("a link to a run opens its record", async ({ page, external }) => {
  await page.goto("/catalog/experiment/category-stampede/#run-2026-12-12-staging-replicas");
  const run = page.locator("#run-2026-12-12-staging-replicas");
  await expect(run).toHaveAttribute("open", "");
  await expect(run).toContainText("one per replica");
  void external;
});

test("claims show their history where they are written", async ({ page, external }) => {
  await page.goto("/catalog/service/taxonomy-service/#claims");
  const claim = page.locator("#claim-coalesced-misses");
  await expect(claim).toContainText("reworded");
  await expect(claim).toContainText("Last supported on version 2026.12.2; 2026.12.3 runs now");
  void external;
});

test("knowledge health answers its questions with reasons", async ({ page, external }) => {
  await page.goto("/health/");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "What do we know is wrong?" })).toBeVisible();
  await expect(main.locator("section", { has: page.getByRole("heading", { name: "What did a change make uncertain?" }) })).toContainText("2026.12.3 runs now");
  await expect(main.locator("section", { has: page.getByRole("heading", { name: "What should we investigate next?" }) })).toContainText("Which refresh strategy");
  void external;
});

const pages = ["/catalog/endpoint/list-categories/lifecycle/?situation=cache-down&step=3", "/catalog/experiment/category-stampede/", "/experiments/", "/catalog/service/taxonomy-service/", "/catalog/cache/catalog-cache/"];
for (const theme of ["light", "dark"] as const) {
  for (const [label, width] of [["desktop", 1440], ["phone", 390]] as const) {
    for (const path of pages) {
      test(`is accessible on ${label} in ${theme} mode: ${path}`, async ({ page, external }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("strata-theme", t), theme);
        await page.goto(path);
        await page.waitForTimeout(500);
        const results = await new AxeBuilder({ page }).analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.data?.contrastRatio ?? ""}`).slice(0, 4).join(", ")}`)).toEqual([]);
        const width2 = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width2, "no horizontal overflow").toBeLessThanOrEqual(width);
        void external;
      });
    }
  }
}
