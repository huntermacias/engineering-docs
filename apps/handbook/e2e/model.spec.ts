import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test("traces a response field back to the table it comes from", async ({ page, external }) => {
  await page.goto("/catalog/endpoint/get-product/#interface");
  const bench = page.locator('[data-component="workbench"]');
  await bench.getByRole("button", { name: '"amountMinor"' }).click();
  const trace = page.locator('[data-component="trace"]');
  await expect(trace).toContainText("response.price.amountMinor");
  await expect(trace).toContainText("price_rules");
  await expect(page).toHaveURL(/field=price\.amountMinor/);
  await page.keyboard.press("Escape");
  await expect(trace).toHaveCount(0);
  void external;
});

test("switching the situation changes the response and the path", async ({ page, external }) => {
  await page.goto("/catalog/endpoint/get-product/#interface");
  const bench = page.locator('[data-component="workbench"]');
  await bench.getByRole("radio", { name: /Pricing unavailable/i }).click();
  await expect(page).toHaveURL(/scenario=pricing-degraded/);
  await expect(bench).toContainText("why null?");
  await bench.getByRole("textbox", { name: /productId/ }).fill("nope");
  await expect(bench).toContainText("400");
  void external;
});

test("shows what breaks when a component fails", async ({ page, external }) => {
  await page.goto("/impact/?failed=payments-adapter");
  const main = page.getByRole("main");
  await expect(main).toContainText("If Payments Adapter fails");
  await expect(main.getByRole("list", { name: "Capabilities" })).toContainText(/Checkout/);
  await page.getByRole("radio", { name: /Catalog Cache/ }).click();
  await expect(page).toHaveURL(/failed=catalog-cache/);
  await expect(main).toContainText("If Catalog Cache fails");
  await expect(main.getByTestId("impact-verdict")).toHaveText(/^Product discovery degrades\./);
  void external;
});

test("predicts with observed behaviour when a check contradicts the design", async ({ page, external }) => {
  await page.goto("/impact/?failed=inventory-service");
  const main = page.getByRole("main");
  // Designed to degrade, but the drill saw cart-service fail, so cart management goes down.
  await expect(main.getByTestId("impact-verdict")).toHaveText(/^Cart management and Checkout go down\./);
  const step = main.locator("#step-cart-service");
  await expect(step).toContainText("Disputed");
  await expect(step).toContainText("Designed to degrade; a drill on 2026-11-19 saw it fail.");
  await step.hover();
  await expect(main.getByRole("img", { name: /How a failure of Inventory Service spreads/ })).toBeVisible();
  void external;
});

test("lists knowledge gaps with a file, line and fix", async ({ page, external }) => {
  await page.goto("/health/");
  await expect(page.getByRole("heading", { name: "Knowledge health" })).toBeVisible();
  await page.getByRole("combobox", { name: /Team/ }).selectOption({ label: "Checkout" });
  await expect(page).toHaveURL(/team=Checkout/);
  await expect(page.getByRole("main")).toContainText("void path");
  await expect(page.getByRole("main")).toContainText("checkout-service.yaml:");
  void external;
});

test("search finds fields, error codes and alerts", async ({ page, external }) => {
  await page.goto("/");
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "Search" });
  await input.fill("amountMinor");
  await expect(page.getByRole("option").first()).toContainText("price.amountMinor");
  await input.fill("PAYMENT_PROVIDER_UNAVAILABLE");
  await expect(page.getByRole("option").first()).toContainText("PAYMENT_PROVIDER_UNAVAILABLE");
  await input.fill("hit ratio");
  await expect(page.getByRole("listbox")).toContainText(/hit ratio/i);
  void external;
});

test("dossier lenses answer from one page", async ({ page, external }) => {
  await page.goto("/catalog/service/catalog-service/");
  for (const name of ["Overview", "Dependencies", "If it fails", "Operate", "Develop", "Verify", "Maturity"]) {
    await expect(page.getByRole("navigation", { name: /On this page|Lenses/ }).getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
  void external;
});

for (const path of ["/catalog/endpoint/get-product/", "/catalog/service/checkout-service/", "/impact/", "/health/", "/catalog/error/payment-provider-unavailable/"]) {
  test(`has no serious accessibility violations: ${path}`, async ({ page, external }) => {
    await page.goto(path);
    await page.waitForTimeout(500);
    const results = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
    void external;
  });
}

// On a phone, in both themes, with contrast checked.
for (const theme of ["light", "dark"] as const) {
  for (const path of ["/impact/?failed=inventory-service", "/health/", "/catalog/endpoint/get-product/", "/catalog/service/catalog-service/"]) {
    test(`is accessible on a phone in ${theme} mode: ${path}`, async ({ page, external }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript((t) => localStorage.setItem("strata-theme", t), theme);
      await page.goto(path);
      await page.waitForTimeout(500);
      const results = await new AxeBuilder({ page }).analyze();
      const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
      void external;
    });
  }
}
