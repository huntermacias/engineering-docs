#!/usr/bin/env node
/**
 * Minimal static file server for verifying exported sites exactly as an
 * ordinary static host would serve them. No dependencies, no rewrites beyond
 * directory index resolution.
 *
 *   node scripts/serve-static.mjs <dir> [--port 4173] [--base /handbook]
 */
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const args = process.argv.slice(2);
const dir = resolve(args.find((a) => !a.startsWith("--")) ?? "out");
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const port = Number(flag("port", process.env.PORT ?? 4173));
const base = (flag("base", process.env.STRATA_BASE_PATH ?? "") || "").replace(/\/$/, "");

const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain",
  ".ico": "image/x-icon", ".csv": "text/csv", ".webp": "image/webp",
};

function tryFile(p) {
  try {
    const s = statSync(p);
    if (s.isFile()) return p;
    if (s.isDirectory()) {
      const index = join(p, "index.html");
      if (statSync(index, { throwIfNoEntry: false })?.isFile()) return index;
    }
  } catch {}
  return null;
}

createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (base) {
    if (!path.startsWith(base)) {
      res.writeHead(404).end("Not under base path");
      return;
    }
    path = path.slice(base.length) || "/";
  }
  const target = normalize(join(dir, path));
  if (!target.startsWith(dir)) {
    res.writeHead(403).end();
    return;
  }
  const file = tryFile(target) ?? tryFile(`${target}.html`);
  if (!file) {
    const notFound = tryFile(join(dir, "404.html"));
    res.writeHead(404, { "content-type": types[".html"] });
    if (notFound) createReadStream(notFound).pipe(res);
    else res.end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Serving ${dir} at http://localhost:${port}${base}/`));
