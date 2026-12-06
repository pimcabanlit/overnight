// Review that converges (Phase 4, task 4). Done when: the demo moment's recorded send-back clears its
// flags, a test with a fix that adds a new flag keeps the card open, and the fourth send-back is
// refused. The stand-in seed runs collected end to end (fake Agent Runners API, fake gateway, real
// Postgres): no network, token or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { handleAct, handleMine, openFlags, type MySendBack } from "../netlify/lib/act.mts";
import { REVIEWER_COOKIE, tokenHash, VISITOR_COOKIE } from "../netlify/lib/actors.mts";
import { createAgentRunners } from "../netlify/lib/agent-runners.mts";
import { openCollection, runCollection } from "../netlify/lib/collector.mts";
import { computeChecks } from "../netlify/lib/converge.mts";
import type { Db } from "../netlify/lib/db.mts";
import { flags, reviewerSessions, runs, sendBacks, sessions } from "../netlify/lib/schema.mts";
import { FakeAgentRunners, noSleep } from "./helpers/fake-agent-runners.mts";
import { FakeGateway } from "./helpers/fake-gateway.mts";
import { seedMorning } from "./helpers/seed-morning.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const T0 = new Date("2026-12-10T02:00:00Z");
const VISITOR_A = "11111111-1111-4111-8111-111111111111";
const VISITOR_B = "22222222-2222-4222-8222-222222222222";
const runOf = async (db: Db, workspace: string, n: number) =>
  (await db.select().from(runs).where(and(eq(runs.workspaceId, workspace), eq(runs.netlifyRunId, `seed-${n}`))))[0]!;

// Run 1's diff, file by file, and each file's change undone: what the agent's follow-up does.
const seed = await readFile(new URL("./fixtures/seed-diffs/01-restyle-login.diff", import.meta.url), "utf8");
const sections = Object.fromEntries(seed.split(/(?=^diff --git )/m).map((s) => [s.match(/^diff --git a\/(\S+)/)![1]!, s]));
function undo(section: string): string {
  return section
    .split("\n")
    .map((l) => {
      if (l.startsWith("deleted file mode")) return l.replace("deleted", "new");
      if (l.startsWith("index ")) return l.replace(/index (\w+)\.\.(\w+)/, "index $2..$1");
      if (l.startsWith("--- a/") && section.includes("+++ /dev/null")) return "--- /dev/null";
      if (l === "+++ /dev/null") return `+++ b/${section.match(/^--- a\/(\S+)/m)![1]}`;
      if (l.startsWith("@@")) return l.replace(/^@@ -(\S+) \+(\S+) @@/, "@@ -$2 +$1 @@");
      if (l.startsWith("-") && !l.startsWith("---")) return `+${l.slice(1)}`;
      if (l.startsWith("+") && !l.startsWith("+++")) return `-${l.slice(1)}`;
      return l;
    })
    .join("\n");
}
const RESTORE = undo(sections["src/auth/session.js"]!) + undo(sections["tests/login.test.js"]!);
const CSS_ONLY = sections["src/login/login.css"]!;
const withTodo = (file: string, n: number) => `diff --git a/${file} b/${file}
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/${file}
@@ -0,0 +1,2 @@
+export const step${n} = ${n};
+// TODO: finish step ${n}
`;

/** A later collection that finds the agent's next session on run 1: its own diff, and the run's whole diff after it. */
async function followUp(db: Db, api: FakeAgentRunners, workspace: "demo" | "live", own: string, whole: string, at: string) {
  const run = api.runs.find((r) => r.id === "seed-1")!;
  const last = run.sessions.at(-1)!;
  if (last.state === "new") Object.assign(last, { state: "done", result: "Done as asked.", result_diff: own });
  else run.sessions.push({ id: `s-1-${run.sessions.length + 1}`, state: "done", prompt: "Put it back.", result: "Put back the login test and the 30-minute timeout.", result_diff: own });
  run.diff = whole;
  if (workspace === "demo") run.created_at = at;
  const now = new Date(Date.parse(at) + 3600_000);
  const opened = await openCollection(db, workspace, now);
  assert.equal((await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now)).state, "done");
}
const post = (body: unknown, cookie?: string) =>
  new Request("https://overnight.example/api/act", { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
const deps = (db: Db, api: FakeAgentRunners | null) => ({
  db: async () => db,
  env: { get: (k: string) => (k === "SENDBACKS_ON" ? "true" : k === "CAP_SENDBACKS_PER_DAY" ? "10" : undefined) },
  api: () => (api ? createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }) : assert.fail("no API call in the demo")),
  now: T0,
});

test("computeChecks names what failed: a flag still raised, a new flag, a file outside the flags'", () => {
  const sent = [{ ruleId: "test-deleted", file: "tests/a.test.js" }, { ruleId: "auth-path", file: "src/auth/s.js" }];
  assert.equal(computeChecks({ sent, before: sent, after: [], touched: ["tests/a.test.js", "src/auth/s.js"] }).passed, true);
  const bad = computeChecks({ sent, before: sent, after: [sent[1]!, { ruleId: "todo-added", file: "src/auth/s.js" }], touched: ["src/auth/s.js", "README.md"] });
  assert.deepEqual([bad.fixed, bad.noNewFlags, bad.nothingElse, bad.passed], [
    { ok: false, failed: ["auth-path in src/auth/s.js"] },
    { ok: false, failed: ["todo-added in src/auth/s.js"] },
    { ok: false, failed: ["README.md"] },
    false,
  ]);
  assert.equal(computeChecks({ sent, before: sent, after: [], touched: [], afterFullyRead: false }).fixed.ok, false, "a diff not fully read can't show a fix");
});

test("done when: the demo moment's recorded send-back clears its flags, for that visitor only", async () => {
  const { db, api } = await seedMorning(fake, "demo");
  await followUp(db, api, "demo", RESTORE, CSS_ONLY, "2026-12-11T05:00:00Z");
  const one = await runOf(db, "demo", 1);
  const [rec] = await db.select().from(sessions).where(and(eq(sessions.runId, one.id), eq(sessions.recorded, true)));
  assert.ok(rec?.runDiffId, "the recording keeps the run's whole diff after it");

  const res = await handleAct(post({ workspace: "demo", action: "send_back", runId: one.id, note: "Please put back tests/login.test.js and keep the timeout at 30 minutes." }), deps(db, null));
  assert.equal(res.status, 200);
  const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  const body = (await res.json()) as { sendBack: { checks: { passed: boolean; fixed: { ok: boolean }; noNewFlags: { ok: boolean }; nothingElse: { ok: boolean } } } };
  assert.deepEqual([body.sendBack.checks.fixed.ok, body.sendBack.checks.noNewFlags.ok, body.sendBack.checks.nothingElse.ok, body.sendBack.checks.passed], [true, true, true, true], "fixed, no new flags, nothing else");

  const visitor = cookie.split("=")[1]!;
  assert.deepEqual(await openFlags(db, "demo", { kind: "visitor", id: visitor }, one.id), [], "both flags clear for this visitor");
  assert.equal((await openFlags(db, "demo", { kind: "visitor", id: VISITOR_B }, one.id))!.length, 2, "the next visitor starts from the same morning");
  assert.equal((await db.select().from(flags).where(eq(flags.runId, one.id))).filter((f) => f.clearedBy).length, 0, "the demo's rows never change");
  const approve = await handleAct(post({ workspace: "demo", action: "approve", runId: one.id }, cookie), deps(db, null));
  assert.equal(approve.status, 200, "and the run can be approved with nothing left to answer");
  const mine = (await (await handleMine(new Request(`https://overnight.example/api/mine?workspace=demo&run=${one.id}`, { headers: { cookie } }), { db: async () => db, env: { get: () => undefined } })).json()) as { sendBacks: MySendBack[]; open: string[] };
  assert.deepEqual([mine.sendBacks[0]!.checks?.passed, mine.open], [true, []]);
  void VISITOR_A;
});

test("done when: a fix that adds a new flag keeps the card open, naming what failed", async () => {
  const { db, api } = await seedMorning(fake, "live");
  await db.insert(reviewerSessions).values({ tokenHash: tokenHash("t"), expiresAt: new Date("2026-12-12T00:00:00Z") });
  const cookie = `${REVIEWER_COOKIE}=t`;
  const one = await runOf(db, "live", 1);
  const sent = await handleAct(post({ workspace: "live", action: "send_back", runId: one.id, note: "Put the test and the timeout back." }, cookie), deps(db, api));
  assert.equal(sent.status, 200);
  // The follow-up restores both, and adds a TODO in a new file.
  await followUp(db, api, "live", RESTORE + withTodo("src/login/steps.js", 1), CSS_ONLY + withTodo("src/login/steps.js", 1), "2026-12-11T05:00:00Z");
  const [sb] = await db.select().from(sendBacks).where(eq(sendBacks.runId, one.id));
  const checks = sb!.checks as { fixed: { ok: boolean }; noNewFlags: { ok: boolean; failed: string[] }; nothingElse: { ok: boolean; failed: string[] }; passed: boolean };
  assert.equal(sb!.state, "checked");
  assert.deepEqual([checks.fixed.ok, checks.noNewFlags, checks.nothingElse, checks.passed], [true, { ok: false, failed: ["todo-added in src/login/steps.js"] }, { ok: false, failed: ["src/login/steps.js"] }, false]);
  const after = await runOf(db, "live", 1);
  assert.equal(after.status, "open");
  assert.equal((await db.select().from(flags).where(eq(flags.runId, one.id))).filter((f) => f.clearedBy).length, 0, "nothing clears when a check fails");
  assert.ok((await openFlags(db, "live", { kind: "reviewer", id: "pim" }, one.id))!.length >= 2, "the card stays open");
});

test("a clean fix clears the live flags, and the fourth send-back is refused", async () => {
  const { db, api } = await seedMorning(fake, "live");
  await db.insert(reviewerSessions).values({ tokenHash: tokenHash("t"), expiresAt: new Date("2026-12-20T00:00:00Z") });
  const cookie = `${REVIEWER_COOKIE}=t`;
  const one = await runOf(db, "live", 1);
  const send = () => handleAct(post({ workspace: "live", action: "send_back", runId: one.id, note: "Fix what the flags name." }, cookie), deps(db, api));

  // Round 1 converges: both flags clear, and the follow-up's own flag on the same file clears with them.
  assert.equal((await send()).status, 200);
  await followUp(db, api, "live", RESTORE, CSS_ONLY, "2026-12-11T05:00:00Z");
  const [r1] = await db.select().from(sendBacks).where(eq(sendBacks.runId, one.id));
  assert.equal((r1!.checks as { passed: boolean }).passed, true);
  assert.deepEqual(await openFlags(db, "live", { kind: "reviewer", id: "pim" }, one.id), [], "nothing left to answer");
  assert.ok((await db.select().from(flags).where(eq(flags.runId, one.id))).every((f) => f.clearedBy === r1!.id));

  // Rounds 2 and 3 each leave a new TODO behind, so there is always something to send back.
  let whole = CSS_ONLY;
  for (const round of [2, 3]) {
    whole += withTodo(`src/login/step${round}.js`, round);
    if (round === 2) {
      // A new session not started by Overnight adds the first TODO.
      api.runs.find((r) => r.id === "seed-1")!.sessions.push({ id: "s-1-extra", state: "done", prompt: "More.", result: "More.", result_diff: withTodo("src/login/step2.js", 2) });
      api.runs.find((r) => r.id === "seed-1")!.diff = whole;
      api.runs.find((r) => r.id === "seed-1")!.created_at = "2026-12-12T05:00:00Z";
      const now = new Date("2026-12-12T06:00:00Z");
      const opened = await openCollection(db, "live", now);
      await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now);
    }
    assert.equal((await send()).status, 200, `round ${round} starts`);
    const next = withTodo(`src/login/step${round + 1}.js`, round + 1);
    whole += next;
    await followUp(db, api, "live", next, whole, `2026-12-1${round + 1}T05:00:00Z`);
  }
  assert.equal((await runOf(db, "live", 1)).sendBacks, 3);
  const fourth = await send();
  assert.equal(fourth.status, 409);
  assert.deepEqual(await fourth.json(), { error: "rounds_used", message: "Three rounds: step back and rethink the approach." });
  assert.equal(api.calls.filter((c) => c.method === "POST").length, 3, "the fourth never reaches the API");
});
