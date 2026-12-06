// Renders the briefing's pictures (public/email/*.svg) to PNG at twice their size, for the email: most
// mail apps don't show SVG. Run after changing one of the SVGs: node scripts/email-art.mjs
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Playwright is the machine's own (as in check-pages.mjs), not a dependency of the app.
const { chromium } = createRequire(import.meta.url)("playwright");
const dir = join(import.meta.dirname, "../public/email");
const browser = await chromium.launch();
for (const name of ["mark", "top-item", "chart"]) {
  const svg = await readFile(join(dir, `${name}.svg`), "utf8");
  const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/);
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 2 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.locator("svg").screenshot({ path: join(dir, `${name}.png`), omitBackground: true });
  await page.close();
}
await browser.close();
console.log("wrote public/email/mark.png, top-item.png, chart.png");
