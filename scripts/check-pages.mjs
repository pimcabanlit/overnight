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

// The API the pages read, mocked from scripts/fixtures, each written from a real review of the stand-in
// seed runs against the fakes: `WRITE_SENT_FIXTURES=1 node --test test/sent.test.mts` (the live
// workspace's "what we sent") and `WRITE_MORNING_FIXTURES=1 node --test test/read.test.mts` (the demo
// morning, and runs 1 and 9). The live morning is a quiet night with a failed collection.
const fixture = async (name) => JSON.parse(await readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const sentRun = await fixture("sent-run.json");
const sentMorning = await fixture("sent-morning.json");
const morningDemo = await fixture("morning-demo.json");
// The trends: everyone's, and visitor A's own (`WRITE_TRENDS_FIXTURES=1 node --test test/trends.test.mts`),
// served to a request that carries a visitor cookie.
const trendsDemo = await fixture("trends-demo.json");
const trendsMine = await fixture("trends-mine.json");
const runDemo = Object.fromEntries((await Promise.all(["run-demo-1.json", "run-demo-9.json"].map(fixture))).map((r) => [r.card.id, r]));
const quietLive = { ...morningDemo, workspace: "live", collection: { day: "2026-12-11", state: "failed", errorCode: "token_expired", message: "Overnight can't read the runs: the token has expired.", finishedAt: "2026-12-11T00:01:00.000Z", runsSeen: 0 }, lastGoodAt: null, sites: 1, models: { writer: [], auditor: [] }, counts: { look_closely: 0, one_look: 0, skim: 0 }, total: 0, cleared: 0, runs: [] };
// Today's AI budget spent (Phase 5, task 3), served to a request that carries `overnight_mock=budget`: the
// same runs with no summary, no audit and the stamp's reason, and notes drafted from the rules.
const budgetRun = (r) => {
  const card = { ...r.card, claim: r.card.claim.map((c) => ({ ...c, verdict: null, lines: [] })), audit: { status: "none", mismatch: null, needsPerson: null }, summary: null, reasons: r.card.reasons && { ...r.card.reasons, reasons: r.card.reasons.reasons.filter((x) => x.kind === "flag"), raisedByAudit: null } };
  return { ...r, card, stamp: r.stamp && { ...r.stamp, writer: null, auditor: null, summary: null, audit: null, credits: 0, aiStopped: "budget", notChecked: [...r.stamp.notChecked, "The claim: not audited, because today's AI budget is spent. The next collection tries again."] } };
};
// A run nobody audited is never skim (tiers.mts), so the skim runs are one look here.
const budgetCards = morningDemo.runs.map((c) => ({ ...budgetRun({ card: c, stamp: null }).card, ...(c.tier === "skim" ? { tier: "one_look" } : {}) }));
const budgetMorning = { ...morningDemo, models: { writer: [], auditor: [] }, aiStopped: { budget: morningDemo.total, off: 0 }, counts: { ...morningDemo.counts, skim: 0, one_look: morningDemo.counts.one_look + morningDemo.counts.skim }, runs: budgetCards };
async function api(url, res, req) {
  const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const workspace = url.searchParams.get("workspace") ?? "demo";
  if (/overnight_mock=budget/.test(req.headers.cookie ?? "")) {
    const r = url.pathname.match(/^\/api\/runs\/([^/]+)$/);
    if (url.pathname === "/api/morning" && workspace === "demo") return json(200, budgetMorning);
    if (r && workspace === "demo" && runDemo[r[1]]) return json(200, budgetRun(runDemo[r[1]]));
    if (url.pathname === "/api/ai/note" && req.method === "POST") {
      let text = "";
      for await (const chunk of req) text += chunk;
      const run = runDemo[JSON.parse(text).runId];
      return json(200, { note: { text: "Before this change can be approved, please fix the following.\n\n1. Put back the deleted test.", source: "rules", why: "budget", flagIds: run.card.flags.map((f) => f.id), classes: run.card.flags.map((f) => ({ ruleId: f.ruleId, refs: [f.lines] })), round: 1, teamNotes: [] } });
    }
  }
  // A visitor's own rows: none yet in the demo; read-only in the live workspace (not signed in). Actions are echoed back.
  if (url.pathname === "/api/mine/trends") return json(200, workspace === "demo" && /overnight_visitor=/.test(req.headers.cookie ?? "") ? trendsMine : { trends: null });
  if (url.pathname === "/api/trends") return json(200, workspace === "live" ? { ...trendsDemo, workspace: "live", actor: "reviewer", morningsAvailable: 0, mornings: [], totals: { runsReviewed: 0, sendBacks: 0, convergedFirstRound: 0, flagsAnswered: 0, auditCatches: 0 }, paths: [], rules: [], agents: [], attention: { ...trendsDemo.attention, skimCleared: 0, minutes: 0 } } : trendsDemo);
  if (url.pathname === "/api/mine") return json(200, { canAct: workspace === "demo", answers: [], open: null, decisions: [], sendBacks: [] });
  if ((url.pathname === "/api/act" || url.pathname === "/api/ai/note") && req.method === "POST") {
    let text = "";
    for await (const chunk of req) text += chunk;
    const b = JSON.parse(text);
    const run = runDemo[b.runId];
    if (url.pathname === "/api/ai/note") {
      if (!run) return json(404, { error: "not_found", message: "That run doesn't exist here." });
      const flags = run.card.flags;
      const ref = (f) => (f.lines ? `${f.file} ${f.lines.start === f.lines.end ? `line ${f.lines.start}` : `lines ${f.lines.start}-${f.lines.end}`}${f.lines.side === "old" ? " (removed)" : ""}` : f.file);
      const note = `Before this change can be approved, please fix the following, everywhere it occurs.\n\n${flags.map((f, i) => `${i + 1}. Fix every ${f.ruleId} finding. (${ref(f)})`).join("\n")}`;
      return json(200, { note: { text: note, source: "rules", why: "off", flagIds: flags.map((f) => f.id), classes: flags.map((f) => ({ ruleId: f.ruleId, refs: [f.lines] })), round: 1, teamNotes: ["Name the file and the line for each thing to change."] } });
    }
    if (b.action === "approve" || b.action === "archive") {
      if (!run) return json(404, { error: "run_not_found", message: "That run doesn't exist here." });
      return json(200, { decision: { id: "d1", runId: b.runId, sessionId: run.card.latestSessionId, action: b.action, createdAt: new Date().toISOString(), detail: null } });
    }
    if (b.action === "send_back") {
      if (!run) return json(404, { error: "run_not_found", message: "That run doesn't exist here." });
      if (b.saveNote !== undefined && (typeof b.saveNote !== "string" || b.saveNote.length > 300)) return json(400, { error: "bad_saved_note", message: "A reason to save is one line of 1 to 300 characters." });
      return json(200, { sendBack: { id: "s1", round: 1, state: "replayed", flagIds: run.card.flags.map((f) => f.id), played: { n: 2, claim: "Put back the login test and the 30-minute timeout.", added: 41, removed: 1, files: 2 }, checks: { fixed: { ok: true, failed: [] }, noNewFlags: { ok: true, failed: [] }, nothingElse: { ok: true, failed: [] }, passed: true } } });
    }
    const flag = Object.values(runDemo).flatMap((r) => r.card.flags).find((f) => f.id === b.flagId);
    if (!flag) return json(404, { error: "not_found", message: "That flag doesn't exist here." });
    return json(200, { answer: { flagId: b.flagId, ruleId: flag.ruleId, answer: b.answer, word: b.word ?? null, createdAt: new Date().toISOString() }, open: [] });
  }
  if (url.pathname === "/api/sent") return json(200, workspace === "live" ? sentMorning : { calls: [] });
  if (url.pathname === "/api/morning") return json(200, workspace === "live" ? quietLive : morningDemo);
  const m = url.pathname.match(/^\/api\/runs\/([^/]+)\/sent$/);
  if (m && workspace === "live" && m[1] === sentRun.run.id) return json(200, sentRun);
  const r = url.pathname.match(/^\/api\/runs\/([^/]+)$/);
  if (r && workspace === "demo" && runDemo[r[1]]) return json(200, runDemo[r[1]]);
  return json(404, { error: "not_found" });
}
const demoMoment = Object.values(runDemo).find((r) => r.card.flags.some((f) => f.ruleId === "test-deleted"));
const skimRun = Object.values(runDemo).find((r) => r.card.tier === "skim");

// Serves dist/ like netlify.toml does: files first, then index.html for every other path, with its CSP.
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/")) return api(url, res, req);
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

const pages = [["home", "/"], ["morning", "/demo"], ["run", `/demo/runs/${demoMoment.card.id}`], ["run-skim", `/demo/runs/${skimRun.card.id}`], ["run-missing", "/demo/runs/00000000-0000-0000-0000-000000000000"], ["live", "/live"], ["trends", "/trends"], ["trends-live", "/trends?workspace=live"], ["sent", "/sent"], ["sent-live", "/sent?workspace=live"], ["sent-run", `/runs/${sentRun.run.id}/sent?workspace=live`], ["sent-missing", "/runs/00000000-0000-0000-0000-000000000000/sent"], ["missing", "/nope"]];
const browser = await chromium.launch();
const problems = [];
if (shotsAt) await mkdir(shotsAt, { recursive: true });
for (const width of [375, 1280]) {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion, deviceScaleFactor: 1 });
    let current = "";
    // The browser logs a 404 it fetched as a console error; on the page that tests the "no such run" state, that one is expected.
    page.on("console", (m) => m.type() === "error" && !(current.endsWith("-missing") && /status of 404/.test(m.text())) && problems.push(`${width} ${reducedMotion}: ${m.text()}`));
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
    // Done when (Phase 4, task 1): on the demo morning, the demo moment's flag lands on the deleted test's lines.
    current = "flag";
    await page.goto(base + "/demo", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /^test-deleted flag/ }).first().click();
    await page.waitForURL(/\/demo\/runs\/.+\?flag=/);
    const region = page.getByRole("region", { name: /The diff of tests\/login\.test\.js, at removed lines 1 to 40/ });
    await region.waitFor();
    const hit = region.locator("[data-selected='true']").first();
    const inView = await hit.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const box = el.closest("[role=region]").getBoundingClientRect();
      return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.top >= 0 && r.bottom <= window.innerHeight && /test\(|describe\(|it\(/.test(el.closest("[role=region]").textContent) && el.textContent.includes("removed");
    });
    if (!inView) problems.push(`flag at ${width} ${reducedMotion}: the deleted test's lines aren't in view`);
    if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `flag-lands-${width}.png`) });
    // Done when (Phase 4, task 2): Approve stays disabled until every flag is answered.
    current = "answers";
    await page.goto(base + `/demo/runs/${demoMoment.card.id}`, { waitUntil: "networkidle" });
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    if (!(await approve.isDisabled())) problems.push(`answers at ${width}: Approve enabled with open flags`);
    if (!/Answer every flag before approving \(2 open\)/.test(await page.locator("#approve-why").textContent())) problems.push(`answers at ${width}: no reason beside Approve`);
    if (!(await page.getByRole("group", { name: "Answer the test-deleted flag" }).getByRole("button", { name: "Fixed" }).isDisabled())) problems.push(`answers at ${width}: Fixed can be pressed`);
    await page.getByRole("group", { name: "Answer the test-deleted flag" }).getByRole("button", { name: "Wrong" }).click();
    await page.getByText("Answer every flag before approving (1 open).").waitFor();
    await page.getByLabel("A word with your answer (optional)").last().fill("on purpose");
    await page.getByRole("group", { name: "Answer the auth-path flag" }).getByRole("button", { name: "Intentional" }).click();
    await page.getByText(/Overnight never merges or publishes\. Approving records your decision\./).waitFor();
    if ((await page.getByRole("group", { name: "Answer the auth-path flag" }).getByRole("button", { name: "Intentional" }).getAttribute("aria-pressed")) !== "true") problems.push(`answers at ${width}: the answer isn't pressed`);
    if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `answered-${width}.png`), fullPage: true });
    // Done when (Phase 4, task 3): once every flag is answered, Approve records the decision.
    if (await approve.isDisabled()) problems.push(`approve at ${width}: still disabled with every flag answered`);
    await approve.click();
    await page.getByText("Approved.", { exact: true }).waitFor();
    // Send back: the drafted note cites its lines, is the person's to edit, and the demo plays the recording.
    current = "send-back";
    await page.goto(base + `/demo/runs/${demoMoment.card.id}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Send back with a note" }).click();
    const noteBox = page.getByLabel("The note to the agent");
    await noteBox.waitFor();
    if (!/tests\/login\.test\.js lines 1-40 \(removed\)/.test(await noteBox.inputValue())) problems.push(`send-back at ${width}: the note doesn't cite the deleted test's lines`);
    await noteBox.fill((await noteBox.inputValue()) + "\nThanks.");
    // Phase 5, task 2: the team's notes ride along, and a reason can be saved for next time.
    if (!(await page.getByText(/The team's notes ride along at the end: 1 from the site's rules file on production/).isVisible())) problems.push(`send-back at ${width}: no line on the team's notes`);
    await page.getByLabel("Save a reason for next time (optional)").fill("Keep the session timeout at 30 minutes.");
    if (!(await page.getByText(/In the demo this plays a recorded real session\. Nothing is billed\./).isVisible())) problems.push(`send-back at ${width}: no "nothing is billed" line`);
    if (shotsAt && reducedMotion === "no-preference") {
      // A full-page shot taken with the reason field focused left Chromium scrolling back to that field
      // on the next press, between the button's press and its release, so the click never landed. Leave
      // the field first (the shot is the same), then press.
      await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
      await page.screenshot({ path: join(shotsAt, `send-back-note-${width}.png`), fullPage: true });
    }
    const sendButton = page.getByRole("button", { name: /^Send back to / });
    await sendButton.scrollIntoViewIfNeeded();
    const [actSent] = await Promise.all([page.waitForRequest((r) => r.url().endsWith("/api/act"), { timeout: 8000 }).catch(() => null), sendButton.click()]);
    if (!actSent) problems.push(`send-back at ${width} ${reducedMotion}: pressing Send back sent nothing (button ${await sendButton.isEnabled() ? "enabled" : "disabled"})`);
    try {
      await page.getByText("Recorded replay").waitFor({ timeout: 8000 });
      // Done when (Phase 4, task 4): the three checks pass and the flags clear.
      await page.getByText("All three pass: the flags it was sent for are cleared.").waitFor({ timeout: 8000 });
    } catch {
      problems.push(`send-back at ${width} ${reducedMotion}: no replay shown; the section reads: ${(await page.locator("section[aria-labelledby=decision]").textContent())?.slice(0, 400)}`);
    }
    if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `send-back-played-${width}.png`), fullPage: true });
    // The live workspace is read-only until the reviewer signs in.
    current = "sign-in";
    await page.goto(base + "/live", { waitUntil: "networkidle" });
    await page.getByLabel("Passphrase").waitFor();
    // The tier buttons filter, and say so.
    await page.goto(base + "/demo", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^2\s*Skim/ }).click();
    const shown = await page.locator("article").count();
    if (shown !== 2) problems.push(`filter at ${width}: ${shown} cards shown for skim, not 2`);
    if ((await page.getByRole("button", { name: /^2\s*Skim/ }).getAttribute("aria-pressed")) !== "true") problems.push(`filter at ${width}: aria-pressed not set`);
    // Done when (Phase 5, task 1): the trends draw from the demo's rows, with this visitor's own answers.
    current = "trends-mine";
    await page.context().addCookies([{ name: "overnight_visitor", value: "11111111-1111-4111-8111-111111111111", url: base + "/api" }]);
    await page.goto(base + "/trends", { waitUntil: "networkidle" });
    await page.getByText("Likely noise").first().waitFor();
    for (const name of ["Runs by tier, each morning", "Paths that keep getting flagged", "Which rules are noise", "Send-backs by agent"]) {
      if (!(await page.getByRole("heading", { name }).isVisible())) problems.push(`trends at ${width}: no "${name}" panel`);
    }
    if (!(await page.getByRole("img", { name: /^Runs by tier over 2 mornings/ }).isVisible())) problems.push(`trends at ${width}: the tier chart isn't drawn`);
    if (!(await page.getByText(/your own answers and decisions, nobody else's/).isVisible())) problems.push(`trends at ${width}: it doesn't say whose rows it counts`);
    if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `trends-mine-${width}.png`), fullPage: true });
    await page.context().clearCookies();
    // Done when (Phase 5, task 3): today's AI budget spent, said on the morning, the run and the note.
    current = "budget";
    await page.context().addCookies([{ name: "overnight_mock", value: "budget", url: base + "/api" }]);
    await page.goto(base + "/demo", { waitUntil: "networkidle" });
    if (!(await page.getByText(/^Today's AI budget is spent: \d+ runs not explained or audited yet\./).isVisible())) problems.push(`budget at ${width}: the morning doesn't say the budget is spent`);
    if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `budget-morning-${width}.png`), fullPage: true });
    await page.goto(base + `/demo/runs/${demoMoment.card.id}`, { waitUntil: "networkidle" });
    if (!(await page.getByText(/^Not audited yet: today's AI budget is spent, so no model was asked\./).isVisible())) problems.push(`budget at ${width}: the run doesn't say why it isn't audited`);
    await page.getByRole("button", { name: "Send back with a note" }).click();
    await page.getByText(/^Drafted from the rules: today's AI budget is spent, so no model was asked\. Yours to edit\./).waitFor({ timeout: 5000 }).catch(() => problems.push(`budget at ${width}: the note doesn't say why it came from the rules`));
    if (shotsAt && reducedMotion === "no-preference") await page.screenshot({ path: join(shotsAt, `budget-run-${width}.png`), fullPage: true });
    await page.context().clearCookies();
    await page.goto(base + "/demo", { waitUntil: "networkidle" });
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
console.log(`${pages.length} pages, the demo moment's flag landing on its lines, answering every flag before Approve, approving, the drafted note and the recorded send-back, the live sign-in, the tier filter, the trends with a visitor's own rows, the budget spent and the drawer at 375px and 1280px, reduced motion off and on: no console errors, one h1 each, no sideways scroll`);
