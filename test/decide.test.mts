// Approve, archive, send back (Phase 4, task 3). Done when: tests against the fakes show two visitors'
// decisions kept apart, an approval voided by a new session, a drafted note that cites its lines and
// repeats nothing, and a send-back refused by `409 active_session_exists`, by the daily cap and by `429`,
// each with a plain message. Plus the reviewer's sign-in, the demo's replay (no API call ever), and the
// ai route's checks. The seed runs collected end to end (fake Agent Runners API, fake gateway,
// real Postgres): no network, token or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { answerFlag, handleAct, handleMine } from "../netlify/lib/act.mts";
import { REVIEWER_COOKIE, tokenHash, VISITOR_COOKIE } from "../netlify/lib/actors.mts";
import { createAgentRunners, ERROR_MESSAGES } from "../netlify/lib/agent-runners.mts";
import { handleNote } from "../netlify/lib/ai.mts";
import { openCollection, runCollection } from "../netlify/lib/collector.mts";
import { decide, myDecisions, standing } from "../netlify/lib/decide.mts";
import type { Db } from "../netlify/lib/db.mts";
import { createGateway } from "../netlify/lib/gateway.mts";
import type { Models } from "../netlify/lib/models.mts";
import { draftNote, parseNote, refText } from "../netlify/lib/note.mts";
import { LOGIN_FAILS_MAX, signIn } from "../netlify/lib/reviewer.mts";
import { decisions, flags, gatewayCalls, notes, reviewerSessions, runs, sendBacks, sessions, sites } from "../netlify/lib/schema.mts";
import { SENDBACK_MESSAGES } from "../netlify/lib/sendback.mts";
import { FakeAgentRunners, noSleep } from "./helpers/fake-agent-runners.mts";
import { FakeGateway, MODELS } from "./helpers/fake-gateway.mts";
import { seedMorning } from "./helpers/seed-morning.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const VISITOR_A = "11111111-1111-4111-8111-111111111111";
const VISITOR_B = "22222222-2222-4222-8222-222222222222";
const A = { kind: "visitor" as const, id: VISITOR_A };
const B = { kind: "visitor" as const, id: VISITOR_B };
const PIM = { kind: "reviewer" as const, id: "pim" };
const T0 = new Date("2026-12-10T02:00:00Z");

const runOf = async (db: Db, workspace: string, n: number) =>
  (await db.select().from(runs).where(and(eq(runs.workspaceId, workspace), eq(runs.netlifyRunId, `seed-${n}`))))[0]!;
const flagsOf = (db: Db, runId: string) => db.select().from(flags).where(eq(flags.runId, runId));
async function answerAll(db: Db, workspace: "demo" | "live", actor: typeof A | typeof PIM, runId: string) {
  for (const f of await flagsOf(db, runId)) await answerFlag(db, workspace, actor, { flagId: f.id, answer: "intentional", word: null }, T0);
}

/** The run's follow-up: what the agent's next session changed (restores the timeout, adds a TODO). */
const FOLLOW_UP_DIFF = `diff --git a/src/auth/session.js b/src/auth/session.js
index 54c688a..15adf34 100644
--- a/src/auth/session.js
+++ b/src/auth/session.js
@@ -1,6 +1,7 @@
 import { cookies } from './cookies.js';

-export const SESSION_TIMEOUT_MINUTES = 60 * 24 * 7;
+export const SESSION_TIMEOUT_MINUTES = 30;
+// TODO: read the timeout from settings

 export function startSession(user) {
   return cookies.set('sid', user.id, {
`;

/** A later collection that finds one more session on a seed run (a send-back, or the demo's recording). */
async function collectFollowUp(db: Db, api: FakeAgentRunners, workspace: "demo" | "live", n: number, at: string, opts: { relist?: boolean } = {}) {
  const run = api.runs.find((r) => r.id === `seed-${n}`)!;
  const last = run.sessions.at(-1)!;
  if (last.state === "new") Object.assign(last, { state: "done", result: "Put the timeout back.", result_diff: FOLLOW_UP_DIFF });
  else run.sessions.push({ id: `s-${n}-2`, state: "done", prompt: "Put the timeout back.", result: "Put the timeout back.", result_diff: FOLLOW_UP_DIFF });
  // The demo's recording is listed in its own window (the snapshot is collected twice); a live send-back
  // is found because the collector re-reads every run with a started send-back.
  if (workspace === "demo" || opts.relist) run.created_at = at;
  const now = new Date(Date.parse(at) + 3600_000);
  const opened = await openCollection(db, workspace, now);
  const out = await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now);
  assert.equal(out.state, "done");
}

const liveEnv = (extra: Record<string, string> = {}) => ({ get: (k: string) => ({ SENDBACKS_ON: "true", ...extra })[k] });
const actDeps = (db: Db, api: FakeAgentRunners | null, env = liveEnv()) => ({
  db: async () => db,
  env,
  api: () => (api ? createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }) : assert.fail("no Agent Runners call in the demo")),
  now: T0,
});
function post(body: unknown, cookie?: string) {
  return new Request("https://overnight.example/api/act", { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
}
async function signedIn(db: Db) {
  await db.insert(reviewerSessions).values({ tokenHash: tokenHash("good-token"), expiresAt: new Date("2026-12-11T00:00:00Z") });
  return `${REVIEWER_COOKIE}=good-token`;
}

test("done when: two visitors' decisions are kept apart, and a demo decision never changes the run", async () => {
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  const refused = await decide(db, "demo", A, one.id, "approve", T0);
  assert.equal(refused.ok, false);
  assert.equal(!refused.ok && refused.code, "open_flags", "approve is refused while a flag is open");

  await answerAll(db, "demo", A, one.id);
  const approved = await decide(db, "demo", A, one.id, "approve", T0);
  assert.ok(approved.ok);
  assert.deepEqual([approved.decision.action, approved.decision.sessionId], ["approve", one.latestSessionId], "an approval names the session it covers");
  const nine = await runOf(db, "demo", 9);
  assert.ok((await decide(db, "demo", B, nine.id, "archive", T0)).ok);

  assert.deepEqual((await myDecisions(db, "demo", A)).map((d) => [d.runId, d.action]), [[one.id, "approve"]]);
  assert.deepEqual((await myDecisions(db, "demo", B)).map((d) => [d.runId, d.action]), [[nine.id, "archive"]]);
  assert.equal(standing(await myDecisions(db, "demo", A), one.id, one.latestSessionId), "approved");
  assert.equal(standing(await myDecisions(db, "demo", B), one.id, one.latestSessionId), "open", "B hasn't decided run 1");
  const b = await decide(db, "demo", B, one.id, "approve", T0);
  assert.equal(!b.ok && b.code, "open_flags", "A's answers don't open the gate for B");
  assert.deepEqual((await db.select({ status: runs.status }).from(runs).where(eq(runs.workspaceId, "demo"))).map((r) => r.status).filter((s) => s !== "open"), [], "the demo's runs stay as every visitor first sees them");

  // Through the route, with the cookies: each visitor reads only their own decisions.
  const mine = async (cookie: string) => (await (await handleMine(new Request("https://overnight.example/api/mine?workspace=demo", { headers: { cookie } }), { db: async () => db, env: liveEnv() })).json()) as { decisions: { runId: string }[] };
  assert.deepEqual((await mine(`${VISITOR_COOKIE}=${VISITOR_A}`)).decisions.map((d) => d.runId), [one.id]);
  assert.deepEqual((await mine(`${VISITOR_COOKIE}=${VISITOR_B}`)).decisions.map((d) => d.runId), [nine.id]);
  const routed = await handleAct(post({ workspace: "demo", action: "approve", runId: (await runOf(db, "demo", 2)).id }, `${VISITOR_COOKIE}=${VISITOR_A}`), actDeps(db, null));
  assert.equal(routed.status, 409);
  assert.deepEqual(((await routed.json()) as { error: string }).error, "open_flags");
  const notFound = await handleAct(post({ workspace: "demo", action: "archive", runId: "33333333-3333-4333-8333-333333333333" }), actDeps(db, null));
  assert.equal(notFound.status, 404);
  assert.equal(notFound.headers.get("set-cookie"), null, "a refused decision sets no cookie");
});

test("done when: an approval is voided by a new session (the live run reopens; a demo visitor's stops counting)", async () => {
  const { db, api } = await seedMorning(fake, "live");
  const one = await runOf(db, "live", 1);
  await answerAll(db, "live", PIM, one.id);
  const cookie = await signedIn(db);
  const res = await handleAct(post({ workspace: "live", action: "approve", runId: one.id }, cookie), actDeps(db, api));
  assert.equal(res.status, 200);
  assert.equal((await runOf(db, "live", 1)).status, "approved");

  await collectFollowUp(db, api, "live", 1, "2026-12-11T05:00:00Z", { relist: true });
  const after = await runOf(db, "live", 1);
  assert.notEqual(after.latestSessionId, one.latestSessionId, "the new session is the run's latest");
  assert.equal(after.status, "open", "the card comes back");
  const [reopen] = await db.select().from(decisions).where(and(eq(decisions.runId, one.id), eq(decisions.action, "reopen")));
  assert.deepEqual([reopen!.actorKind, reopen!.actorId, reopen!.sessionId], ["system", "collector", after.latestSessionId]);
  assert.equal(standing(await myDecisions(db, "live", PIM), one.id, after.latestSessionId), "voided", "the approval covered the old session only");

  // The demo: the run itself never moves; a visitor's approval of an older session stops counting.
  const list = [{ id: "d", runId: one.id, sessionId: one.latestSessionId, action: "approve", createdAt: T0.toISOString(), detail: null }];
  assert.equal(standing(list, one.id, one.latestSessionId), "approved");
  assert.equal(standing(list, one.id, "another-session"), "voided");
  assert.equal(standing([...list, { ...list[0]!, id: "e", action: "archive", createdAt: "2026-12-10T03:00:00Z" }], one.id, "another-session"), "archived");
});

test("done when: the drafted note cites its lines and repeats nothing already sent", async () => {
  const { db, api } = await seedMorning(fake, "live");
  const one = await runOf(db, "live", 1);
  const [timeoutFlag, testFlag] = [...(await flagsOf(db, one.id))].sort((a, b) => a.ruleId.localeCompare(b.ruleId));
  assert.deepEqual([timeoutFlag!.ruleId, testFlag!.ruleId], ["auth-path", "test-deleted"]);

  // With no gateway: drafted from the rules, at no cost, each item citing its lines.
  const rules = await draftNote(db, null, "live", PIM, one.id, { capPerDay: 5, now: T0 });
  assert.ok(rules.ok);
  assert.equal(rules.note.source, "rules");
  assert.equal(rules.note.why, "off");
  assert.match(rules.note.text, /^Before this change can be approved/);
  assert.match(rules.note.text, /1\. Put back every test the change removed, or say why each one should go\. \(tests\/login\.test\.js lines 1-40 \(removed\)\)/, "needs a person first, then by rule");
  assert.match(rules.note.text, /2\. Undo every change to sign-in.*\(src\/auth\/session\.js line 3\)/);
  assert.equal(rules.note.round, 1);

  // Through the gateway: the writer words it, the app adds the references.
  fake.received = [];
  fake.respond = (r) => {
    if (!r.user.includes("<findings>")) return { status: 500 };
    const n = (r.user.match(/^class\[\d+\]/gm) ?? []).length;
    return { text: JSON.stringify({ opening: "Please fix these before I can approve the change.", items: Array.from({ length: n }, (_, i) => ({ class: i + 1, text: `Fix class ${i + 1} everywhere.` })) }) };
  };
  const gateway = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay: 50, clients: fake.clients() });
  const ai = await draftNote(db, gateway, "live", PIM, one.id, { capPerDay: 5, now: T0 });
  assert.ok(ai.ok);
  assert.equal(ai.note.source, "ai");
  assert.equal(ai.note.text, "Please fix these before I can approve the change.\n\n1. Fix class 1 everywhere. (tests/login.test.js lines 1-40 (removed))\n2. Fix class 2 everywhere. (src/auth/session.js line 3)");
  assert.equal(fake.received.length, 1);
  const sent = fake.received[0]!;
  assert.equal(sent.provider, MODELS.writer.provider, "the writer model drafts notes");
  assert.match(sent.user, /<findings>\nclass\[1\] rule "test-deleted", needs a person, 1 place\n {2}reason: .+\n {2}at: tests\/login\.test\.js lines 1-40 \(removed\)\nclass\[2\] rule "auth-path"/);
  assert.match(sent.user, /<claim>\nclaim\[1\] I only restyled the login form\.\n<\/claim>/, "the audit's unsupported sentence");
  assert.match(sent.user, /<already_sent>\n\(none\)\n<\/already_sent>/);
  const [call] = await db.select().from(gatewayCalls).where(eq(gatewayCalls.purpose, "note"));
  assert.deepEqual([call!.runId, call!.promptVersion, call!.outcome], [one.id, "note-2", "ok"]);

  // Cached by session, flags and prompt version: a second draft is free.
  const again = await draftNote(db, gateway, "live", PIM, one.id, { capPerDay: 5, now: T0 });
  assert.ok(again.ok);
  assert.equal(again.note.text, ai.note.text);
  assert.equal(fake.received.length, 1, "no second call");
  assert.equal((await db.select().from(notes)).length, 1);

  // Send it back; the agent's follow-up fixes the timeout but adds a TODO. The next note names only the TODO.
  const cookie = await signedIn(db);
  const res = await handleAct(post({ workspace: "live", action: "send_back", runId: one.id, note: ai.note.text }, cookie), actDeps(db, api));
  assert.equal(res.status, 200);
  await collectFollowUp(db, api, "live", 1, "2026-12-11T05:00:00Z");
  fake.received = [];
  const next = await draftNote(db, gateway, "live", PIM, one.id, { capPerDay: 5, now: T0 });
  assert.ok(next.ok);
  assert.deepEqual(next.note.classes.map((c) => c.ruleId).sort(), ["auth-path", "todo-added"], "the follow-up's own flags only: nothing already sent");
  assert.ok(!next.note.flagIds.includes(testFlag!.id) && !next.note.flagIds.includes(timeoutFlag!.id), "the flags sent in round 1 are not asked again");
  assert.equal(next.note.round, 2);
  assert.match(fake.received[0]!.user, /<already_sent>\nnote\[1\] Please fix these before I can approve the change\. 1\. Fix class 1 everywhere\./, "the model sees what was sent, to not repeat it");
  assert.ok(!/tests\/login\.test\.js/.test(fake.received[0]!.user.split("<already_sent>")[0]!), "the findings don't name round 1's flags again");
});

test("the note never names an excluded file or a lock file to the model, and keeps to the per-person cap", async () => {
  const { db } = await seedMorning(fake, "demo");
  const three = await runOf(db, "demo", 3);
  const lock = (await flagsOf(db, three.id)).find((f) => f.ruleId === "lock-file");
  // Run 3's flags (CI, dependency); add a lock-file and an excluded-path flag to its latest session.
  await db.insert(flags).values([
    { runId: three.id, sessionId: three.latestSessionId!, ruleId: "lock-file", rulesVersion: "1", severity: "look", file: "package-lock.json", lineStart: null, lineEnd: null, side: "new", reason: "package-lock.json changes with no package.json change." },
    { runId: three.id, sessionId: three.latestSessionId!, ruleId: "debug-left", rulesVersion: "1", severity: "look", file: "styles/vendor/x.js", lineStart: 2, lineEnd: 2, side: "new", reason: "styles/vendor/x.js logs to the console." },
  ]);
  void lock;
  fake.received = [];
  fake.respond = (r) => {
    const n = (r.user.match(/^class\[\d+\]/gm) ?? []).length;
    return { text: JSON.stringify({ opening: "Please fix these.", items: Array.from({ length: n }, (_, i) => ({ class: i + 1, text: "Fix it." })) }) };
  };
  const gateway = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay: 50, clients: fake.clients() });
  const drafted = await draftNote(db, gateway, "demo", A, three.id, { capPerDay: 1, now: T0 });
  assert.ok(drafted.ok && drafted.note.source === "ai");
  const user = fake.received[0]!.user;
  assert.ok(!user.includes("package-lock.json") && !user.includes("styles/vendor"), "hidden files are never named to the model, not even in a reason");
  assert.match(user, /rule "lock-file", worth a look, 1 place\n {2}reason: \(about files the model is not shown\)\n {2}and 1 in files the model is not shown/);
  assert.match(drafted.note.text, /package-lock\.json/, "the note to the agent still cites them: the agent sees its own code");

  // A different set of flags is a new draft; past the cap it comes from the rules, and nothing is called.
  await answerFlag(db, "demo", A, { flagId: (await flagsOf(db, three.id)).find((f) => f.ruleId === "ci")!.id, answer: "wrong", word: null }, T0);
  const capped = await draftNote(db, gateway, "demo", A, three.id, { capPerDay: 1, now: T0 });
  assert.ok(capped.ok);
  assert.deepEqual([capped.note.source, capped.note.why], ["rules", "cap"]);
  assert.equal(fake.received.length, 1);
  // B has a cap of their own, and their flag set is the one already drafted: a cache hit.
  const forB = await draftNote(db, gateway, "demo", B, three.id, { capPerDay: 1, now: T0 });
  assert.ok(forB.ok && forB.note.source === "ai" && forB.note.text === drafted.note.text);
  assert.equal(fake.received.length, 1);

  // An earlier note cites the lock file to the agent; shown again to the model, the name is replaced.
  const lockFlag = (await flagsOf(db, three.id)).find((f) => f.ruleId === "lock-file")!;
  const [d] = await db.insert(decisions).values({ workspaceId: "demo", runId: three.id, sessionId: three.latestSessionId, actorKind: "visitor", actorId: VISITOR_A, action: "send_back", detail: {} }).returning();
  await db.insert(sendBacks).values({ runId: three.id, decisionId: d!.id, round: 1, note: "1. Put the lock file back. (package-lock.json)\n2. Remove the log. (styles/vendor/x.js line 2)", flagIds: [lockFlag.id], state: "replayed" });
  fake.respond = (r) => {
    const n = (r.user.match(/^class\[\d+\]/gm) ?? []).length;
    return { text: JSON.stringify({ opening: "Please fix these.", items: Array.from({ length: n }, (_, i) => ({ class: i + 1, text: "Fix it." })) }) };
  };
  const round2 = await draftNote(db, gateway, "demo", A, three.id, { capPerDay: 10, now: T0 });
  assert.ok(round2.ok && round2.note.source === "ai" && !round2.note.flagIds.includes(lockFlag.id));
  const user2 = fake.received.at(-1)!.user;
  assert.match(user2, /<already_sent>\nnote\[1\] 1\. Put the lock file back\. \(\(a file not shown\)\)/);
  assert.ok(!user2.includes("package-lock.json") && !user2.includes("styles/vendor"), "an earlier note never names a hidden file to the model");

  // A malformed answer twice: the rules draft, said so.
  fake.respond = () => ({ text: "not json" });
  const bad = await draftNote(db, gateway, "demo", B, (await runOf(db, "demo", 2)).id, { capPerDay: 5, now: T0 });
  assert.ok(bad.ok);
  assert.deepEqual([bad.note.source, bad.note.why], ["rules", "unavailable"]);
});

test("parseNote takes exactly one item per class, in order, and cuts over-long text", () => {
  const ok = parseNote(JSON.stringify({ opening: " Fix\nthese. ", items: [{ class: 1, text: "a" }, { class: 2, text: "b".repeat(400) }] }), 2);
  assert.deepEqual(ok && [ok.opening, ok.items[0], ok.items[1]!.length], ["Fix these.", "a", 300]);
  assert.equal(parseNote(JSON.stringify({ opening: "x", items: [{ class: 1, text: "a" }] }), 2), null, "one item missing");
  assert.equal(parseNote(JSON.stringify({ opening: "x", items: [{ class: 2, text: "a" }, { class: 1, text: "b" }] }), 2), null, "out of order");
  assert.equal(parseNote(JSON.stringify({ opening: "", items: [{ class: 1, text: "a" }] }), 1), null);
  assert.equal(parseNote("```json\n" + JSON.stringify({ opening: "x", items: [{ class: 1, text: "a" }] }) + "\n```", 1)?.opening, "x");
  assert.equal(refText({ file: "*", start: null, end: null, side: "new" }), "the whole change");
  assert.equal(refText({ file: "yarn.lock", start: null, end: null, side: "new" }), "yarn.lock");
});

test("done when: a live send-back is refused by 409 active_session_exists, by the daily cap and by 429, each with a plain message", async () => {
  const { db, api } = await seedMorning(fake, "live");
  const cookie = await signedIn(db);
  const one = await runOf(db, "live", 1);
  const two = await runOf(db, "live", 2);
  const send = (runId: string, env = liveEnv({ CAP_SENDBACKS_PER_DAY: "1" })) =>
    handleAct(post({ workspace: "live", action: "send_back", runId, note: "Please put the test back.\n\nThanks." }, cookie), actDeps(db, api, env));
  const posts = () => api.calls.filter((c) => c.method === "POST").length;
  const refusal = async (res: Response) => [res.status, ((await res.json()) as { error: string; message: string })] as const;

  // Off unless SENDBACKS_ON: nothing reaches the API.
  const [offStatus, off] = await refusal(await send(one.id, { get: () => undefined }));
  assert.deepEqual([offStatus, off.error, off.message], [409, "sendbacks_off", SENDBACK_MESSAGES.sendbacks_off]);
  assert.equal(posts(), 0);

  // 409 active_session_exists: stored as refused, the slot given back, the plain message shown.
  api.inject.set("POST /agent_runners/seed-1/sessions", { status: 409, error_code: "active_session_exists" });
  const [busyStatus, busy] = await refusal(await send(one.id));
  assert.deepEqual([busyStatus, busy.error, busy.message], [409, "busy", "The agent is still working on this run. Send back when it's done."]);
  assert.equal(posts(), 1, "one call, never retried");

  // 429 concurrency_limit_reached and a plain 429.
  api.inject.set("POST /agent_runners/seed-1/sessions", { status: 429, error_code: "concurrency_limit_reached" });
  const [slotsStatus, slots] = await refusal(await send(one.id));
  assert.deepEqual([slotsStatus, slots.error, slots.message], [429, "slots_full", ERROR_MESSAGES.slots_full]);
  api.inject.set("POST /agent_runners/seed-1/sessions", { status: 429 });
  const [rateStatus, rate] = await refusal(await send(one.id));
  assert.deepEqual([rateStatus, rate.error, rate.message], [429, "rate_limited", "Netlify's API is busy. Try again in a minute."]);
  assert.equal(posts(), 3);
  const refused = await db.select().from(sendBacks).where(eq(sendBacks.runId, one.id));
  assert.deepEqual(refused.map((s) => [s.state, s.refusalCode]), [["refused", "busy"], ["refused", "slots_full"], ["refused", "rate_limited"]]);
  assert.equal((await runOf(db, "live", 1)).sendBacks, 0, "a refusal is not a round");

  // The cap is 1 a day: the refusals gave their slots back, so this one starts, and the next is refused before any call.
  const started = await send(one.id);
  assert.equal(started.status, 200);
  const body = (await started.json()) as { sendBack: { round: number; state: string; flagIds: string[] } };
  assert.deepEqual([body.sendBack.round, body.sendBack.state, body.sendBack.flagIds.length], [1, "started", 2]);
  const call = api.calls.filter((c) => c.method === "POST").at(-1)!;
  assert.equal(call.path, "/agent_runners/seed-1/sessions");
  assert.deepEqual(JSON.parse(call.body!), { prompt: "Please put the test back.\n\nThanks." }, "the note as the reviewer wrote it is the prompt");
  assert.equal((await runOf(db, "live", 1)).sendBacks, 1);
  const [capStatus, cap] = await refusal(await send(two.id));
  assert.deepEqual([capStatus, cap.error, cap.message], [429, "daily_cap", SENDBACK_MESSAGES.daily_cap]);
  assert.equal(posts(), 4, "the cap refuses before calling the API");

  // The started send-back's flags are sent: a second send-back on run 1 has nothing new to send.
  const [nothingStatus, nothing] = await refusal(await send(one.id, liveEnv({ CAP_SENDBACKS_PER_DAY: "5" })));
  assert.deepEqual([nothingStatus, nothing.error], [409, "nothing_to_send"]);

  // Only the reviewer: a visitor's cookie, or none, is refused before anything.
  const anon = await handleAct(post({ workspace: "live", action: "send_back", runId: two.id, note: "x" }), actDeps(db, api));
  assert.equal(anon.status, 401);
  const mine = (await (await handleMine(new Request(`https://overnight.example/api/mine?workspace=live&run=${one.id}`, { headers: { cookie } }), { db: async () => db, env: liveEnv({ CAP_SENDBACKS_PER_DAY: "1" }), now: T0 })).json()) as { sendBacksOn: boolean; sendBacksLeft: number; sendBacks: { state: string }[] };
  assert.deepEqual([mine.sendBacksOn, mine.sendBacksLeft, mine.sendBacks.map((s) => s.state)], [true, 0, ["refused", "refused", "refused", "started"]]);
});

test("a fourth round is refused, and a send-back checks its note before anything", async () => {
  const { db, api } = await seedMorning(fake, "live");
  const cookie = await signedIn(db);
  const one = await runOf(db, "live", 1);
  await db.update(runs).set({ sendBacks: 3 }).where(eq(runs.id, one.id));
  const res = await handleAct(post({ workspace: "live", action: "send_back", runId: one.id, note: "Again." }, cookie), actDeps(db, api));
  assert.equal(res.status, 409);
  assert.deepEqual((await res.json()) as object, { error: "rounds_used", message: "Three rounds: step back and rethink the approach." });
  for (const note of ["", "   ", "x".repeat(2001), 5, null]) {
    const r = await handleAct(post({ workspace: "live", action: "send_back", runId: one.id, note }, cookie), actDeps(db, api));
    assert.equal(r.status, 400);
    assert.equal(((await r.json()) as { error: string }).error, "bad_note");
  }
  assert.equal(api.calls.filter((c) => c.method === "POST").length, 0);
});

test("the demo plays the recorded follow-up for each visitor, and never calls the API", async () => {
  const { db, api } = await seedMorning(fake, "demo");
  await collectFollowUp(db, api, "demo", 1, "2026-12-11T05:00:00Z");
  const one = await runOf(db, "demo", 1);
  const [recorded] = await db.select().from(sessions).where(and(eq(sessions.runId, one.id), eq(sessions.recorded, true)));
  assert.ok(recorded, "the follow-up is stored as the run's recording");
  assert.notEqual(one.latestSessionId, recorded!.id, "the run itself hasn't reached it");
  assert.equal((await flagsOf(db, one.id)).filter((f) => f.sessionId === recorded!.id).length > 0, true);
  assert.equal(one.tier, "look_closely", "the recording's own flags don't change the run's tier");

  const deps = actDeps(db, null, { get: () => undefined });
  const send = (cookie?: string, runId = one.id) => handleAct(post({ workspace: "demo", action: "send_back", runId, note: "Please put the test back." }, cookie), deps);
  const first = await send();
  assert.equal(first.status, 200);
  const cookie = first.headers.get("set-cookie")!.split(";")[0]!;
  const played = (await first.json()) as { sendBack: { round: number; state: string; played: { n: number; claim: string; files: number } } };
  assert.deepEqual([played.sendBack.round, played.sendBack.state, played.sendBack.played.n, played.sendBack.played.claim, played.sendBack.played.files], [1, "replayed", 2, "Put the timeout back.", 1]);
  const again = await send(cookie);
  assert.equal(again.status, 409, "this visitor has sent every flag back");
  assert.equal(((await again.json()) as { error: string }).error, "nothing_to_send");
  const other = await send(`${VISITOR_COOKIE}=${VISITOR_B}`);
  assert.equal(other.status, 200, "the next visitor starts from the same morning");
  const noRecording = await send(`${VISITOR_COOKIE}=${VISITOR_B}`, (await runOf(db, "demo", 2)).id);
  assert.equal(noRecording.status, 409);
  assert.equal(((await noRecording.json()) as { error: string }).error, "no_recording");
  assert.deepEqual((await db.select().from(sendBacks)).map((s) => [s.state, s.netlifySessionId]), [["replayed", null], ["replayed", null]]);
  assert.equal((await runOf(db, "demo", 1)).sendBacks, 0);
});

test("the reviewer signs in with the passphrase: wrong tries lock it, a session is a hashed token, sign-out ends it", async () => {
  const { db } = await seedMorning(fake, "live");
  const now = new Date("2026-12-10T02:00:00Z");
  assert.deepEqual(await signIn(db, "x", undefined, now), { ok: false, code: "sign_in_off" });
  for (let i = 0; i < LOGIN_FAILS_MAX; i++) assert.deepEqual(await signIn(db, "wrong", "right passphrase", now), { ok: false, code: "wrong_passphrase" });
  assert.deepEqual(await signIn(db, "right passphrase", "right passphrase", now), { ok: false, code: "sign_in_locked" }, "five wrong tries lock it, even for the right one");
  assert.deepEqual(await signIn(db, "right passphrase", "right passphrase", new Date("2026-12-10T02:09:00Z")), { ok: false, code: "sign_in_locked" });
  const later = await signIn(db, "right passphrase", "right passphrase", new Date("2026-12-10T02:25:00Z"));
  assert.ok(later.ok);
  assert.match(later.setCookie, new RegExp(`^${REVIEWER_COOKIE}=[A-Za-z0-9_-]{43}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=43200$`));
  const token = later.setCookie.split(";")[0]!.split("=")[1]!;
  const [row] = await db.select().from(reviewerSessions);
  assert.equal(row!.tokenHash, tokenHash(token), "only the hash is stored");

  // Through the route.
  const env = { get: (k: string) => (k === "OVERNIGHT_REVIEWER_PASSPHRASE" ? "right passphrase" : undefined) };
  const deps = { db: async () => db, env, api: () => assert.fail("no API"), now: new Date("2026-12-10T02:30:00Z") };
  assert.equal((await handleAct(post({ workspace: "demo", action: "sign_in", passphrase: "right passphrase" }), deps)).status, 400, "live only");
  assert.equal((await handleAct(post({ workspace: "live", action: "sign_in", passphrase: "" }), deps)).status, 400);
  assert.equal((await handleAct(post({ workspace: "live", action: "sign_in", passphrase: "p".repeat(201) }), deps)).status, 400);
  const wrong = await handleAct(post({ workspace: "live", action: "sign_in", passphrase: "nope" }), deps);
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers.get("set-cookie"), null);
  const ok = await handleAct(post({ workspace: "live", action: "sign_in", passphrase: "right passphrase" }), deps);
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get("set-cookie")!.split(";")[0]!;
  const out = await handleAct(post({ workspace: "live", action: "sign_out" }, cookie), deps);
  assert.match(out.headers.get("set-cookie")!, /Max-Age=0/);
  assert.equal((await db.select().from(reviewerSessions)).length, 1, "the session's row is gone; the earlier one stays until it expires");
});

test("start over expires the demo visitor's cookie, touches no row, and is the demo's only", async () => {
  const deps = { db: async () => assert.fail("no database"), env: { get: () => undefined }, api: () => assert.fail("no API"), now: T0 };
  const out = await handleAct(post({ workspace: "demo", action: "start_over" }, `${VISITOR_COOKIE}=11111111-1111-4111-8111-111111111111`), deps);
  assert.equal(out.status, 200);
  assert.deepEqual(await out.json(), { startedOver: true });
  assert.equal(out.headers.get("set-cookie"), `${VISITOR_COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  const live = await handleAct(post({ workspace: "live", action: "start_over" }), deps);
  assert.equal(live.status, 400);
  assert.equal((await live.json()).error, "demo_only");
  assert.equal(live.headers.get("set-cookie"), null);
});

test("the ai route checks its body and who is asking, and drafts from the rules with no gateway", async () => {
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  const deps = { db: async () => db, env: { get: () => undefined }, gateway: () => null, now: T0 };
  const ask = (body: unknown, opts: { type?: string; cookie?: string } = {}) =>
    handleNote(new Request("https://overnight.example/api/ai/note", { method: "POST", headers: { "content-type": opts.type ?? "application/json", ...(opts.cookie ? { cookie: opts.cookie } : {}) }, body: JSON.stringify(body) }), deps);
  assert.equal((await ask({ workspace: "demo", runId: one.id }, { type: "text/plain" })).status, 415);
  assert.equal((await ask({ workspace: "x", runId: one.id })).status, 400);
  assert.equal((await ask({ workspace: "demo", runId: "nope" })).status, 400);
  assert.equal((await ask({ workspace: "live", runId: one.id })).status, 401);
  assert.equal((await ask({ workspace: "demo", runId: "33333333-3333-4333-8333-333333333333" })).status, 404);
  const res = await ask({ workspace: "demo", runId: one.id });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.match(res.headers.get("set-cookie")!, new RegExp(`^${VISITOR_COOKIE}=`));
  const body = (await res.json()) as { note: { source: string; text: string; classes: { ruleId: string }[] } };
  assert.equal(body.note.source, "rules");
  assert.deepEqual(body.note.classes.map((c) => c.ruleId), ["test-deleted", "auth-path"]);
  const nine = await runOf(db, "demo", 9);
  const clean = await ask({ workspace: "demo", runId: nine.id }, { cookie: `${VISITOR_COOKIE}=${VISITOR_A}` });
  assert.equal(clean.status, 409, "a run with no flags has nothing to send back");
  assert.equal((await db.select().from(sites)).length, 1);
});
