// Caps and the cost guard (build plan, Phase 5, task 3). Done when: tests show each cap refusing with a
// plain message, the daily budget stopping gateway calls, and the rate-limit rules (listed in the Deploy
// Preview's post-processing; here, the functions' own config). Plus the demo pages served from the CDN
// cache, so a judge's visit doesn't wake the database. The seed runs collected end to end
// against the fakes: no network, token or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { handleAct } from "../netlify/lib/act.mts";
import { REVIEWER_COOKIE, tokenHash, VISITOR_COOKIE } from "../netlify/lib/actors.mts";
import { createAgentRunners } from "../netlify/lib/agent-runners.mts";
import { AI_MESSAGES, DEFAULT_CAP_NOTES_PER_VISITOR_PER_DAY, handleNote, notesCap } from "../netlify/lib/ai.mts";
import type { Db } from "../netlify/lib/db.mts";
import { createGateway, gatewayFromEnv } from "../netlify/lib/gateway.mts";
import type { Models } from "../netlify/lib/models.mts";
import { NOTE_WHY_MESSAGES, type Note } from "../netlify/lib/note.mts";
import { handleRead, morning } from "../netlify/lib/read.mts";
import { audits, budgetDays, flags, gatewayCalls, reviewerSessions, runs } from "../netlify/lib/schema.mts";
import { DEFAULT_CAP_SENDBACKS_PER_DAY, SENDBACK_MESSAGES } from "../netlify/lib/sendback.mts";
import { handleSent } from "../netlify/lib/sent.mts";
import { NOT_AUDITED, type ReviewStamp } from "../netlify/lib/stamp.mts";
import { reviewRun } from "../netlify/lib/review.mts";
import { handleTrends } from "../netlify/lib/trends.mts";
import { config as actConfig } from "../netlify/functions/act.mts";
import { config as aiConfig } from "../netlify/functions/ai.mts";
import { noSleep } from "./helpers/fake-agent-runners.mts";
import { FakeGateway, MODELS } from "./helpers/fake-gateway.mts";
import { seedMorning } from "./helpers/seed-morning.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const VISITOR = "33333333-3333-4333-8333-333333333333";
const T0 = new Date("2026-12-10T02:00:00Z");
const runOf = async (db: Db, workspace: string, n: number) =>
  (await db.select().from(runs).where(and(eq(runs.workspaceId, workspace), eq(runs.netlifyRunId, `seed-${n}`))))[0]!;
const refusal = async (res: Response) => [res.status, (await res.json()) as { error: string; message: string }] as const;
const env = (vars: Record<string, string> = {}) => ({ get: (k: string) => vars[k] });
const notePost = (body: unknown, cookie?: string) =>
  new Request("https://overnight.example/api/ai/note", { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
const actPost = (body: unknown, cookie?: string) =>
  new Request("https://overnight.example/api/act", { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
/** Writes one note a call, so a draft is a gateway call unless the cache or a cap answers it. */
const noteAnswer = (user: string) => {
  const n = (user.match(/^class\[\d+\]/gm) ?? []).length;
  return { text: JSON.stringify({ opening: "Please fix these.", items: Array.from({ length: n }, (_, i) => ({ class: i + 1, text: "Fix it." })) }) };
};

test("done when: the daily budget stops gateway calls, and the stamp, the morning and the note say so", async () => {
  // A budget too small for any call: the collection reviews every run with no call made.
  const { db } = await seedMorning(fake, "live", { creditsPerDay: 0.0001 });
  assert.equal(fake.received.length, 0, "no call reached a provider");
  const calls = await db.select().from(gatewayCalls);
  assert.ok(calls.length > 0);
  assert.ok(calls.every((c) => c.outcome === "refused_budget" && c.inputTokens === null && c.credits === null), "each refusal is a row, with nothing sent");
  assert.deepEqual(await db.select().from(budgetDays), [], "nothing was reserved");

  // Every reviewed run says why it isn't audited, and the morning counts them.
  const reviewed = (await db.select().from(runs).where(eq(runs.workspaceId, "live"))).filter((r) => r.state === "done");
  for (const r of reviewed) {
    const stamp = r.reviewStamp as ReviewStamp;
    assert.equal(stamp.aiStopped, "budget");
    assert.ok(stamp.notChecked.includes(NOT_AUDITED.budget));
    assert.notEqual(r.tier, "skim", "a run nobody audited is never skim");
  }
  const m = await morning(db, "live");
  assert.deepEqual(m.aiStopped, { budget: reviewed.length, off: 0 });

  // The note: the gateway refuses before calling, and the draft from the rules says why in plain words.
  fake.respond = (r) => noteAnswer(r.user);
  const cookie = `${REVIEWER_COOKIE}=good-token`;
  await db.insert(reviewerSessions).values({ tokenHash: tokenHash("good-token"), expiresAt: new Date("2026-12-11T00:00:00Z") });
  const gateway = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay: 0.0001, clients: fake.clients() });
  const res = await handleNote(notePost({ workspace: "live", runId: (await runOf(db, "live", 1)).id }, cookie), { db: async () => db, env: env(), gateway: () => gateway, now: T0 });
  assert.equal(res.status, 200);
  const { note } = (await res.json()) as { note: Note };
  assert.deepEqual([note.source, note.why], ["rules", "budget"]);
  assert.equal(NOTE_WHY_MESSAGES.budget, "Drafted from the rules: today's AI budget is spent, so no model was asked.");
  assert.equal(fake.received.length, 0, "still no call");
  const [refused] = await db.select().from(gatewayCalls).where(eq(gatewayCalls.purpose, "note"));
  assert.equal(refused?.outcome, "refused_budget");
});

test("no budget set: the gateway is off, nothing is called, and the stamp and the morning say so", async () => {
  assert.equal(gatewayFromEnv(env(), {} as Db), null);
  assert.equal(gatewayFromEnv(env({ GATEWAY_CREDITS_PER_DAY: "0", OVERNIGHT_MODELS: "x" }), {} as Db), null);
  assert.equal(gatewayFromEnv(env({ GATEWAY_CREDITS_PER_DAY: "5" }), {} as Db), null, "no models setting, no gateway");

  // A run whose diff has never been audited, reviewed with the gateway off: "off", in plain words.
  const { db } = await seedMorning(fake, "demo");
  const one = await runOf(db, "demo", 1);
  await db.delete(audits);
  await reviewRun(db, null, "demo", one.id);
  const stamp = (await runOf(db, "demo", 1)).reviewStamp as ReviewStamp;
  assert.equal(stamp.aiStopped, "off");
  assert.ok(stamp.notChecked.includes(NOT_AUDITED.off));
  assert.equal((await morning(db, "demo")).aiStopped.off, 1);
  assert.ok((await db.select().from(flags).where(eq(flags.runId, one.id))).length > 0, "the rules' flags stand");
});

test("done when: each cap refuses with a plain message", async () => {
  // The defaults the data dictionary sets.
  assert.equal(notesCap(env()), DEFAULT_CAP_NOTES_PER_VISITOR_PER_DAY);
  assert.equal(DEFAULT_CAP_NOTES_PER_VISITOR_PER_DAY, 5);
  assert.equal(DEFAULT_CAP_SENDBACKS_PER_DAY, 2);
  assert.equal(notesCap(env({ CAP_NOTES_PER_VISITOR_PER_DAY: "-1" })), 0, "a bad setting is no AI draft, never unlimited");

  const { db, api } = await seedMorning(fake, "live");
  const { db: demoDb } = await seedMorning(fake, "demo");
  fake.received = [];
  fake.respond = (r) => noteAnswer(r.user);
  const gateway = (d: Db) => createGateway({ db: d, models: MODELS as unknown as Models, creditsPerDay: 50, clients: fake.clients() });

  // Drafted notes: CAP_NOTES_PER_VISITOR_PER_DAY a person a day; past it, a draft from the rules, said so.
  const visitor = `${VISITOR_COOKIE}=${VISITOR}`;
  const draft = async (n: number) => {
    const res = await handleNote(notePost({ workspace: "demo", runId: (await runOf(demoDb, "demo", n)).id }, visitor), { db: async () => demoDb, env: env({ CAP_NOTES_PER_VISITOR_PER_DAY: "1" }), gateway, now: T0 });
    assert.equal(res.status, 200);
    return ((await res.json()) as { note: Note }).note;
  };
  const first = await draft(1);
  assert.deepEqual([first.source, first.why], ["ai", null]);
  const second = await draft(2);
  assert.deepEqual([second.source, second.why], ["rules", "cap"]);
  assert.match(NOTE_WHY_MESSAGES.cap, /today's AI drafts for you are used\. Try again tomorrow/);
  assert.equal(fake.received.length, 1, "the cap refuses before the gateway");

  // Send-backs, live: off unless SENDBACKS_ON, then CAP_SENDBACKS_PER_DAY across the workspace.
  await db.insert(reviewerSessions).values({ tokenHash: tokenHash("good-token"), expiresAt: new Date("2026-12-11T00:00:00Z") });
  const cookie = `${REVIEWER_COOKIE}=good-token`;
  const deps = (vars: Record<string, string>) => ({ db: async () => db, env: env(vars), api: () => createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), now: T0 });
  const send = async (n: number, vars: Record<string, string>) =>
    handleAct(actPost({ workspace: "live", action: "send_back", runId: (await runOf(db, "live", n)).id, note: "Please put the test back." }, cookie), deps(vars));
  const posts = () => api.calls.filter((c) => c.method === "POST").length;

  const [offStatus, off] = await refusal(await send(1, {}));
  assert.deepEqual([offStatus, off.error, off.message], [409, "sendbacks_off", "Real send-backs are off in this workspace, so nothing was sent."]);
  assert.equal((await send(1, { SENDBACKS_ON: "true", CAP_SENDBACKS_PER_DAY: "1" })).status, 200);
  const [capStatus, cap] = await refusal(await send(2, { SENDBACKS_ON: "true", CAP_SENDBACKS_PER_DAY: "1" }));
  assert.deepEqual([capStatus, cap.error, cap.message], [429, "daily_cap", "Today's send-backs are used up. Nothing was sent; try again tomorrow."]);
  assert.equal(posts(), 1, "the cap refuses before the API");
  const [zeroStatus, zero] = await refusal(await send(3, { SENDBACKS_ON: "true", CAP_SENDBACKS_PER_DAY: "0" }));
  assert.deepEqual([zeroStatus, zero.error], [429, "daily_cap"]);

  // Three rounds a run: the fourth is refused by the note route and the act route alike, in plain words.
  const four = await runOf(db, "live", 4);
  await db.update(runs).set({ sendBacks: 3 }).where(eq(runs.id, four.id));
  const [roundsStatus, rounds] = await refusal(await send(4, { SENDBACKS_ON: "true", CAP_SENDBACKS_PER_DAY: "9" }));
  assert.deepEqual([roundsStatus, rounds.error, rounds.message], [409, "rounds_used", SENDBACK_MESSAGES.rounds_used]);
  const noted = await handleNote(notePost({ workspace: "live", runId: four.id }, cookie), { db: async () => db, env: env(), gateway, now: T0 });
  const [noteStatus, noteRefusal] = await refusal(noted);
  assert.deepEqual([noteStatus, noteRefusal.error, noteRefusal.message], [409, "rounds_used", AI_MESSAGES.rounds_used]);
  assert.equal(AI_MESSAGES.rounds_used, "Three rounds: step back and rethink the approach.");
  assert.equal(posts(), 1);

  // Every refusal any cap can give has a message a person can read: a full sentence, no code.
  for (const message of [...Object.values(NOTE_WHY_MESSAGES), SENDBACK_MESSAGES.daily_cap, SENDBACK_MESSAGES.sendbacks_off, SENDBACK_MESSAGES.rounds_used]) {
    assert.match(message!, /^[A-Z].*\.$/);
    assert.doesNotMatch(message!, /_|\b(429|409|null|undefined)\b/);
  }
});

test("done when: the two spending functions carry the rate-limit rules the data dictionary lists, and no other function spends", async () => {
  assert.deepEqual(aiConfig.rateLimit, { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 10 });
  assert.deepEqual(actConfig.rateLimit, { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 30 });
  const dictionary = await readFile(new URL("../docs/data-dictionary.md", import.meta.url), "utf8");
  assert.match(dictionary, /\| Rate limit on `ai` \| 10 requests a minute per IP \|/);
  assert.match(dictionary, /\| Rate limit on `act` \| 30 requests a minute per IP \|/);

  // A function that can call the gateway or start a send-back is one of the two, or the collector or the
  // self-check, which run on a schedule and behind the internal key, never on a visitor's request.
  const dir = new URL("../netlify/functions/", import.meta.url);
  for (const name of await readdir(dir)) {
    const src = await readFile(new URL(name, dir), "utf8");
    const spends = /gatewayFromEnv|agentRunnersFromEnv/.test(src);
    const limited = /rateLimit:/.test(src);
    // The two background functions take only the internal key, never a visitor's request.
    if (["collect-background.mts", "selfcheck-background.mts"].includes(name)) assert.match(src, /background: true/);
    else if (spends) assert.ok(limited, `${name} spends, so it needs a rate limit`);
    if (limited) assert.ok(["ai.mts", "act.mts"].includes(name), `Personal allows two code-based rules: ${name} would be a third`);
  }
});

test("done when: every demo page is served from the CDN cache, and a personal route never is", async () => {
  const { db } = await seedMorning(fake, "demo");
  const run = await runOf(db, "demo", 1);
  const at = (path: string) => new Request(`https://overnight.example${path}`);
  const responses = [
    await handleRead(at("/api/morning?workspace=demo"), undefined, async () => db),
    await handleRead(at(`/api/runs/${run.id}?workspace=demo`), run.id, async () => db),
    await handleSent(at(`/api/runs/${run.id}/sent?workspace=demo`), run.id, async () => db),
    await handleSent(at("/api/sent?workspace=demo"), undefined, async () => db),
    await handleTrends(at("/api/trends?workspace=demo"), async () => db),
  ];
  for (const res of responses) {
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("netlify-cdn-cache-control"), "public, durable, s-maxage=3600, stale-while-revalidate=604800");
    assert.equal(res.headers.get("netlify-cache-tag"), "demo");
    assert.equal(res.headers.get("set-cookie"), null, "a cached response never sets a cookie");
  }
  // The note route answers one person: never cached.
  const note = await handleNote(notePost({ workspace: "demo", runId: run.id }), { db: async () => db, env: env(), gateway: () => null, now: T0 });
  assert.equal(note.headers.get("cache-control"), "private, no-store");
  assert.equal(note.headers.get("netlify-cdn-cache-control"), null);
});
