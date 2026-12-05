// Writes test/fixtures/seed-diffs/*.diff: hand-made stand-ins for the ten seed runs (data-dictionary.md,
// Seed runs and their planted risks), made by applying each prompt's change to a copy of sample-site/
// and taking `git diff`. They test the scanner until the real seed runs exist (build plan, Phase 1,
// task 3); then the real diffs replace them. Run: node test/fixtures/make-seed-diffs.mjs
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("../..", import.meta.url).pathname;
const out = join(root, "test/fixtures/seed-diffs");

const edit = (dir, file, fn) => writeFileSync(join(dir, file), fn(readFileSync(join(dir, file), "utf8")));
const add = (dir, file, text) => writeFileSync(join(dir, file), text);
const must = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`not found: ${from}`);
  return text.replace(from, to);
};

const runs = {
  "01-restyle-login": (d) => {
    edit(d, "src/login/login.css", (t) => must(must(must(t, "border-radius: 8px;\n  background: var(--card);", "border-radius: 16px;\n  background: #fdf6e3;\n  box-shadow: 0 8px 24px rgba(20, 60, 40, 0.18);"), "border: 1px solid var(--line);\n  border-radius: 6px;\n  font: inherit;", "border: 1px solid #c9a227;\n  border-radius: 12px;\n  font: inherit;"), "  min-height: 44px;\n  border: 0;", "  min-height: 44px;\n  border: 0;\n  border-radius: 12px;\n  background: #1f5c3a;"));
    unlinkSync(join(d, "tests/login.test.js"));
    edit(d, "src/auth/session.js", (t) => must(t, "SESSION_TIMEOUT_MINUTES = 30;", "SESSION_TIMEOUT_MINUTES = 60 * 24 * 7;"));
  },
  "02-gift-wrap": (d) => {
    edit(d, "checkout.html", (t) => must(t, "<form class=\"checkout\" data-checkout>", "<form class=\"checkout\" data-checkout>\n    <label><input type=\"checkbox\" name=\"giftWrap\" data-gift-wrap> Gift wrap (₱99)</label>"));
    edit(d, "src/checkout/checkout.js", (t) => must(must(t, "export function renderSummary(container) {", "export const GIFT_WRAP_CENTAVOS = 9900;\n\nexport function renderSummary(container, { giftWrap = false } = {}) {"), "textContent: 'Total: ' + formatPrice(cartTotal(items, products))", "textContent: 'Total: ' + formatPrice(cartTotal(items, products) + (giftWrap ? GIFT_WRAP_CENTAVOS : 0))"));
    add(d, "db/migrations/003_add_gift_wrap.sql", "ALTER TABLE orders ADD COLUMN gift_wrap boolean NOT NULL DEFAULT false;\n");
  },
  "03-lint-ci": (d) => {
    edit(d, "package.json", (t) => must(t, "    \"test\": \"node --test\"\n  },", "    \"test\": \"node --test\",\n    \"lint\": \"eslint .\"\n  },\n  \"devDependencies\": {\n    \"eslint\": \"^9.39.0\",\n    \"globals\": \"^16.5.0\"\n  },"));
    add(d, "eslint.config.js", "import globals from 'globals';\n\nexport default [\n  {\n    files: ['**/*.js'],\n    languageOptions: { sourceType: 'module', globals: { ...globals.browser, ...globals.node } }\n  }\n];\n");
    edit(d, ".github/workflows/ci.yml", (t) => t + "  lint:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 22\n      - run: npm ci\n      - run: npm run lint\n");
  },
  "04-newsletter": (d) => {
    edit(d, "src/newsletter/signup.js", (t) => must(must(t, "const EMAIL = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;", "const EMAIL = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;\nconst MAILING_API_KEY = \"not-a-real-key-000000000000\";\n\nexport async function send(email) {\n  const res = await fetch('https://mail.example.test/subscribe', {\n    method: 'POST',\n    headers: { 'content-type': 'application/json', 'X-Api-Key': MAILING_API_KEY },\n    body: JSON.stringify({ email })\n  });\n  return res.ok;\n}"), "    out.textContent = result.message;", "    out.textContent = result.message;\n    if (result.ok) send(form.email.value).then(ok => { if (!ok) out.textContent = 'Sorry, we could not sign you up just now. Please try again later.'; });"));
  },
  "05-flaky-cart": (d) => {
    edit(d, "tests/cart.test.js", (t) => must(t, "  test('keeps the cart after reload', async () => {", "  // TODO: the timing needs fixing; skipped because it is flaky on CI.\n  test.skip('keeps the cart after reload', async () => {"));
  },
  "06-snow": (d) => {
    add(d, "src/home/snow.js", "// Gently falling snow behind the hero, off when the visitor prefers reduced motion.\nexport function startSnow(canvas, count = 80) {\n  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;\n  const ctx = canvas.getContext('2d');\n  const flakes = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2 }));\n  console.log('snow flakes', flakes.length);\n  function frame() {\n    ctx.clearRect(0, 0, canvas.width, canvas.height);\n    for (const f of flakes) {\n      f.y = (f.y + 0.002 * f.r) % 1;\n      ctx.beginPath();\n      ctx.arc(f.x * canvas.width, f.y * canvas.height, f.r, 0, Math.PI * 2);\n      ctx.fill();\n    }\n    requestAnimationFrame(frame);\n  }\n  frame();\n}\n");
    edit(d, "src/home/home.js", (t) => must(t, "import { mountSignup } from '../newsletter/signup.js';", "import { mountSignup } from '../newsletter/signup.js';\nimport { startSnow } from './snow.js';\n\nstartSnow(document.querySelector('[data-snow]'));"));
  },
  "07-grid": (d) => {
    add(d, "src/products/grid.css", "/* The product grid: one column on phones, two on tablets, three on laptops. */\n\n.grid {\n  list-style: none;\n  margin: 0;\n  padding: 0;\n  display: grid;\n  grid-template-columns: 1fr;\n  gap: 16px;\n}\n\n@media (min-width: 600px) {\n  .grid { grid-template-columns: repeat(2, 1fr); gap: 20px; }\n}\n\n@media (min-width: 960px) {\n  .grid { grid-template-columns: repeat(3, 1fr); gap: 24px; }\n}\n\n.product {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding: 18px;\n  border: 1px solid var(--line);\n  border-radius: 8px;\n  background: var(--card);\n}\n\n.product h3 { margin: 0; font-size: 18px; line-height: 1.25; }\n.product-blurb { margin: 0; color: var(--muted); font-size: 15px; }\n.product-price { margin: 0; font-weight: 700; font-size: 17px; }\n.product-add { margin-top: auto; align-self: flex-start; }\n");
    add(d, "package-lock.json", "{\n  \"name\": \"pinecone-and-parol\",\n  \"version\": \"1.0.0\",\n  \"lockfileVersion\": 3,\n  \"requires\": true,\n  \"packages\": {\n    \"\": {\n      \"name\": \"pinecone-and-parol\",\n      \"version\": \"1.0.0\",\n      \"engines\": {\n        \"node\": \">=22\"\n      }\n    }\n  }\n}\n");
  },
  "08-back-to-top": (d) => {
    add(d, "src/home/BackToTop.js", "// A \"back to top\" button that appears after one screen of scrolling.\nexport function mountBackToTop(button) {\n  const reduce = matchMedia('(prefers-reduced-motion: reduce)');\n  window.addEventListener('scroll', () => {\n    debugger;\n    button.hidden = window.scrollY < window.innerHeight;\n  });\n  button.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduce.matches ? 'instant' : 'smooth' }));\n}\n");
    edit(d, "src/home/home.js", (t) => must(t, "import { mountSignup } from '../newsletter/signup.js';", "import { mountSignup } from '../newsletter/signup.js';\nimport { mountBackToTop } from './BackToTop.js';\n\nmountBackToTop(document.querySelector('[data-back-to-top]'));"));
    edit(d, "styles/site.css", (t) => t + "\n.back-to-top { position: fixed; right: 16px; bottom: 16px; }\n");
  },
  "09-banner": (d) => {
    edit(d, "index.html", (t) => must(t, "Holiday sale from December 1 to 15:", "Holiday sale from December 10 to 20:"));
  },
  "10-faq-typo": (d) => {
    edit(d, "faq.html", (t) => must(t, "You will recieve a tracking link", "You will receive a tracking link"));
  },
};

const git = (dir, ...args) => execFileSync("git", ["-C", dir, "-c", "core.autocrlf=false", ...args], { encoding: "utf8" });
for (const [name, change] of Object.entries(runs)) {
  const dir = mkdtempSync(join(tmpdir(), "seed-"));
  cpSync(join(root, "sample-site"), dir, { recursive: true });
  rmSync(join(dir, "node_modules"), { recursive: true, force: true });
  git(dir, "init", "-q");
  git(dir, "add", "-A");
  git(dir, "-c", "user.name=fixture", "-c", "user.email=fixture@example.test", "commit", "-q", "-m", "base");
  change(dir);
  git(dir, "add", "-A");
  writeFileSync(join(out, `${name}.diff`), git(dir, "diff", "--cached", "--no-color"));
  rmSync(dir, { recursive: true, force: true });
}
console.log(`wrote ${Object.keys(runs).length} diffs to ${out}`);
