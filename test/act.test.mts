// Every flag answered (Phase 4, task 2): a run with an open flag can't be approved, and each answer is
// stored with who, when and the flag's rule. The act route's checks, the visitor cookie, the reviewer's
// session in the live workspace, and the actor's own reads. The stand-in seed runs collected end to end
// (fake API, fake gateway, real Postgres); no network, token or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { answerFlag, handleAct, handleMine, openFlags, type MyAnswer } from "../netlify/lib/act.mts";
import { REVIEWER_COOKIE, tokenHash, VISITOR_COOKIE } from "../netlify/lib/actors.mts";
import { ANSWER_WORD_MAX } from "../netlify/lib/limits.mts";
import { answers, decisions, flags, reviewerSessions, runs, sendBacks } from "../netlify/lib/schema.mts";
import type { Db } from "../netlify/lib/db.mts";
import { FakeGateway } from "./helpers/fake-gateway.mts";
import { seedMorning } from "./helpers/seed-morning.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const runOf = async (db: Db, workspace: string, n: number) =>
  (await db.select().from(runs).where(and(eq(runs.workspaceId, workspace), eq(runs.netlifyRunId, `seed-${n}`))))[0]!;
const flagsOf = (db: Db, runId: string) => db.select().from(flags).where(eq(flags.runId, runId));
const VISITOR_A = "11111111-1111-4111-8111-111111111111";
const VISITOR_B = "22222222-2222-4222-8222-222222222222";

const noEnv = { get: () => undefined };
const deps = (db: Db, now?: Date) => ({ db: async () => db, env: noEnv, api: () => assert.fail("no Agent Runners call here"), now });

function post(body: unknown, opts: { cookie?: string; type?: string; raw?: string } = {}) {
  return new Request("https://overnight.example/api/act", {
    method: "POST",
    headers: { "content-type": opts.type ?? "application/json", ...(opts.cookie ? { cookie: opts.cookie } : {}) },
    body: opts.raw ?? JSON.stringify(body),
  });
}

test("done when: a run with an open flag can't be approved until every flag is answered, each answer with who, when and its rule", async () => {
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  const [a, b] = await flagsOf(db, one.id);
  const visitor = { kind: "visitor" as const, id: VISITOR_A };
  assert.deepEqual((await openFlags(db, "demo", visitor, one.id))!.sort(), [a!.id, b!.id].sort(), "both flags open at first");

  const at = new Date("2026-12-10T01:02:03Z");
  const first = await answerFlag(db, "demo", visitor, { flagId: a!.id, answer: "intentional", word: "new look" }, at);
  assert.ok(first.ok);
  assert.deepEqual(first.open, [b!.id], "still one open flag: no approval yet");
  const second = await answerFlag(db, "demo", visitor, { flagId: b!.id, answer: "wrong", word: null }, at);
  assert.ok(second.ok);
  assert.deepEqual(second.open, [], "every flag answered: the gate opens");

  const stored = await db.select({ a: answers, rule: flags.ruleId }).from(answers).innerJoin(flags, eq(flags.id, answers.flagId));
  assert.equal(stored.length, 2);
  for (const { a: row, rule } of stored) {
    assert.deepEqual([row.workspaceId, row.actorKind, row.actorId, row.createdAt.toISOString()], ["demo", "visitor", VISITOR_A, at.toISOString()]);
    assert.ok([a!.ruleId, b!.ruleId].includes(rule), "the flag's rule, through the flag");
  }
  assert.equal((await db.select().from(decisions)).length, 0, "a first answer is not a change");

  // A run with no flags has nothing to answer.
  const ten = await runOf(db, "demo", 10);
  assert.deepEqual(await openFlags(db, "demo", visitor, ten.id), []);
  // Another workspace's run is not this workspace's to open.
  assert.equal(await openFlags(db, "live", visitor, one.id), null);
});

test("a changed answer replaces the old one and is kept in the audit trail; a cleared flag can't be answered", async () => {
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  const [a] = await flagsOf(db, one.id);
  const visitor = { kind: "visitor" as const, id: VISITOR_A };
  await answerFlag(db, "demo", visitor, { flagId: a!.id, answer: "intentional", word: null });
  await answerFlag(db, "demo", visitor, { flagId: a!.id, answer: "doesnt_matter", word: "cosmetic" });
  await answerFlag(db, "demo", visitor, { flagId: a!.id, answer: "doesnt_matter", word: "cosmetic" });
  const rows = await db.select().from(answers);
  assert.deepEqual(rows.map((r) => [r.answer, r.word]), [["doesnt_matter", "cosmetic"]]);
  const trail = await db.select().from(decisions);
  assert.equal(trail.length, 1, "a repeat of the same answer isn't a change");
  assert.deepEqual([trail[0]!.action, trail[0]!.actorKind, trail[0]!.actorId, trail[0]!.runId, trail[0]!.sessionId], ["answer_changed", "visitor", VISITOR_A, one.id, one.latestSessionId]);
  assert.deepEqual(trail[0]!.detail, { flagId: a!.id, ruleId: a!.ruleId, from: { answer: "intentional", word: null }, to: { answer: "doesnt_matter", word: "cosmetic" } });

  const [sb] = await db.insert(sendBacks).values({ runId: one.id, round: 1, note: "x", flagIds: [a!.id], state: "checked" }).returning();
  await db.update(flags).set({ clearedBy: sb!.id }).where(eq(flags.id, a!.id));
  assert.deepEqual(await answerFlag(db, "demo", visitor, { flagId: a!.id, answer: "wrong", word: null }), { ok: false, code: "flag_cleared" });
  assert.ok(!(await openFlags(db, "demo", visitor, one.id))!.includes(a!.id), "a cleared flag is never open");
});

test("two visitors' answers are kept apart", async () => {
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  const [a, b] = await flagsOf(db, one.id);
  await answerFlag(db, "demo", { kind: "visitor", id: VISITOR_A }, { flagId: a!.id, answer: "wrong", word: null });
  await answerFlag(db, "demo", { kind: "visitor", id: VISITOR_A }, { flagId: b!.id, answer: "wrong", word: null });
  assert.deepEqual(await openFlags(db, "demo", { kind: "visitor", id: VISITOR_A }, one.id), []);
  assert.equal((await openFlags(db, "demo", { kind: "visitor", id: VISITOR_B }, one.id))!.length, 2, "B's run is untouched by A's answers");
});

test("the route checks every field before writing, sets the visitor cookie only with a stored answer, and keeps it", async () => {
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  const [a] = await flagsOf(db, one.id);
  const act = (req: Request) => handleAct(req, deps(db));
  const ok = { workspace: "demo", action: "answer", flagId: a!.id, answer: "intentional" };
  const refusals: [Request, number, string][] = [
    [post(ok, { type: "text/plain" }), 415, "bad_content_type"],
    [post(ok, { raw: JSON.stringify({ ...ok, word: "x".repeat(9000) }) }), 413, "too_large"],
    [post(ok, { raw: "{nope" }), 400, "bad_json"],
    [post(ok, { raw: "[1]" }), 400, "bad_json"],
    [post({ ...ok, workspace: "prod" }), 400, "bad_workspace"],
    [post({ ...ok, action: "merge" }), 400, "bad_action"],
    [post({ ...ok, action: "approve" }), 400, "bad_run_id"],
    [post({ ...ok, flagId: "x" }), 400, "bad_flag_id"],
    [post({ ...ok, answer: "fixed" }), 400, "fixed_by_send_back_only"],
    [post({ ...ok, answer: "maybe" }), 400, "bad_answer"],
    [post({ ...ok, word: "w".repeat(ANSWER_WORD_MAX + 1) }), 400, "bad_word"],
    [post({ ...ok, word: 5 }), 400, "bad_word"],
    [post({ ...ok, flagId: "33333333-3333-4333-8333-333333333333" }), 404, "not_found"],
    [post({ ...ok, workspace: "live" }), 401, "sign_in"],
  ];
  for (const [req, status, code] of refusals) {
    const res = await act(req);
    assert.equal(res.status, status, code);
    const body = (await res.json()) as { error: string; message: string };
    assert.equal(body.error, code);
    assert.ok(body.message.length > 0, `${code} has a plain message`);
    assert.equal(res.headers.get("set-cookie"), null, `${code}: no cookie for a refused request`);
  }
  assert.equal((await db.select().from(answers)).length, 0, "nothing written by any refused request");
  assert.equal((await act(new Request("https://overnight.example/api/act"))).status, 405);

  const res = await act(post({ ...ok, word: "  on\u0000 purpose\n " }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  const cookie = res.headers.get("set-cookie")!;
  assert.match(cookie, new RegExp(`^${VISITOR_COOKIE}=[0-9a-f-]{36}; Path=/api; HttpOnly; Secure; SameSite=Lax; Expires=Sun, 31 Jan 2027 00:00:00 GMT$`));
  const id = cookie.slice(VISITOR_COOKIE.length + 1, VISITOR_COOKIE.length + 37);
  const body = (await res.json()) as { answer: MyAnswer; open: string[] };
  assert.deepEqual([body.answer.answer, body.answer.word, body.answer.ruleId], ["intentional", "on purpose", a!.ruleId], "the word is cleaned: control characters out, one line, trimmed");
  assert.equal(body.open.length, 1);

  const again = await act(post({ ...ok, answer: "wrong" }, { cookie: `other=1; ${VISITOR_COOKIE}=${id}` }));
  assert.equal(again.status, 200);
  assert.equal(again.headers.get("set-cookie"), null, "a known visitor keeps their cookie");
  const rows = await db.select().from(answers);
  assert.deepEqual(rows.map((r) => [r.actorId, r.answer]), [[id, "wrong"]]);

  // A malformed cookie is ignored: the visitor gets a new ID, never the text they sent.
  const forged = await act(post(ok, { cookie: `${VISITOR_COOKIE}=pim` }));
  assert.equal(forged.status, 200);
  assert.ok(!forged.headers.get("set-cookie")!.includes("=pim;"));
});

test("the live workspace: only the reviewer's live session can answer; everyone reads the reviewer's answers", async () => {
  const { db } = await seedMorning(fake, "live");
  const one = await runOf(db, "live", 1);
  const [a] = await flagsOf(db, one.id);
  const act = (req: Request) => handleAct(req, deps(db, new Date("2026-12-10T02:00:00Z")));
  const ok = { workspace: "live", action: "answer", flagId: a!.id, answer: "intentional" };
  await db.insert(reviewerSessions).values([
    { tokenHash: tokenHash("good-token"), expiresAt: new Date("2026-12-10T12:00:00Z") },
    { tokenHash: tokenHash("old-token"), expiresAt: new Date("2026-12-10T01:00:00Z") },
  ]);
  assert.equal((await act(post(ok))).status, 401);
  assert.equal((await act(post(ok, { cookie: `${REVIEWER_COOKIE}=old-token` }))).status, 401, "an expired session");
  assert.equal((await act(post(ok, { cookie: `${REVIEWER_COOKIE}=guess` }))).status, 401);
  assert.equal((await act(post(ok, { cookie: `${VISITOR_COOKIE}=${VISITOR_A}` }))).status, 401, "a demo visitor can't act here");
  const res = await act(post(ok, { cookie: `${REVIEWER_COOKIE}=good-token` }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("set-cookie"), null);
  const [row] = await db.select().from(answers);
  assert.deepEqual([row!.actorKind, row!.actorId, row!.workspaceId], ["reviewer", "pim", "live"]);

  const mine = (cookie?: string) =>
    handleMine(new Request(`https://overnight.example/api/mine?workspace=live&run=${one.id}`, { headers: cookie ? { cookie } : {} }), { db: async () => db, env: noEnv, now: new Date("2026-12-10T02:00:00Z") });
  const anyone = (await (await mine()).json()) as { canAct: boolean; answers: MyAnswer[]; open: string[] };
  assert.equal(anyone.canAct, false);
  assert.deepEqual(anyone.answers.map((x) => x.flagId), [a!.id], "the live review is read-only for everyone");
  assert.equal(((await (await mine(`${REVIEWER_COOKIE}=good-token`)).json()) as { canAct: boolean }).canAct, true);
});

test("mine: a demo visitor with no cookie reads nothing and doesn't wake the database; with one, only their own answers", async () => {
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  const [a] = await flagsOf(db, one.id);
  const get = (q: string, cookie?: string, d: () => Promise<Db> = async () => db) => handleMine(new Request(`https://overnight.example/api/mine?${q}`, { headers: cookie ? { cookie } : {} }), { db: d, env: noEnv });
  const asleep = await get(`workspace=demo&run=${one.id}`, undefined, async () => assert.fail("no database for a visitor with no rows"));
  assert.deepEqual(await asleep.json(), { canAct: true, answers: [], open: null, decisions: [], sendBacks: [] });
  assert.equal(asleep.headers.get("cache-control"), "private, no-store");

  await answerFlag(db, "demo", { kind: "visitor", id: VISITOR_A }, { flagId: a!.id, answer: "wrong", word: null });
  const theirs = (await (await get(`workspace=demo&run=${one.id}`, `${VISITOR_COOKIE}=${VISITOR_A}`)).json()) as { answers: MyAnswer[]; open: string[] };
  assert.deepEqual(theirs.answers.map((x) => [x.flagId, x.answer]), [[a!.id, "wrong"]]);
  assert.equal(theirs.open.length, 1);
  const other = (await (await get(`workspace=demo&run=${one.id}`, `${VISITOR_COOKIE}=${VISITOR_B}`)).json()) as { answers: MyAnswer[] };
  assert.deepEqual(other.answers, [], "another visitor sees none of them");
  assert.equal((await get(`workspace=demo&run=nope`)).status, 400);
  assert.equal((await get(`workspace=x&run=${one.id}`)).status, 400);
  const live = await seedMorning(fake, "live");
  const liveRun = await runOf(live.db, "live", 1);
  assert.equal((await get(`workspace=demo&run=${liveRun.id}`, `${VISITOR_COOKIE}=${VISITOR_A}`, async () => live.db)).status, 404, "a live run isn't the demo's");
});
