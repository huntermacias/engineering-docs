import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test("discovers a document through search", async ({ page, external }) => {
  await page.goto("/");
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "Search" });
  await expect(input).toBeFocused();
  await input.fill("stampede");
  const first = page.getByRole("option").first();
  await expect(first).toBeVisible();
  await expect(page.getByRole("listbox")).toContainText("Runbook: catalog cache stampede");
  await input.fill("/v1/products");
  await expect(page.getByRole("listbox")).toContainText("Get a product");
  await expect(page.getByRole("option").first()).toContainText("Get a productEndpoint");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/catalog\/endpoint\/get-product\//);
  void external;
});

test("finds catalog entities and glossary terms by identifier", async ({ page, external }) => {
  await page.goto("/docs/");
  await page.getByRole("button", { name: /^Search/ }).first().click();
  const input = page.getByRole("combobox", { name: "Search" });
  await input.fill("catalog-cache");
  await expect(page.getByRole("option").first()).toContainText("Catalog Cache");
  await input.fill("thundering herd");
  await expect(page.getByRole("listbox")).toContainText("Cache stampede");
  void external;
});

test("navigates a nested hierarchy with breadcrumbs and pager", async ({ page, external }) => {
  await page.goto("/docs/operations/runbooks/catalog-cache-stampede/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Runbook: catalog cache stampede");
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs).toContainText("Operations");
  await expect(crumbs).toContainText("Runbooks");
  const current = page.getByRole("navigation", { name: "Documentation" }).locator('[aria-current="page"]');
  await expect(current).toHaveText("Catalog cache stampede");
  await page.getByRole("navigation", { name: "Pagination" }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Runbook: catalog cache stampede");
  void external;
});

test("serves deep links directly from the static host", async ({ page, external }) => {
  const res = await page.goto("/catalog/service/catalog-service/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Catalog Service");
  const missing = await page.goto("/docs/does-not-exist/");
  expect(missing?.status()).toBe(404);
  void external;
});

test("follows relationships between catalog entities and documents", async ({ page, external }) => {
  await page.goto("/catalog/service/catalog-service/");
  await page.getByRole("link", { name: /Catalog Cache/ }).first().click();
  await expect(page).toHaveURL(/\/catalog\/cache\/catalog-cache\//);
  await page.getByRole("main").getByRole("link", { name: "Catalog cache expiration" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Catalog cache expiration");
  void external;
});

test("switches themes consistently and remembers the choice", async ({ page, external }) => {
  await page.goto("/docs/");
  await page.getByRole("radio", { name: "Light theme" }).first().click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  const light = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.getByRole("radio", { name: "Dark theme" }).first().click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(light).not.toEqual(dark);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  void external;
});

for (const path of ["/", "/docs/", "/docs/architecture/caching/cache-expiration/", "/catalog/", "/glossary/"]) {
  test(`has no serious accessibility violations: ${path}`, async ({ page, external }) => {
    await page.goto(path);
    await page.waitForTimeout(500);
    const results = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
    void external;
  });
}

test("is usable on a phone", async ({ page, external }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs/architecture/caching/cache-expiration/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
  void external;
});
