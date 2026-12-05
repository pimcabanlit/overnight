// Opens every page of the built app (`npm run build` first) in Chromium at 375px and 1280px, with
// reduced motion off and on, fails on a console error or a sideways scroll, and saves screenshots.
// Usage: npm run build && node scripts/check-pages.mjs --shots <dir>
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { createRequire } from "node:module";

// Playwright isn't a dependency of this repo: it comes from the machine (cloud sessions have it).
const { chromium } = createRequire(import.meta.url)("playwright");

const dist = new URL("../dist/", import.meta.url).pathname;
const shotsAt = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff" };
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'";

// The API the pages read, mocked from scripts/fixtures (written from a real review against the fakes by
// `WRITE_SENT_FIXTURES=1 node --test test/sent.test.mts`): the live workspace has run 1's calls, the
// demo has none yet.
const fixture = async (name) => JSON.parse(await readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const sentRun = await fixture("sent-run.json");
const sentMorning = await fixture("sent-morning.json");
function api(url, res) {
  const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const workspace = url.searchParams.get("workspace") ?? "demo";
  if (url.pathname === "/api/sent") return json(200, workspace === "live" ? sentMorning : { calls: [] });
  const m = url.pathname.match(/^\/api\/runs\/([^/]+)\/sent$/);
  if (m && workspace === "live" && m[1] === sentRun.run.id) return json(200, sentRun);
  return json(404, { error: "not_found" });
}

// Serves dist/ like netlify.toml does: files first, then index.html for every other path, with its CSP.
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/")) return api(url, res);
  const path = decodeURIComponent(url.pathname);
  let file = join(dist, path);
  let body;
  try {
    body = await readFile(file);
  } catch {
    file = join(dist, "index.html");
    body = await readFile(file);
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "content-security-policy": csp });
  res.end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const pages = [["home", "/"], ["morning", "/demo"], ["run", "/demo/runs/00000000-0000-0000-0000-000000000000"], ["live", "/live"], ["trends", "/trends"], ["sent", "/sent"], ["sent-live", "/sent?workspace=live"], ["sent-run", `/runs/${sentRun.run.id}/sent?workspace=live`], ["sent-missing", "/runs/00000000-0000-0000-0000-000000000000/sent"], ["missing", "/nope"]];
const browser = await chromium.launch();
const problems = [];
if (shotsAt) await mkdir(shotsAt, { recursive: true });
for (const width of [375, 1280]) {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion, deviceScaleFactor: 1 });
    let current = "";
    // The browser logs a 404 it fetched as a console error; on the page that tests the "no such run" state, that one is expected.
    page.on("console", (m) => m.type() === "error" && !(current === "sent-missing" && /status of 404/.test(m.text())) && problems.push(`${width} ${reducedMotion}: ${m.text()}`));
    page.on("pageerror", (e) => problems.push(`${width} ${reducedMotion}: ${e.message}`));
    for (const [name, path] of pages) {
      current = name;
      await page.goto(base + path, { waitUntil: "networkidle" });
      const h1 = await page.locator("h1").count();
      if (h1 !== 1) problems.push(`${name} at ${width}: ${h1} h1`);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (wide) problems.push(`${name} at ${width}: sideways scroll`);
      if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `${name}-${width}.png`), fullPage: true });
    }
    await page.goto(base + "/demo");
    await page.getByRole("button", { name: "How it works" }).click();
    await page.getByRole("dialog").waitFor();
    if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `how-it-works-${width}.png`) });
    await page.close();
  }
}
await browser.close();
server.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${pages.length} pages and the drawer at 375px and 1280px, reduced motion off and on: no console errors, one h1 each, no sideways scroll`);
