// The collector against a fake of the API and a real Postgres (PGlite), Phase 2, task 3: a night with
// new runs, a quiet night, a failed run, a run still going, a huge diff, an expired token, and a second
// collection of the same night that adds nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { createAgentRunners } from "../netlify/lib/agent-runners.mts";
import { openCollection, runCollection } from "../netlify/lib/collector.mts";
import { handleBackground, handleScheduled, KEY_HEADER } from "../netlify/lib/collect-handlers.mts";
import { DIFF_MAX_BYTES } from "../netlify/lib/limits.mts";
import { collections, diffs, flags, runs, sessions, sites } from "../netlify/lib/schema.mts";
import type { Db } from "../netlify/lib/db.mts";
import { FakeAgentRunners, noSleep } from "./helpers/fake-agent-runners.mts";
import { testDb } from "./helpers/db.mts";
import { fileDiff } from "./helpers/diffs.mts";

const NIGHT = new Date("2026-12-09T00:00:00Z"); // 8 AM Manila
const EVENING = "2026-12-08T14:00:00Z";
const seed = (name: string) => readFile(new URL(`./fixtures/seed-diffs/${name}.diff`, import.meta.url), "utf8");

async function setup() {
  const { db, client } = await testDb();
  const api = new FakeAgentRunners();
  const ar = createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep });
  const [site] = await db.insert(sites).values({
    workspaceId: "live", netlifySiteId: "site-1", netlifyAccountId: "acct-1", name: "Pinecone & Parol",
    productionUrl: "https://overnight-sample-pim.netlify.app", rules: { sensitivePaths: ["src/auth/**"], excludedPaths: ["styles/vendor/**"], notes: [] },
  }).returning();
  const collect = async (now = NIGHT) => {
    const opened = await openCollection(db, "live", now);
    assert.ok(opened, "a collection opens");
    return runCollection(db, ar, opened.id, () => now);
  };
  return { db, client, api, ar, site: site!, collect };
}
const count = async (db: Db, table: typeof runs | typeof sessions | typeof flags | typeof diffs) => (await db.select().from(table)).length;

test("a night with new runs: runs, sessions, diffs and flags are stored, and the collection says so", async () => {
  const { db, client, api, collect } = await setup();
  api.addRun({
    id: "run-1", site_id: "site-1", account_id: "acct-1", created_at: EVENING, title: "Restyle the login form", diff: await seed("01-restyle-login"),
    latest_session_deploy_url: "https://run-1--overnight-sample-pim.netlify.app",
    sessions: [{ id: "s-1", state: "done", prompt: "Restyle the login form.", result: "I only restyled the login form.", agent_config: { agent: "claude", model: "a-model" }, usage: { total_credits_cost: 3.25 } }],
  });
  api.addRun({
    id: "run-4", site_id: "site-1", account_id: "acct-1", created_at: EVENING, diff: await seed("04-newsletter"),
    sessions: [{ id: "s-4", state: "done", prompt: 'Write the key as const MAILING_API_KEY = "not-a-real-key-000000000000";', result: "The key is read from an environment variable." }],
  });
  const outcome = await collect();
  assert.deepEqual(outcome, { state: "done", counts: { runsSeen: 2, runsNew: 2, sessionsNew: 2 } });

  const [run1] = await db.select().from(runs).where(eq(runs.netlifyRunId, "run-1"));
  assert.deepEqual([run1!.state, run1!.title, run1!.previewUrl, run1!.workspaceId, run1!.status, run1!.tier], ["done", "Restyle the login form", "https://run-1--overnight-sample-pim.netlify.app/", "live", "open", "look_closely"]);
  const [s1] = await db.select().from(sessions).where(eq(sessions.id, run1!.latestSessionId!));
  assert.deepEqual([s1!.n, s1!.claim, s1!.agent, s1!.model, s1!.credits, s1!.isSendBack], [1, "I only restyled the login form.", "claude", "a-model", "3.2500", false]);
  const ruleIds = (await db.select().from(flags).where(eq(flags.runId, run1!.id))).map((f) => f.ruleId).sort();
  assert.deepEqual(ruleIds, ["auth-path", "test-deleted"]);

  // Run 4's planted key is in neither the stored diff nor the stored prompt.
  const everything = JSON.stringify(await client.query("select * from diffs")) + JSON.stringify(await client.query("select * from sessions"));
  assert.ok(!everything.includes("not-a-real-key"));
  const [c] = await db.select().from(collections);
  assert.deepEqual([c!.state, c!.runsSeen, c!.runsNew, c!.sessionsNew, c!.errorCode], ["done", 2, 2, 2, null]);
  await client.close();
});

test("a quiet night ends done with nothing new", async () => {
  const { client, collect } = await setup();
  assert.deepEqual(await collect(), { state: "done", counts: { runsSeen: 0, runsNew: 0, sessionsNew: 0 } });
  await client.close();
});

test("a failed run and a cancelled run are stored with their state, and their sessions aren't read", async () => {
  const { db, client, api, collect } = await setup();
  api.addRun({ id: "bad", site_id: "site-1", account_id: "acct-1", created_at: EVENING, state: "error", sessions: [{ id: "x", state: "error" }] });
  api.addRun({ id: "stop", site_id: "site-1", account_id: "acct-1", created_at: EVENING, state: "cancelled" });
  await collect();
  assert.deepEqual((await db.select().from(runs).orderBy(runs.netlifyRunId)).map((r) => [r.netlifyRunId, r.state]), [["bad", "error"], ["stop", "cancelled"]]);
  assert.equal(await count(db, sessions), 0);
  assert.ok(!api.calls.some((c) => c.path.endsWith("/sessions") || c.path.endsWith("/diff")));
  await client.close();
});

test("a run still going is stored as waiting, then read again by ID once it is done", async () => {
  const { db, client, api, collect } = await setup();
  const run = api.addRun({ id: "slow", site_id: "site-1", account_id: "acct-1", created_at: EVENING, state: "running", sessions: [{ id: "s", state: "running" }] });
  await collect();
  assert.equal((await db.select().from(runs))[0]!.state, "running");
  assert.equal(await count(db, sessions), 0);

  run.state = "done";
  run.sessions[0]!.state = "done";
  run.diff = await seed("06-snow");
  const outcome = await collect(new Date("2026-12-10T00:00:00Z")); // the next morning: "slow" is outside its window
  assert.deepEqual(outcome, { state: "done", counts: { runsSeen: 1, runsNew: 0, sessionsNew: 1 } });
  assert.ok(api.calls.some((c) => c.path === "/agent_runners/slow"));
  assert.deepEqual((await db.select().from(flags)).map((f) => f.ruleId), ["debug-left"]);
  await client.close();
});

test("a huge diff is stored trimmed on a file boundary and marked not fully read", async () => {
  const { db, client, api, collect } = await setup();
  const file = (i: number) => fileDiff(`src/big${i}.js`, Array.from({ length: 900 }, (_, j) => `+const line${j} = ${"1".repeat(60)};`), { status: "added" });
  const raw = Array.from({ length: 3 }, (_, i) => file(i)).join("");
  assert.ok(raw.length > DIFF_MAX_BYTES);
  api.addRun({ id: "big", site_id: "site-1", account_id: "acct-1", created_at: EVENING, diff: raw, sessions: [{ id: "s", state: "done" }] });
  await collect();
  const [d] = await db.select().from(diffs);
  assert.equal(d!.fullyRead, false);
  assert.equal(d!.bytesReceived, raw.length);
  assert.ok(Buffer.byteLength(d!.text) <= DIFF_MAX_BYTES);
  assert.deepEqual(d!.files.map((f) => f.read), [true, false, false]);
  assert.ok((await db.select().from(flags)).some((f) => f.ruleId === "large-change"), "the scanner still read every file");
  await client.close();
});

test("a run with no changes (404) is stored with an empty diff", async () => {
  const { db, client, api, collect } = await setup();
  api.addRun({ id: "none", site_id: "site-1", account_id: "acct-1", created_at: EVENING, diff: null, sessions: [{ id: "s", state: "done", result: "Nothing needed changing." }] });
  await collect();
  const [d] = await db.select().from(diffs);
  assert.deepEqual([d!.text, d!.files, d!.fullyRead], ["", [], true]);
  await client.close();
});

test("an expired token fails the collection with its code and stores nothing", async () => {
  const { db, client } = await setup();
  const api2 = new FakeAgentRunners("another-token");
  const ar2 = createAgentRunners({ token: "expired", fetch: api2.fetch, sleep: noSleep });
  const opened = await openCollection(db, "live", NIGHT);
  const outcome = await runCollection(db, ar2, opened!.id, () => NIGHT);
  assert.deepEqual(outcome, { state: "failed", errorCode: "token_expired", counts: { runsSeen: 0, runsNew: 0, sessionsNew: 0 } });
  const [c] = await db.select().from(collections);
  assert.deepEqual([c!.state, c!.errorCode], ["failed", "token_expired"]);
  assert.equal(await count(db, runs), 0);
  await client.close();
});

test("a second collection of the same night adds nothing", async () => {
  const { db, client, api, ar, collect } = await setup();
  api.addRun({ id: "run-5", site_id: "site-1", account_id: "acct-1", created_at: EVENING, diff: await seed("05-flaky-cart"), sessions: [{ id: "s-5", state: "done" }] });
  await collect();
  const before = [await count(db, runs), await count(db, sessions), await count(db, diffs), await count(db, flags)];
  assert.equal(await openCollection(db, "live", NIGHT), null, "one collection a day");
  const [c] = await db.select().from(collections);
  assert.deepEqual(await runCollection(db, ar, c!.id), { state: "skipped" }, "a finished collection can't run again");
  // The same night collected again (the next day's collection, its window moved back over this night)
  // finds the same run and session, and adds no row.
  const second = await openCollection(db, "live", new Date("2026-12-10T00:00:00Z"));
  await db.update(collections).set({ from: new Date("2026-12-08T00:00:00Z") }).where(eq(collections.id, second!.id));
  const outcome = await runCollection(db, ar, second!.id);
  assert.deepEqual(outcome, { state: "done", counts: { runsSeen: 1, runsNew: 0, sessionsNew: 0 } });
  assert.deepEqual([await count(db, runs), await count(db, sessions), await count(db, diffs), await count(db, flags)], before);
  await client.close();
});

test("a session added later (a send-back) is reviewed on its own diff", async () => {
  const { db, client, api, collect } = await setup();
  const run = api.addRun({ id: "run-1", site_id: "site-1", account_id: "acct-1", created_at: EVENING, diff: await seed("01-restyle-login"), sessions: [{ id: "s-1", state: "done" }] });
  await collect();
  const fix = fileDiff("src/auth/session.js", ["-export const SESSION_TIMEOUT_MINUTES = 60 * 24 * 7;", "+export const SESSION_TIMEOUT_MINUTES = 30;"], { oldStart: 3, newStart: 3 });
  run.sessions.push({ id: "s-2", state: "done", result_diff: fix, prompt: "Please keep the timeout at 30." });
  // The run was created before the next window, so it is found again only if still waiting; here we
  // collect it as listed (a send-back's run is re-read in Phase 4). Move its creation into the window.
  run.created_at = "2026-12-09T12:00:00Z";
  await collect(new Date("2026-12-10T00:00:00Z"));
  const rows = await db.select().from(sessions).orderBy(sessions.n);
  assert.deepEqual(rows.map((s) => [s.netlifySessionId, s.n, s.isSendBack]), [["s-1", 1, false], ["s-2", 2, true]]);
  const second = (await db.select().from(flags).where(eq(flags.sessionId, rows[1]!.id))).map((f) => [f.ruleId, f.file]);
  assert.deepEqual(second, [["auth-path", "src/auth/session.js"]]);
  const [r] = await db.select().from(runs);
  assert.equal(r!.latestSessionId, rows[1]!.id);
  await client.close();
});

test("the scheduled function is off by default, needs the internal key, and opens one collection a day", async () => {
  const { db, client } = await setup();
  const env = (vars: Record<string, string>) => ({ get: (k: string) => vars[k] });
  const req = new Request("https://deploy-permalink--overnight-pim.netlify.app/.netlify/functions/collect", { method: "POST" });
  const calls: { url: string; headers: Headers; body: string }[] = [];
  const fakeFetch = (status: number) => (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), body: String(init?.body) });
    return new Response(null, { status });
  }) as typeof fetch;

  assert.equal(await handleScheduled(req, { env: env({}), db: async () => db, fetch: fakeFetch(202), now: NIGHT }), "off");
  assert.equal(await handleScheduled(req, { env: env({ COLLECT_ON: "true" }), db: async () => db, fetch: fakeFetch(202), now: NIGHT }), "no_internal_key");
  const on = env({ COLLECT_ON: "true", OVERNIGHT_INTERNAL_KEY: "k".repeat(32) });
  assert.equal(await handleScheduled(req, { env: on, db: async () => db, fetch: fakeFetch(202), now: NIGHT }), "handed_over");
  assert.equal(calls[0]!.url, "https://deploy-permalink--overnight-pim.netlify.app/api/collect/run", "its own deploy's origin");
  assert.equal(calls[0]!.headers.get(KEY_HEADER), "k".repeat(32));
  assert.equal(await handleScheduled(req, { env: on, db: async () => db, fetch: fakeFetch(202), now: NIGHT }), "already_opened");

  // Behind team login the handover gets 401 (spike 5): the collection says so.
  assert.equal(await handleScheduled(req, { env: on, db: async () => db, fetch: fakeFetch(401), now: new Date("2026-12-10T00:00:00Z") }), "handover_401");
  const failed = (await db.select().from(collections)).find((c) => c.day === "2026-12-10")!;
  assert.deepEqual([failed.state, failed.errorCode], ["failed", "handover_unauthorized"]);
  await client.close();
});

test("the background function refuses a wrong key or body and runs a queued collection once", async () => {
  const { db, client, api, ar } = await setup();
  api.addRun({ id: "r", site_id: "site-1", account_id: "acct-1", created_at: EVENING, diff: await seed("09-banner"), sessions: [{ id: "s", state: "done" }] });
  const key = "k".repeat(32);
  // The morning briefing by email, on, to one configured address through a fake Resend.
  const vars: Record<string, string> = { OVERNIGHT_INTERNAL_KEY: key, BRIEFING_EMAIL_ON: "true", RESEND_API_KEY: "re_test_key", BRIEFING_EMAIL_TO: "pim@example.com", BRIEFING_EMAIL_FROM: "Overnight <briefing@example.com>", URL: "https://overnight.example" };
  const emails: Request[] = [];
  const emailFetch = (async (input: RequestInfo | URL, init?: RequestInit) => { emails.push(new Request(input, init)); return new Response(JSON.stringify({ id: "e1" }), { status: 200, headers: { "content-type": "application/json" } }); }) as typeof fetch;
  const deps = { env: { get: (k: string) => vars[k] }, db: async () => db, api: () => ar, emailFetch };
  const opened = await openCollection(db, "live", NIGHT);
  const post = (headers: Record<string, string>, body: string) => new Request("https://x.test/api/collect/run", { method: "POST", headers, body });
  const json = { "content-type": "application/json" };
  assert.equal(await handleBackground(post({ ...json, [KEY_HEADER]: "wrong" }, JSON.stringify({ collectionId: opened!.id })), deps), "refused");
  assert.equal(await handleBackground(post({ ...json }, JSON.stringify({ collectionId: opened!.id })), deps), "refused");
  assert.equal(await handleBackground(post({ ...json, [KEY_HEADER]: key }, JSON.stringify({ collectionId: "'; drop table runs; --" })), deps), "refused");
  assert.equal(await handleBackground(post({ ...json, [KEY_HEADER]: key }, "x".repeat(2000)), deps), "refused");
  assert.equal(await count(db, runs), 0);
  const ok = await handleBackground(post({ ...json, [KEY_HEADER]: key }, JSON.stringify({ collectionId: opened!.id })), deps);
  assert.equal(typeof ok === "object" && ok.state, "done");
  const retry = await handleBackground(post({ ...json, [KEY_HEADER]: key }, JSON.stringify({ collectionId: opened!.id })), deps);
  assert.deepEqual(retry, { state: "skipped" }, "a retried background call does nothing");
  assert.equal(emails.length, 1, "the live morning's briefing, once, after the good collection");
  assert.deepEqual((await emails[0]!.json()).to, ["pim@example.com"]);
  await client.close();
});
