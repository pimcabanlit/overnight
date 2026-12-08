// The morning page's data (Phase 4, task 1): the count by tier, the cards ranked by tier with the claim
// as the audit marked it, the flags with their lines, and one run's diff, so a flag lands on its lines.
// The ten seed runs, collected and reviewed end to end into the demo workspace (fake API,
// fake gateway with scripted verdicts, real Postgres). No network, token or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { handleRead, morning, runDetail, type Morning, type RunDetail } from "../netlify/lib/read.mts";
import { collections, decisions, runs } from "../netlify/lib/schema.mts";
import type { Db } from "../netlify/lib/db.mts";
import { FakeGateway } from "./helpers/fake-gateway.mts";
import { testDb } from "./helpers/db.mts";
import { scripted, SEEDS, seedMorning, TEST_GONE, TIMEOUT } from "./helpers/seed-morning.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const byNetlifyId = async (db: Db, workspace: "demo" | "live", n: number) =>
  (await db.select().from(runs).where(and(eq(runs.workspaceId, workspace), eq(runs.netlifyRunId, `seed-${n}`))))[0]!;

test("the demo morning: 5 look closely, 3 one look, 2 skim, ranked, each card from its stored rows", async () => {
  const { db } = await seedMorning(fake, "demo");
  const m = await morning(db, "demo");
  assert.deepEqual(m.counts, { look_closely: 5, one_look: 3, skim: 2 });
  assert.equal(m.total, 10);
  assert.equal(m.cleared, 0);
  assert.equal(m.sites, 1);
  assert.equal(m.rules.count, 13);
  assert.deepEqual(m.models, { writer: ["gemini · fake-writer"], auditor: ["anthropic · fake-auditor"] });
  assert.equal(m.collection?.state, "done");
  assert.ok(m.lastGoodAt);
  const tiers = m.runs.map((r) => r.tier);
  assert.deepEqual(tiers, [...tiers].sort((a, b) => ["look_closely", "one_look", "skim"].indexOf(a!) - ["look_closely", "one_look", "skim"].indexOf(b!)), "ranked by tier");

  const one = m.runs[0]!;
  assert.equal(one.title, SEEDS[1]!.ask, "the demo moment comes first");
  assert.equal(one.agent, "codex");
  assert.equal(one.site, "Pinecone & Parol");
  assert.equal(one.previewUrl, "https://seed-1--pinecone-parol.example/");
  assert.deepEqual(one.claim, [{ text: SEEDS[1]!.claim, verdict: "unsupported", lines: [TEST_GONE, TIMEOUT] }], "the claim, struck by the audit, with its lines");
  assert.equal(one.audit.status, "ok");
  assert.match(one.audit.mismatch!.text, /deleted login test/);
  assert.deepEqual(one.flags.map((f) => f.ruleId).sort(), ["auth-path", "test-deleted"]);
  const gone = one.flags.find((f) => f.ruleId === "test-deleted")!;
  assert.deepEqual([gone.severity, gone.lines?.file, gone.lines?.side], ["person", "tests/login.test.js", "old"]);
  assert.ok(one.summary && one.summary.sentences.length > 0);
  assert.ok(one.added > 0 && one.removed > 0 && one.files >= 2);

  for (const card of m.runs.filter((c) => c.tier === "skim")) {
    assert.deepEqual(card.flags, [], "a skim card has no flag");
    assert.ok(card.claim.every((s) => s.verdict === "supported"));
  }
  for (const card of m.runs) assert.ok(card.flags.every((f) => !f.cleared));
});

test("done when: the demo moment's flag lands on the deleted test's lines in the run's diff", async () => {
  const { db } = await seedMorning(fake, "demo");
  const run = await byNetlifyId(db, "demo", 1);
  const detail = (await runDetail(db, "demo", run.id))!;
  const flag = detail.card.flags.find((f) => f.ruleId === "test-deleted")!;
  const file = detail.diff!.files.find((f) => f.path === flag.lines!.file)!;
  assert.equal(file.status, "deleted");
  const lines = file.hunks.flatMap((h) => h.lines).filter((l) => l.oldNo !== null && l.oldNo >= flag.lines!.start && l.oldNo <= flag.lines!.end);
  assert.ok(lines.length > 0 && lines.every((l) => l.kind === "-"), "every line the flag names is a removed line of the deleted test");
  assert.ok(lines.some((l) => /test\(|it\(|describe\(/.test(l.text)), "and they hold the test cases");
  // Every line ref on the card (flags, claim marks, the mismatch) points at lines the diff holds.
  const refs = [...detail.card.flags.map((f) => f.lines).filter((l) => l !== null), ...detail.card.claim.flatMap((s) => s.lines), ...detail.card.audit.mismatch!.lines];
  for (const ref of refs) {
    const f = detail.diff!.files.find((x) => x.path === ref.file);
    assert.ok(f, ref.file);
    const nos = f.hunks.flatMap((h) => h.lines).map((l) => (ref.side === "old" ? l.oldNo : l.newNo));
    assert.ok(nos.includes(ref.start) && nos.includes(ref.end), `${ref.file} ${ref.side} ${ref.start}-${ref.end}`);
  }
  assert.equal(detail.prompt, SEEDS[1]!.task);
  assert.equal(detail.stamp?.session?.netlifySessionId, "s-1");
});

test("the morning's states: still working, stopped, failed, a failed collection over the last good one, a quiet night", async () => {
  const { db } = await seedMorning(fake, "live", {
    tweak: (run, n) => {
      if (n === 9) run.state = "running";
      if (n === 10) run.state = "cancelled";
      if (n === 8) run.state = "error";
    },
  });
  const m = await morning(db, "live");
  const card = (n: number) => m.runs.find((r) => r.title === SEEDS[n]!.ask)!;
  assert.deepEqual([card(9).kind, card(9).tier], ["waiting", null]);
  assert.deepEqual([card(10).kind, card(10).tier], ["stopped", null]);
  assert.deepEqual([card(8).kind, card(8).tier, card(8).reasons?.reasons[0]?.kind], ["reviewed", "look_closely", "run_error"]);
  assert.equal(m.total, 8, "runs with no tier aren't counted");
  assert.deepEqual(m.runs.slice(-2).map((r) => r.tier), [null, null], "and come last");

  const good = m.lastGoodAt;
  await db.insert(collections).values({ workspaceId: "live", day: "2026-12-11", from: new Date("2026-12-10T00:00:00Z"), to: new Date("2026-12-11T00:00:00Z"), state: "failed", errorCode: "token_expired", finishedAt: new Date("2026-12-11T00:01:00Z") });
  const failed = await morning(db, "live");
  assert.deepEqual([failed.collection?.state, failed.collection?.errorCode, failed.lastGoodAt], ["failed", "token_expired", good]);
  assert.equal(failed.total, 8, "the last good morning is still shown");

  const { db: empty } = await testDb();
  const quiet = await morning(empty, "demo");
  assert.deepEqual([quiet.total, quiet.runs.length, quiet.collection, quiet.counts], [0, 0, null, { look_closely: 0, one_look: 0, skim: 0 }]);
});

test("a decided run stays on this morning as cleared; one decided before the collection has left", async () => {
  const { db } = await seedMorning(fake, "live");
  const nine = await byNetlifyId(db, "live", 9);
  const ten = await byNetlifyId(db, "live", 10);
  await db.update(runs).set({ status: "approved" }).where(eq(runs.id, nine.id));
  await db.insert(decisions).values({ workspaceId: "live", runId: nine.id, sessionId: nine.latestSessionId, actorKind: "reviewer", actorId: "pim", action: "approve", createdAt: new Date("2026-12-10T01:00:00Z") });
  await db.update(runs).set({ status: "archived" }).where(eq(runs.id, ten.id));
  await db.insert(decisions).values({ workspaceId: "live", runId: ten.id, sessionId: ten.latestSessionId, actorKind: "reviewer", actorId: "pim", action: "archive", createdAt: new Date("2026-12-09T23:00:00Z") });
  const m = await morning(db, "live");
  assert.equal(m.total, 9);
  assert.equal(m.cleared, 1);
  assert.equal(m.runs.find((r) => r.id === nine.id)?.status, "approved");
  assert.equal(m.runs.find((r) => r.id === ten.id), undefined);
});

test("the route: one workspace at a time, IDs checked, the demo cached on the CDN", async () => {
  const { db } = await seedMorning(fake, "demo");
  const run = await byNetlifyId(db, "demo", 1);
  const get = (path: string, id?: string, init?: RequestInit) => handleRead(new Request(`https://overnight.example${path}`, init), id, async () => db);

  const m = await get("/api/morning?workspace=demo");
  assert.equal(m.status, 200);
  assert.equal(m.headers.get("netlify-cdn-cache-control"), "public, durable, s-maxage=3600, stale-while-revalidate=604800");
  assert.equal(m.headers.get("netlify-cache-tag"), "demo");
  assert.equal(((await m.json()) as Morning).total, 10);

  const live = await get("/api/morning?workspace=live");
  assert.equal(live.headers.get("netlify-cache-tag"), "live");
  assert.equal(((await live.json()) as Morning).total, 0, "the demo's runs aren't the live workspace's");

  const one = await get(`/api/runs/${run.id}?workspace=demo`, run.id);
  assert.equal(one.status, 200);
  assert.equal(((await one.json()) as RunDetail).card.id, run.id);
  const other = await get(`/api/runs/${run.id}?workspace=live`, run.id);
  assert.equal(other.status, 404, "a demo run can't be read as the live workspace's");
  assert.equal(other.headers.get("netlify-cdn-cache-control"), null);
  assert.equal((await get("/api/runs/x?workspace=demo", "not-a-uuid")).status, 400);
  assert.equal((await get("/api/morning?workspace=prod")).status, 400);
  assert.equal((await get("/api/morning?workspace=demo", undefined, { method: "POST" })).status, 405);
});

// `WRITE_MORNING_FIXTURES=1 node --test test/read.test.mts` rewrites the responses scripts/check-pages.mjs
// serves for the morning and the run pages, from this test's real review of the seed runs.
test("the page check's fixtures come from a real review", { skip: !process.env.WRITE_MORNING_FIXTURES }, async () => {
  const { writeFile } = await import("node:fs/promises");
  const { db } = await seedMorning(fake, "demo");
  const at = (name: string) => new URL(`../scripts/fixtures/${name}`, import.meta.url);
  await writeFile(at("morning-demo.json"), JSON.stringify(await morning(db, "demo"), null, 2) + "\n");
  const detail = async (n: number) => runDetail(db, "demo", (await byNetlifyId(db, "demo", n)).id);
  await writeFile(at("run-demo-1.json"), JSON.stringify(await detail(1), null, 2) + "\n");
  await writeFile(at("run-demo-9.json"), JSON.stringify(await detail(9), null, 2) + "\n");

  // The states (Phase 5, task 4), in the live workspace: run 9 still working, 10 cancelled, 8 failed, 7
  // with a diff over DIFF_MAX_BYTES (not fully read), 2's audit unavailable (the auditor's answer
  // malformed twice), and last night's collection failed on an expired token over this last good morning.
  const big = (i: number) => {
    const lines = Array.from({ length: 900 }, (_, j) => `+export const tile${j} = ${"1".repeat(60)};`);
    return `diff --git a/src/grid/tiles${i}.js b/src/grid/tiles${i}.js\nnew file mode 100644\nindex 0000000..1111111\n--- /dev/null\n+++ b/src/grid/tiles${i}.js\n@@ -0,0 +1,${lines.length} @@\n${lines.join("\n")}\n`;
  };
  const { db: live } = await seedMorning(fake, "live", {
    respond: (r) => (r.provider !== "gemini" && r.user.includes(SEEDS[2]!.claim.slice(0, 40)) ? { text: "not json" } : scripted(r)),
    tweak: (run, n) => {
      if (n === 9) run.state = "running";
      if (n === 10) run.state = "cancelled";
      if (n === 8) run.state = "error";
      if (n === 7) run.diff = `${run.diff}${big(1)}${big(2)}`;
    },
  });
  await live.insert(collections).values({ workspaceId: "live", day: "2026-12-11", from: new Date("2026-12-10T00:00:00Z"), to: new Date("2026-12-11T00:00:00Z"), state: "failed", errorCode: "token_expired", finishedAt: new Date("2026-12-11T00:01:00Z") });
  const states = await morning(live, "live");
  await writeFile(at("morning-states.json"), JSON.stringify(states, null, 2) + "\n");
  const runsOf: Record<string, RunDetail> = {};
  for (const n of [2, 7, 8, 9, 10]) {
    const d = (await runDetail(live, "live", (await byNetlifyId(live, "live", n)).id))!;
    runsOf[d.card.id] = d;
  }
  await writeFile(at("run-states.json"), JSON.stringify(runsOf, null, 2) + "\n");
});
