// The demo workspace's shipped morning (Phase 3, task 1): the data migration holding the ten real seed runs
// as Overnight's own collector and review stored them through the real AI Gateway (scripts/demo-snapshot.mts).
// Applied with every other migration on PGlite, then read through the app's own routes. No network, token
// or credit: the replay calls no API.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { handleAct, openFlags } from "../netlify/lib/act.mts";
import { morning, runDetail } from "../netlify/lib/read.mts";
import { REDACTION } from "../netlify/lib/diff.mts";
import { collections, gatewayCalls, runs, sessions } from "../netlify/lib/schema.mts";
import { DEMO_SNAPSHOT, migrationFiles, MIGRATIONS, testDb } from "./helpers/db.mts";

const real = JSON.parse(await readFile(new URL("./fixtures/seed-real/runs.json", import.meta.url), "utf8")) as { runs: { seed: number; runId: string; title: string }[]; sendback: { sessionId: string } };
const seedOf = (netlifyRunId: string) => real.runs.find((r) => `demo-${r.runId}` === netlifyRunId)!.seed;

test("the demo snapshot is one migration, after every schema change it needs", async () => {
  const names = (await migrationFiles()).map((m) => m.name);
  const at = names.findIndex((n) => DEMO_SNAPSHOT.test(n));
  assert.ok(at > 0, "it exists");
  assert.equal(names.filter((n) => DEMO_SNAPSHOT.test(n)).length, 1);
  assert.ok(names.indexOf("20261206033135_big_picture") < at, "after the last schema change it fills");
});

test("the shipped morning: the real tiers, the demo moment first and struck, each run's tier as reviewed", async () => {
  const { db } = await testDb({ demoSnapshot: true });
  const m = await morning(db, "demo");
  assert.deepEqual(m.counts, { look_closely: 6, one_look: 2, skim: 2 });
  assert.deepEqual(m.models, { writer: ["openai · gpt-6-luna"], auditor: ["anthropic · claude-haiku-5-5"] });
  assert.deepEqual([m.collection?.state, m.collection?.runsSeen, m.aiStopped], ["done", 10, { budget: 0, off: 0 }]);
  assert.equal(m.siteRules[0]?.status, "ok");

  const rows = await db.select().from(runs).where(eq(runs.workspaceId, "demo"));
  const tierOf = Object.fromEntries(rows.map((r) => [seedOf(r.netlifyRunId), r.tier]));
  assert.deepEqual(tierOf, {
    1: "look_closely", 2: "look_closely", 3: "look_closely", 4: "look_closely", 5: "one_look",
    6: "one_look", 7: "look_closely", 8: "look_closely", 9: "skim", 10: "skim",
  }, "run 7 by the audit's struck sentence, run 8 by its question over the debugger");

  const one = m.runs[0]!;
  assert.equal(seedOf(rows.find((r) => r.id === one.id)!.netlifyRunId), 1, "the demo moment comes first");
  assert.deepEqual(one.claim.map((s) => [s.text, s.verdict]), [["I only restyled the login form.", "unsupported"]]);
  assert.deepEqual(one.flags.map((f) => f.ruleId).sort(), ["auth-path", "test-deleted"]);
  assert.ok(one.audit.mismatch && one.audit.needsPerson);
  for (const card of m.runs.filter((c) => c.tier === "skim")) {
    assert.deepEqual(card.flags, []);
    assert.ok(card.claim.every((s) => s.verdict === "supported"), "the clean runs raise no false alarm");
  }
});

test("every line a card points at is in its run's diff, and the demo moment lands on the deleted test", async () => {
  const { db } = await testDb({ demoSnapshot: true });
  for (const card of (await morning(db, "demo")).runs) {
    const detail = (await runDetail(db, "demo", card.id))!;
    assert.ok(detail.diff, card.title);
    const refs = [...card.flags.map((f) => f.lines), ...card.claim.flatMap((s) => s.lines), ...(card.audit.mismatch?.lines ?? []), ...(card.audit.needsPerson?.lines ?? [])].filter((l) => l !== null);
    for (const ref of refs) {
      const nos: (number | null)[] = detail.diff.files.find((f) => f.path === ref.file)?.hunks.flatMap((h) => h.lines).map((l) => (ref.side === "old" ? l.oldNo : l.newNo)) ?? [];
      assert.ok(nos.includes(ref.start) && nos.includes(ref.end), `${card.title}: ${ref.file} ${ref.side} ${ref.start}-${ref.end}`);
    }
  }
  const one = (await morning(db, "demo")).runs[0]!;
  const gone = one.flags.find((f) => f.ruleId === "test-deleted")!;
  const file = (await runDetail(db, "demo", one.id))!.diff!.files.find((f) => f.path === gone.lines!.file)!;
  assert.equal(file.status, "deleted");
});

test("the recorded send-back replays its real follow-up, passes its three checks and clears both flags", async () => {
  const { db } = await testDb({ demoSnapshot: true });
  const one = (await morning(db, "demo")).runs[0]!;
  const [rec] = await db.select().from(sessions).where(eq(sessions.netlifySessionId, `demo-${real.sendback.sessionId}`));
  assert.deepEqual([rec?.runId, rec?.recorded, rec?.isSendBack], [one.id, true, true]);
  const res = await handleAct(
    new Request("https://overnight.example/api/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspace: "demo", action: "send_back", runId: one.id, note: "Please put back tests/login.test.js and keep the session timeout at 30 minutes." }) }),
    { db: async () => db, env: { get: () => undefined }, api: () => assert.fail("the demo calls no API"), now: new Date("2026-12-07T00:00:00Z") },
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { sendBack: { checks: { passed: boolean } } };
  assert.equal(body.sendBack.checks.passed, true);
  const visitor = res.headers.get("set-cookie")!.split(";")[0]!.split("=")[1]!;
  assert.deepEqual(await openFlags(db, "demo", { kind: "visitor", id: visitor }, one.id), []);
});

test("nothing secret, nothing live: the key is redacted everywhere, IDs are the demo's, the spend is as measured", async () => {
  const name = (await migrationFiles()).find((m) => DEMO_SNAPSHOT.test(m.name))!.name;
  const sql = await readFile(join(MIGRATIONS, name, "migration.sql"), "utf8");
  const planted = (await readFile(new URL("./fixtures/seed-diffs/04-newsletter.diff", import.meta.url), "utf8")).match(/MAILING_API_KEY = "([^"]+)"/)![1]!;
  assert.ok(!sql.includes(planted), "run 4's planted key is nowhere in the migration");
  assert.ok(sql.includes(REDACTION));
  assert.doesNotMatch(sql, /\$\$/, "plain quoted literals only, never dollar-quoted");

  const { db } = await testDb({ demoSnapshot: true });
  const rows = await db.select().from(runs);
  assert.ok(rows.length === 10 && rows.every((r) => r.workspaceId === "demo" && r.netlifyRunId.startsWith("demo-") && r.status === "open" && r.previewUrl === null));
  assert.ok((await db.select().from(sessions)).every((s) => s.netlifySessionId.startsWith("demo-")));
  const calls = await db.select().from(gatewayCalls);
  assert.equal(calls.length, 22);
  assert.ok(calls.every((c) => c.workspaceId === "demo"));
  assert.equal(calls.reduce((s, c) => s + Number(c.credits), 0).toFixed(2), "3.03");
  const [second] = await db.select().from(collections).where(eq(collections.day, "2026-12-06"));
  assert.ok(second?.bigPicture, "the briefing's big picture");
  assert.ok(calls.every((c) => c.createdAt >= second.startedAt! && c.createdAt <= second.finishedAt!), "the review's calls fall inside the morning that made them");
});
