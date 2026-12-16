#!/usr/bin/env node
// Captures screenshots of a running site for visual review.
// node scripts/shoot.mjs <outDir> <theme:dark|light> <width> <path> [path...]
import { chromium } from "@playwright/test";

const [outDir, theme = "dark", width = "1440", ...paths] = process.argv.slice(2);
const base = process.env.BASE_URL ?? "http://localhost:4173";
const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({ viewport: { width: Number(width), height: 900 }, deviceScaleFactor: 1, colorScheme: theme });
await context.addInitScript((t) => localStorage.setItem("strata-theme", t), theme);
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
for (const p of paths) {
  const [path, action] = p.split("@");
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  if (action === "full") {
    await page.screenshot({ path: `${outDir}/${theme}-${width}-${path.replace(/\W+/g, "_")}-full.png`, fullPage: true });
  } else {
    if (action?.startsWith("scroll=")) {
      await page.evaluate((y) => window.scrollTo(0, Number(y)), action.slice(7));
      await page.waitForTimeout(400);
    }
    if (action?.startsWith("sel=")) {
      const el = page.locator(action.slice(4)).first();
      await el.scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      await el.screenshot({ path: `${outDir}/${theme}-${width}-${path.replace(/\W+/g, "_")}-${action.slice(4).replace(/\W+/g, "_")}.png` });
      continue;
    }
    await page.screenshot({ path: `${outDir}/${theme}-${width}-${path.replace(/\W+/g, "_")}${action ? "-" + action.replace(/\W+/g, "_") : ""}.png` });
  }
}
if (errors.length) console.log("ERRORS:\n" + errors.join("\n"));
await browser.close();
