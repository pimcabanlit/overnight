// Trends (Phase 5, task 1). Done when: the trends page draws from the demo workspace's rows, and each
// number matches a SQL query written here. The ten seed runs collected end to end into the demo
// workspace over two mornings (run 1's recorded follow-up arrives on the second), then two visitors act
// through the act route. Each number of `trends()` is checked against plain SQL over the same rows,
// written without the module's code. No network, token or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { handleAct } from "../netlify/lib/act.mts";
import { VISITOR_COOKIE } from "../netlify/lib/actors.mts";
import type { Db } from "../netlify/lib/db.mts";
import { flags, runs } from "../netlify/lib/schema.mts";
import { handleMyTrends, handleTrends, MINUTES_PER_SKIM_RUN, pathOf, trends, type Trends } from "../netlify/lib/trends.mts";
import { testDb } from "./helpers/db.mts";
import { FakeGateway } from "./helpers/fake-gateway.mts";
import { CSS_ONLY, followUp, RESTORE } from "./helpers/follow-up.mts";
import { seedMorning } from "./helpers/seed-morning.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const T0 = new Date("2026-12-11T07:00:00Z");

/** Two mornings of the demo workspace, and two visitors' answers, send-back and decisions. */
async function acted() {
  const { db, client } = await testDb();
  const { api } = await seedMorning(fake, "demo", { db });
  await followUp(db, api, "demo", RESTORE, CSS_ONLY, "2026-12-11T05:00:00Z");
  const runOf = async (n: number) => (await db.select().from(runs).where(and(eq(runs.workspaceId, "demo"), eq(runs.netlifyRunId, `seed-${n}`))))[0]!;
  const flagOf = async (n: number, ruleId: string) => (await db.select().from(flags).where(and(eq(flags.runId, (await runOf(n)).id), eq(flags.ruleId, ruleId))))[0]!.id;
  const act = async (visitor: string, body: Record<string, unknown>) => {
    const res = await handleAct(
      new Request("https://overnight.example/api/act", { method: "POST", headers: { "content-type": "application/json", cookie: `${VISITOR_COOKIE}=${visitor}` }, body: JSON.stringify({ workspace: "demo", ...body }) }),
      { db: async () => db, env: { get: () => undefined }, api: () => assert.fail("no API call in the demo"), now: T0 },
    );
    assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
  };
  const answer = (visitor: string, flagId: string, a: string) => act(visitor, { action: "answer", flagId, answer: a });
  // Visitor A: the demo moment sent back (the recording passes its checks) and approved.
  await act(A, { action: "send_back", runId: (await runOf(1)).id, note: "Put back tests/login.test.js and keep the timeout at 30 minutes." });
  await act(A, { action: "approve", runId: (await runOf(1)).id });
  // Run 5's two flags answered, then the skipped test's answer changed; run 6 and 8's debug-left called noise.
  await answer(A, await flagOf(5, "test-skipped"), "intentional");
  await answer(A, await flagOf(5, "test-skipped"), "doesnt_matter");
  await answer(A, await flagOf(5, "todo-added"), "wrong");
  await answer(A, await flagOf(6, "debug-left"), "doesnt_matter");
  await answer(A, await flagOf(8, "debug-left"), "doesnt_matter");
  await act(A, { action: "approve", runId: (await runOf(6)).id });
  await act(A, { action: "approve", runId: (await runOf(9)).id });
  await act(A, { action: "archive", runId: (await runOf(10)).id });
  // Visitor B: another answer, never counted for A.
  await answer(B, await flagOf(6, "debug-left"), "intentional");
  await act(B, { action: "approve", runId: (await runOf(6)).id });
  return { db, client };
}

const q = async <T,>(client: Awaited<ReturnType<typeof testDb>>["client"], sql: string, params: unknown[] = []) => (await client.query<T>(sql, params)).rows;

// The runs in range, as SQL: reviewed demo runs created inside a finished collection's window.
const IN_RANGE = `
  with inr as (
    select r.*, c.day from runs r
    join collections c on c.workspace_id = r.workspace_id and c.state = 'done' and r.created_at > c."from" and r.created_at <= c."to"
    where r.workspace_id = 'demo' and r.tier is not null
  )`;
// A's own send-backs (refusals aside) and decisions.
const MY_SENDS = `select sb.* from send_backs sb join decisions d on d.id = sb.decision_id
  where d.workspace_id = 'demo' and d.actor_kind = 'visitor' and d.actor_id = $1 and sb.state <> 'refused'`;
const STANDING = `select distinct on (d.run_id) d.run_id, d.action, d.session_id from decisions d
  where d.workspace_id = 'demo' and d.actor_kind = 'visitor' and d.actor_id = $1 and d.action in ('approve', 'archive')
  order by d.run_id, d.created_at desc`;

test("done when: every number on the trends page matches a SQL query over the demo workspace's rows", async () => {
  const { db, client } = await acted();
  const t = await trends(db, "demo", 14, { kind: "visitor", id: A });

  // Runs by tier, each morning, oldest first.
  const days = await q<{ day: string }>(client, `select day::text from collections where workspace_id = 'demo' and state = 'done' order by "to"`);
  assert.equal(days.length, 2, "two mornings");
  assert.equal(t.morningsAvailable, 2);
  const byTier = await q<{ day: string; tier: string; n: number }>(client, `${IN_RANGE} select day::text, tier, count(*)::int n from inr group by 1, 2`);
  assert.deepEqual(
    t.mornings,
    days.map(({ day }) => {
      const counts = { skim: 0, one_look: 0, look_closely: 0 } as Record<string, number>;
      for (const r of byTier.filter((x) => x.day === day)) counts[r.tier] = r.n;
      return { day, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
    }),
  );
  assert.deepEqual(t.mornings.map((m) => m.total), [9, 1], "run 1 came back on the second morning with its follow-up");

  // The totals.
  const [reviewed] = await q<{ n: number }>(client, `${IN_RANGE} select count(*)::int n from inr`);
  const [catches] = await q<{ n: number }>(client, `${IN_RANGE} select count(*)::int n from inr where exists (select 1 from jsonb_array_elements(inr.tier_reasons->'reasons') x where x->>'kind' in ('unsupported_claim', 'mismatch'))`);
  const [sends] = await q<{ n: number }>(client, `select count(*)::int n from (${MY_SENDS}) s`, [A]);
  const [firstRound] = await q<{ n: number }>(client, `select count(*)::int n from (${MY_SENDS}) s where s.round = 1 and (s.checks->>'passed')::boolean`, [A]);
  const [answered] = await q<{ n: number }>(client, `select count(*)::int n from (
      select flag_id from answers where workspace_id = 'demo' and actor_kind = 'visitor' and actor_id = $1
      union select jsonb_array_elements_text(s.flag_ids)::uuid from (${MY_SENDS}) s where (s.checks->>'passed')::boolean) x`, [A]);
  assert.deepEqual(t.totals, { runsReviewed: reviewed!.n, auditCatches: catches!.n, sendBacks: sends!.n, convergedFirstRound: firstRound!.n, flagsAnswered: answered!.n });
  assert.deepEqual(t.totals, { runsReviewed: 10, auditCatches: 1, sendBacks: 1, convergedFirstRound: 1, flagsAnswered: 6 }, "run 1's claim; run 1's two flags fixed and four answered");

  // Paths that keep getting flagged: the folder of each reached flag's file.
  const paths = await q<{ path: string; runs: number; flags: number }>(client, `${IN_RANGE}
    select case when position('/' in f.file) = 0 then f.file else regexp_replace(f.file, '[^/]*$', '') end path, count(distinct f.run_id)::int runs, count(*)::int flags
    from flags f join inr on inr.id = f.run_id join sessions s on s.id = f.session_id join sessions l on l.id = inr.latest_session_id
    where s.n <= l.n and f.file <> '*' group by 1 order by runs desc, flags desc, path limit 8`);
  assert.deepEqual(t.paths.map((p) => ({ ...p })), paths.map((p) => ({ ...p })));
  assert.ok(paths.some((p) => p.path === "src/auth/"));

  // Which rules are noise: A's answers per rule, a send-back's fix counting as fixed.
  const rules = await q<{ rule_id: string; answer: string; n: number }>(client, `
    with fixed as (select jsonb_array_elements_text(s.flag_ids)::uuid id from (${MY_SENDS}) s where (s.checks->>'passed')::boolean),
    ans as (
      select flag_id, answer from answers where workspace_id = 'demo' and actor_kind = 'visitor' and actor_id = $1 and flag_id not in (select id from fixed)
      union all select id, 'fixed' from fixed)
    select f.rule_id, ans.answer, count(*)::int n from ans join flags f on f.id = ans.flag_id group by 1, 2`, [A]);
  const key = { fixed: "fixed", intentional: "intentional", doesnt_matter: "doesntMatter", wrong: "wrong" } as const;
  for (const r of t.rules) {
    const mine = rules.filter((x) => x.rule_id === r.ruleId);
    for (const [answer, field] of Object.entries(key)) assert.equal(r[field], mine.find((x) => x.answer === answer)?.n ?? 0, `${r.ruleId} ${answer}`);
    assert.equal(r.total, mine.reduce((a, x) => a + x.n, 0));
  }
  assert.deepEqual(t.rules.map((r) => r.ruleId).sort(), [...new Set(rules.map((r) => r.rule_id))].sort());
  assert.equal(t.rules[0]!.ruleId, "debug-left", "the most answered rule first");
  assert.deepEqual(Object.fromEntries(t.rules.map((r) => [r.ruleId, r.noisy])), { "debug-left": true, "test-deleted": false, "auth-path": false, "test-skipped": false, "todo-added": false },
    "two \"doesn't matter\" make debug-left noise; one answer isn't enough to call a rule noise");

  // Send-backs by agent, and rounds to approve.
  const agents = await q<{ agent: string; runs: number; sent_back: number; send_backs: number; approved: number; rounds: number | null }>(client, `${IN_RANGE},
    sends as (select run_id, count(*)::int n from (${MY_SENDS}) s group by 1),
    standing as (${STANDING})
    select coalesce(l.agent, 'unknown agent') agent, count(*)::int runs,
      count(sends.run_id)::int sent_back, coalesce(sum(sends.n), 0)::int send_backs,
      count(*) filter (where st.action = 'approve' and st.session_id = inr.latest_session_id)::int approved,
      avg(coalesce(sends.n, 0)) filter (where st.action = 'approve' and st.session_id = inr.latest_session_id)::float rounds
    from inr join sessions l on l.id = inr.latest_session_id left join sends on sends.run_id = inr.id left join standing st on st.run_id = inr.id
    group by 1 order by 1`, [A]);
  assert.deepEqual(t.agents, agents.map((a) => ({ agent: a.agent, runs: a.runs, sentBack: a.sent_back, sendBacks: a.send_backs, approved: a.approved, roundsToApprove: a.rounds })));
  assert.deepEqual(t.agents.map((a) => [a.agent, a.runs, a.sendBacks, a.approved]), [["claude", 6, 0, 1], ["codex", 4, 1, 2]]);

  // Attention saved: skim runs A approved or archived.
  const [skim] = await q<{ n: number }>(client, `${IN_RANGE}, standing as (${STANDING})
    select count(*)::int n from inr join standing st on st.run_id = inr.id
    where inr.tier = 'skim' and (st.action = 'archive' or st.session_id = inr.latest_session_id)`, [A]);
  assert.deepEqual(t.attention, { skimCleared: skim!.n, minutesPerRun: MINUTES_PER_SKIM_RUN, minutes: skim!.n * MINUTES_PER_SKIM_RUN });
  assert.equal(skim!.n, 2);
});

test("everyone's trends count the morning's rows and nobody's decisions; a visitor's count only their own", async () => {
  const { db } = await acted();
  const base = await trends(db, "demo", 14, null);
  assert.equal(base.actor, "none");
  assert.deepEqual(base.totals, { runsReviewed: 10, auditCatches: 1, sendBacks: 0, convergedFirstRound: 0, flagsAnswered: 0 });
  assert.deepEqual(base.rules, []);
  assert.ok(base.paths.length > 0);
  assert.ok(base.agents.every((a) => a.sendBacks === 0 && a.approved === 0 && a.roundsToApprove === null));
  assert.equal(base.attention.skimCleared, 0);
  const b = await trends(db, "demo", 14, { kind: "visitor", id: B });
  assert.deepEqual(b.rules.map((r) => [r.ruleId, r.intentional, r.total]), [["debug-left", 1, 1]], "B's one answer, not A's");
  assert.equal(b.totals.sendBacks, 0);
  assert.deepEqual(b.agents.map((a) => a.approved), [1, 0]);
  // The range: the last 7 mornings hold both of these.
  assert.deepEqual((await trends(db, "demo", 7, null)).mornings, base.mornings);
  // The live workspace has no rows: nothing to count, and nothing breaks.
  const live = await trends(db, "live", 14, { kind: "reviewer", id: "pim" });
  assert.deepEqual([live.morningsAvailable, live.mornings, live.totals.runsReviewed, live.paths, live.agents], [0, [], 0, [], []]);
});

test("the routes: the shared trends cached like the morning, a visitor's own never cached, bad input refused", async () => {
  const { db } = await acted();
  const get = (path: string, cookie?: string) => new Request(`https://overnight.example${path}`, { headers: cookie ? { cookie } : {} });
  const demo = await handleTrends(get("/api/trends?workspace=demo"), async () => db);
  assert.equal(demo.status, 200);
  assert.equal(demo.headers.get("netlify-cdn-cache-control"), "public, durable, s-maxage=3600, stale-while-revalidate=604800");
  assert.equal(demo.headers.get("netlify-cache-tag"), "demo");
  assert.equal(((await demo.json()) as Trends).actor, "none");
  const live = await handleTrends(get("/api/trends?workspace=live&range=7"), async () => db);
  assert.deepEqual([live.headers.get("netlify-cdn-cache-control"), live.headers.get("netlify-cache-tag"), ((await live.json()) as Trends).actor], ["public, s-maxage=60", "live", "reviewer"]);
  for (const bad of ["/api/trends?workspace=nope", "/api/trends?range=30", "/api/trends?range=7.5"]) {
    assert.equal((await handleTrends(get(bad), async () => db)).status, 400, bad);
  }

  const noDb = async () => assert.fail("a visitor with no cookie doesn't wake the database");
  const none = await handleMyTrends(get("/api/mine/trends?workspace=demo"), noDb);
  assert.deepEqual([none.status, await none.json(), none.headers.get("cache-control")], [200, { trends: null }, "private, no-store"]);
  assert.deepEqual(await (await handleMyTrends(get("/api/mine/trends?workspace=live", `${VISITOR_COOKIE}=${A}`), noDb)).json(), { trends: null });
  const mine = await handleMyTrends(get("/api/mine/trends?workspace=demo&range=14", `${VISITOR_COOKIE}=${A}`), async () => db);
  const body = (await mine.json()) as { trends: Trends };
  assert.deepEqual([mine.headers.get("cache-control"), mine.headers.get("netlify-cdn-cache-control"), body.trends.actor, body.trends.totals.sendBacks], ["private, no-store", null, "visitor", 1]);
  assert.equal((await handleMyTrends(get("/api/mine/trends?range=1"), noDb)).status, 400);
});

test("a flag's path is its folder, or the file at the root", () => {
  assert.equal(pathOf("src/auth/session.js"), "src/auth/");
  assert.equal(pathOf("package.json"), "package.json");
  assert.equal(pathOf(".github/workflows/ci.yml"), ".github/workflows/");
});

// `WRITE_TRENDS_FIXTURES=1 node --test test/trends.test.mts` rewrites the responses scripts/check-pages.mjs
// serves for /trends: everyone's trends, and visitor A's own, from this test's two mornings.
test("the page check's fixtures come from a real review", { skip: !process.env.WRITE_TRENDS_FIXTURES }, async () => {
  const { writeFile } = await import("node:fs/promises");
  const { db } = await acted();
  const at = (name: string) => new URL(`../scripts/fixtures/${name}`, import.meta.url);
  await writeFile(at("trends-demo.json"), JSON.stringify(await trends(db, "demo", 14, null), null, 2) + "\n");
  await writeFile(at("trends-mine.json"), JSON.stringify({ trends: await trends(db, "demo", 14, { kind: "visitor", id: A }) }, null, 2) + "\n");
});
