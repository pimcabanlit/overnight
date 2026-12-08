// Honest coverage (Phase 3, task 4): for each seeded run, "what we sent" shows exactly what the fake
// gateway received, and nothing from an excluded path or a redacted secret appears in it; every run
// keeps its review stamp; the route reads one workspace only. Fake Agent Runners API, fake gateway,
// real Postgres (PGlite); the seed diffs are the real ones in test/fixtures/seed-diffs.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { createAgentRunners } from "../netlify/lib/agent-runners.mts";
import { openCollection, runCollection } from "../netlify/lib/collector.mts";
import { REDACTION } from "../netlify/lib/diff.mts";
import { createGateway } from "../netlify/lib/gateway.mts";
import type { Models } from "../netlify/lib/models.mts";
import { RULES_VERSION } from "../netlify/lib/scanner/index.mts";
import { gatewayCalls, runs, sites } from "../netlify/lib/schema.mts";
import { handleSent, morningSent, runSent, type RunSent } from "../netlify/lib/sent.mts";
import type { ReviewStamp } from "../netlify/lib/stamp.mts";
import type { Db } from "../netlify/lib/db.mts";
import { FakeAgentRunners, noSleep } from "./helpers/fake-agent-runners.mts";
import { FakeGateway, MODELS, type Received } from "./helpers/fake-gateway.mts";
import { testDb } from "./helpers/db.mts";
import { fileDiff } from "./helpers/diffs.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const filesIn = (user: string) => [...user.matchAll(/=== file ("[^"]*")/g)].map((m) => JSON.parse(m[1]!) as string);
function firstLine(user: string, file: string) {
  const m = user.slice(user.indexOf(`=== file ${JSON.stringify(file)}`)).match(/\n[+\- ] (new|old) (\d+) \|/);
  return { file, start: Number(m![2]), end: Number(m![2]), side: m![1] };
}
const block = (user: string, tag: string) => user.slice(user.indexOf(`<${tag}>\n`) + tag.length + 3, user.indexOf(`\n</${tag}>`)).split("\n").filter((l) => l.startsWith(`${tag}[`));
function respond(r: Received) {
  const files = filesIn(r.user);
  if (r.provider === "gemini") return { text: JSON.stringify({ sentences: files.map((f) => ({ text: `Changes ${f}.`, files: [f] })), untouched: "" }) };
  const marks = (["claim", "summary"] as const).flatMap((source) => block(r.user, source).map((_, i) => ({ source, n: i + 1, verdict: "supported", lines: [firstLine(r.user, files[0]!)] })));
  return { text: JSON.stringify({ marks, mismatch: null, needs_person: null }) };
}

// Every seeded run also carries an excluded vendor file and a lock file with marker text, and run 4 its
// planted key, so the test can prove none of them reaches a model or the panel.
const VENDOR = fileDiff("styles/vendor/brand.css", ["+.vendor-marker-7f3 { color: red }"], { status: "added" });
const LOCK = fileDiff("package-lock.json", ['+{"name": "lock-marker-91c"}'], { status: "added" });
const KEY = "not-a-real-key-000000000000";

async function morning(creditsPerDay = 50) {
  const { db } = await testDb();
  fake.received = [];
  fake.respond = respond;
  const api = new FakeAgentRunners();
  await db.insert(sites).values({ workspaceId: "live", netlifySiteId: "site-1", netlifyAccountId: "acct-1", name: "Pinecone & Parol", productionUrl: "https://shop.example", rules: { sensitivePaths: ["src/auth/**"], excludedPaths: ["styles/vendor/**"], notes: [] } });
  const dir = new URL("./fixtures/seed-diffs/", import.meta.url);
  for (const name of (await readdir(dir)).filter((f) => f.endsWith(".diff")).sort()) {
    const n = Number(name.slice(0, 2));
    api.addRun({
      id: `seed-${n}`, site_id: "site-1", account_id: "acct-1", created_at: `2026-12-09T${String(10 + n).padStart(2, "0")}:00:00Z`,
      diff: (await readFile(new URL(name, dir), "utf8")) + VENDOR + LOCK,
      sessions: [{ id: `s-${n}`, state: "done", prompt: n === 4 ? `Connect the form. Write const MAILING_API_KEY = "${KEY}"; for now.` : `Seed run ${n}.`, result: n === 4 ? `I set MAILING_API_KEY = "${KEY}" and it is read from an environment variable.` : `Did seed run ${n}.` }],
    });
  }
  const now = new Date("2026-12-10T00:00:00Z");
  const opened = await openCollection(db, "live", now);
  const gw = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay, clients: fake.clients() });
  await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now, { gateway: gw });
  return db;
}
const allRuns = (db: Db) => db.select().from(runs).where(eq(runs.workspaceId, "live"));

test("for each seeded run, the panel shows exactly what the fake gateway received", async () => {
  const db = await morning();
  const seen = new Set<string>();
  let shown = 0;
  for (const run of await allRuns(db)) {
    const panel = (await runSent(db, "live", run.id))!;
    assert.deepEqual(panel.calls.map((c) => c.purpose).sort(), ["audit", "summary"], run.netlifyRunId);
    for (const call of panel.calls) {
      const got = fake.received.filter((r) => r.user === call.sent.user && r.model === call.model && r.provider === call.provider);
      assert.equal(got.length, 1, `${run.netlifyRunId} ${call.purpose}: the panel's text is one request's, byte for byte`);
      seen.add(call.sent.user!);
      shown++;
      assert.equal(call.outcome, "ok");
      assert.ok(call.inputTokens! > 0 && call.credits! > 0 && call.ms! >= 0);
    }
  }
  // The morning briefing's one call has no run, so it is on no run's panel (only on the workspace's list).
  const aboutRuns = fake.received.filter((r) => !r.user.includes("<night>"));
  assert.equal(shown, aboutRuns.length, "every request about a run is on its panel");
  assert.equal(seen.size, aboutRuns.length);
});

test("nothing from an excluded path, a lock file or a redacted secret appears in what was sent", async () => {
  const db = await morning();
  for (const run of await allRuns(db)) {
    const panel = (await runSent(db, "live", run.id))!;
    for (const call of panel.calls) {
      assert.doesNotMatch(call.sent.user!, /vendor-marker-7f3|styles\/vendor|lock-marker-91c|package-lock|not-a-real-key/, `${run.netlifyRunId} ${call.purpose}`);
      assert.deepEqual([...new Set(call.sent.filesNotSent!)].sort(), ["package-lock.json", "styles/vendor/brand.css"], "listed as not sent, by the app, never to the model");
    }
  }
  for (const r of fake.received) assert.doesNotMatch(r.user + r.system, /vendor-marker-7f3|lock-marker-91c|not-a-real-key/);
  const four = (await allRuns(db)).find((r) => r.netlifyRunId === "seed-4")!;
  const panel = (await runSent(db, "live", four.id))!;
  assert.ok(panel.calls.some((c) => c.sent.user!.includes(REDACTION)), "the key shows as redacted");
  const raw = JSON.stringify(await db.select().from(gatewayCalls));
  assert.doesNotMatch(raw, /not-a-real-key|vendor-marker-7f3|lock-marker-91c/, "nor anywhere in the stored rows");
});

test("every run keeps its stamp: session, diff hash, rules version, models, files, cost, and what isn't checked", async () => {
  const db = await morning();
  for (const run of await allRuns(db)) {
    const stamp = run.reviewStamp as ReviewStamp;
    assert.ok(stamp, run.netlifyRunId);
    assert.equal(stamp.session!.netlifySessionId, `s-${run.netlifyRunId.slice(5)}`);
    assert.match(stamp.diffHash!, /^[0-9a-f]{64}$/);
    assert.equal(stamp.rulesVersion, RULES_VERSION);
    assert.deepEqual([stamp.writer, stamp.auditor], [{ provider: "gemini", model: "fake-writer" }, { provider: "anthropic", model: "fake-auditor" }]);
    assert.deepEqual([stamp.summary!.status, stamp.audit!.status], ["ok", "ok"]);
    assert.equal(stamp.fullyRead, true);
    assert.deepEqual([...new Set(stamp.filesNotSent)].sort(), ["package-lock.json", "styles/vendor/brand.css"]);
    assert.ok(!stamp.filesRead.includes("styles/vendor/brand.css") && !stamp.filesRead.includes("package-lock.json"), "excluded files are read by the rules only");
    const panel = (await runSent(db, "live", run.id))!;
    const cost = panel.calls.reduce((s, c) => s + (c.credits ?? 0), 0);
    assert.ok(Math.abs(stamp.credits - cost) < 0.001, "the stamp's cost is its calls'");
    assert.match(stamp.notChecked.join(" "), /Behaviour at run time/);
    assert.match(stamp.notChecked.join(" "), /How the preview looks/);
    assert.match(stamp.notChecked.join(" "), /never sent to a model: styles\/vendor\/brand\.css|never sent to a model: package-lock\.json/);
  }
});

test("a spent budget shows on the panel as a call that was not made, and in the stamp as not audited", async () => {
  const db = await morning(0.0001);
  assert.equal(fake.received.length, 0);
  const [run] = await allRuns(db);
  const panel = (await runSent(db, "live", run!.id))!;
  assert.ok(panel.calls.length > 0);
  for (const c of panel.calls) assert.deepEqual([c.outcome, c.sent.refused, c.sent.user, c.inputTokens], ["refused_budget", true, undefined, null]);
  const stamp = run!.reviewStamp as ReviewStamp;
  assert.equal(stamp.aiStopped, "budget");
  assert.match(stamp.notChecked.join(" "), /not audited, because today's AI budget is spent/);
});

test("the route: one workspace at a time, IDs checked, the demo cached on the CDN, the morning without the text", async () => {
  const db = await morning();
  const [run] = await allRuns(db);
  const get = (path: string, id?: string) => handleSent(new Request(`https://overnight.example${path}`), id, async () => db);
  const ok = await get(`/api/runs/${run!.id}/sent?workspace=live`, run!.id);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("netlify-cache-tag"), "live");
  const body = (await ok.json()) as RunSent;
  assert.equal(body.run.id, run!.id);
  assert.equal(body.calls.length, 2);

  const other = await get(`/api/runs/${run!.id}/sent?workspace=demo`, run!.id);
  assert.equal(other.status, 404, "a live run can't be read as the demo's");
  assert.equal(other.headers.get("netlify-cdn-cache-control"), null);
  assert.equal((await get("/api/runs/x/sent?workspace=live", "not-a-uuid")).status, 400);
  assert.equal((await get(`/api/runs/${run!.id}/sent?workspace=prod`, run!.id)).status, 400);
  assert.equal((await handleSent(new Request("https://overnight.example/api/sent?workspace=live", { method: "POST" }), undefined, async () => db)).status, 405);

  const demo = await get("/api/sent?workspace=demo");
  assert.equal(demo.status, 200);
  assert.equal(demo.headers.get("netlify-cdn-cache-control"), "public, durable, s-maxage=3600, stale-while-revalidate=604800");
  assert.equal(demo.headers.get("netlify-cache-tag"), "demo");
  assert.deepEqual(await demo.json(), { calls: [] }, "the demo has no calls of the live workspace's");

  const list = await morningSent(db, "live");
  assert.equal(list.calls.filter((c) => c.purpose !== "briefing").length, 20);
  assert.ok(list.calls.filter((c) => c.purpose === "briefing").every((c) => c.runId === null && c.sent.user === undefined), "the briefing's calls are listed too, without their text");
  assert.ok(list.calls.every((c) => c.sent.user === undefined && (c.runTitle || c.purpose === "briefing")), "the morning's list carries no text, and names each run (the briefing's call is about none)");
});

// `WRITE_SENT_FIXTURES=1 node --test test/sent.test.mts` rewrites the responses scripts/check-pages.mjs
// serves for the "what we sent" pages, from this test's real morning (run 1 and the morning's list).
test("the page check's fixtures come from a real review", { skip: !process.env.WRITE_SENT_FIXTURES }, async () => {
  const { writeFile } = await import("node:fs/promises");
  const db = await morning();
  const one = (await allRuns(db)).find((r) => r.netlifyRunId === "seed-1")!;
  const at = (name: string) => new URL(`../scripts/fixtures/${name}`, import.meta.url);
  await writeFile(at("sent-run.json"), JSON.stringify(await runSent(db, "live", one.id), null, 2) + "\n");
  await writeFile(at("sent-morning.json"), JSON.stringify(await morningSent(db, "live"), null, 2) + "\n");
});
