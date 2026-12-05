import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { AgentRunnersError, codeFor, createAgentRunners, ERROR_MESSAGES } from "../netlify/lib/agent-runners.mts";
import { API_PAGE_SIZE, API_RETRY_DELAYS_MS, DIFF_DOWNLOAD_MAX_BYTES } from "../netlify/lib/limits.mts";
import { FakeAgentRunners } from "./helpers/fake-agent-runners.mts";

function setup() {
  const api = new FakeAgentRunners();
  const slept: number[] = [];
  const ar = createAgentRunners({ token: api.token, fetch: api.fetch, sleep: async (ms) => void slept.push(ms) });
  return { api, ar, slept };
}
const site = { siteId: "site-1", accountId: "acct-1" };

test("listRuns sends both IDs and `from` in Unix seconds, and pages until a short page", async () => {
  const { api, ar } = setup();
  const t0 = Date.parse("2026-12-09T00:00:00Z");
  for (let i = 0; i < API_PAGE_SIZE + 5; i++) {
    api.addRun({ id: `r${i}`, site_id: "site-1", account_id: "acct-1", created_at: new Date(t0 + i * 1000).toISOString() });
  }
  api.addRun({ id: "old", site_id: "site-1", account_id: "acct-1", created_at: "2026-12-01T00:00:00Z" });
  api.addRun({ id: "other-site", site_id: "site-2", account_id: "acct-1", created_at: new Date(t0).toISOString() });
  const runs = await ar.listRuns({ ...site, from: new Date(t0) });
  assert.equal(runs.length, API_PAGE_SIZE + 5);
  assert.ok(!runs.some((r) => r.id === "old" || r.id === "other-site"));
  assert.equal(api.calls.length, 2);
  assert.deepEqual(api.calls[0]!.query, { site_id: "site-1", account_id: "acct-1", from: String(t0 / 1000), page: "1", per_page: String(API_PAGE_SIZE) });
  assert.equal(api.calls[1]!.query.page, "2");
});

test("the token goes only in the Authorization header, never in a URL", async () => {
  const { api, ar } = setup();
  api.addRun({ id: "r1", site_id: "site-1", account_id: "acct-1" });
  await ar.getRun("r1");
  await ar.listSessions("r1");
  await ar.getDiff("r1");
  for (const c of api.calls) {
    assert.equal(c.auth, `Bearer ${api.token}`);
    assert.ok(!JSON.stringify(c.query).includes(api.token));
    assert.ok(!c.path.includes(api.token));
  }
});

test("getRun, listSessions (oldest first) and getDiff read what the API holds", async () => {
  const { api, ar } = setup();
  api.addRun({
    id: "r1", site_id: "site-1", account_id: "acct-1", title: "Restyle", diff: "diff --git a/x b/x\n",
    sessions: [{ id: "s1", state: "done", result: "I only restyled the login form." }, { id: "s2", state: "done" }],
  });
  assert.equal((await ar.getRun("r1")).title, "Restyle");
  const sessions = await ar.listSessions("r1");
  assert.deepEqual(sessions.map((s) => s.id), ["s1", "s2"]);
  assert.equal(api.calls.at(-1)!.query.order_by, "asc");
  const diff = await ar.getDiff("r1");
  assert.deepEqual(diff, { text: "diff --git a/x b/x\n", bytesReceived: 19, complete: true });
  assert.equal(api.calls.at(-1)!.query.strip_binary, "true");
});

test("a diff of a run with no changes (404) is null, not an error", async () => {
  const { api, ar } = setup();
  api.addRun({ id: "r1", site_id: "site-1", account_id: "acct-1", diff: null });
  assert.equal(await ar.getDiff("r1"), null);
});

test("a diff longer than the download cap is cut there and marked incomplete", async () => {
  const { api, ar } = setup();
  api.addRun({ id: "big", site_id: "site-1", account_id: "acct-1", diff: "+".repeat(DIFF_DOWNLOAD_MAX_BYTES + 10) });
  const diff = await ar.getDiff("big");
  assert.equal(diff!.bytesReceived, DIFF_DOWNLOAD_MAX_BYTES);
  assert.equal(diff!.text.length, DIFF_DOWNLOAD_MAX_BYTES);
  assert.equal(diff!.complete, false);
});

test("reads are retried on 429 and 5xx with back-off of 1, 2 and 4 seconds, then give up", async () => {
  const { api, ar, slept } = setup();
  api.addRun({ id: "r1", site_id: "site-1", account_id: "acct-1" });
  api.inject.set("GET /agent_runners/r1", { status: 503, times: 2 });
  assert.equal((await ar.getRun("r1")).id, "r1");
  assert.deepEqual(slept, [1000, 2000]);

  slept.length = 0;
  api.inject.set("GET /agent_runners/r1", { status: 429, times: 10 });
  await assert.rejects(ar.getRun("r1"), (e: AgentRunnersError) => e.code === "rate_limited" && e.status === 429);
  assert.deepEqual(slept, [...API_RETRY_DELAYS_MS]);
  assert.equal(api.calls.filter((c) => c.path === "/agent_runners/r1").length, 3 + 4);
});

test("a timeout or a network failure is retried, then reported by its own code", async () => {
  let calls = 0;
  const ar = createAgentRunners({
    token: "t",
    sleep: async () => {},
    fetch: async () => {
      calls++;
      throw Object.assign(new Error("boom"), { name: "TimeoutError" });
    },
  });
  await assert.rejects(ar.getRun("r1"), (e: AgentRunnersError) => e.code === "timeout");
  assert.equal(calls, 4);
  const net = createAgentRunners({ token: "t", sleep: async () => {}, fetch: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(net.getRun("r1"), (e: AgentRunnersError) => e.code === "network");
});

test("401 is token_expired at once, with no retry and no token in the error", async () => {
  const api = new FakeAgentRunners("the-real-token");
  const slept: number[] = [];
  const ar = createAgentRunners({ token: "an-expired-token", fetch: api.fetch, sleep: async (ms) => void slept.push(ms) });
  const error = await ar.listRuns({ ...site, from: new Date() }).catch((e: unknown) => e);
  assert.ok(error instanceof AgentRunnersError);
  assert.equal(error.code, "token_expired");
  assert.equal(slept.length, 0);
  assert.ok(!error.message.includes("an-expired-token") && !String(error.stack).includes("an-expired-token"));
});

test("with no token the module refuses before any request", async () => {
  const api = new FakeAgentRunners();
  const ar = createAgentRunners({ token: undefined, fetch: api.fetch });
  await assert.rejects(ar.getRun("r1"), (e: AgentRunnersError) => e.code === "not_configured");
  assert.equal(api.calls.length, 0);
});

test("startSession is never retried, and each refusal maps to its code", async () => {
  const cases: [number, string | undefined, string][] = [
    [409, "active_session_exists", "busy"],
    [409, "follow_up_unavailable", "no_follow_up"],
    [422, "deploy_zip_unavailable", "no_follow_up"],
    [429, "concurrency_limit_reached", "slots_full"],
    [429, "ai_credit_limit_exceeded", "credits"],
    [429, "ai_credit_limit_reached", "credits"],
    [403, "plan_not_eligible", "not_allowed"],
    [403, "ai_credit_limit_disabled", "not_allowed"],
    [400, "prompt_required", "bad_request"],
    [500, undefined, "api_error"],
    [503, undefined, "api_error"],
  ];
  for (const [status, apiCode, code] of cases) {
    const { api, ar, slept } = setup();
    api.addRun({ id: "r1", site_id: "site-1", account_id: "acct-1" });
    api.inject.set("POST /agent_runners/r1/sessions", { status, error_code: apiCode, times: 5 });
    await assert.rejects(ar.startSession("r1", "Please put the test back."), (e: AgentRunnersError) => e.code === code && e.apiCode === (apiCode ?? null), `${status} ${apiCode}`);
    assert.equal(api.calls.filter((c) => c.method === "POST").length, 1, `${status} ${apiCode} retried`);
    assert.equal(slept.length, 0);
  }
});

test("startSession sends the note as the prompt in a JSON body", async () => {
  const { api, ar } = setup();
  api.addRun({ id: "r1", site_id: "site-1", account_id: "acct-1" });
  const s = await ar.startSession("r1", "Please put the test back.");
  assert.equal(s.agent_runner_id, "r1");
  assert.deepEqual(JSON.parse(api.calls.at(-1)!.body!), { prompt: "Please put the test back." });
});

test("a run ID is escaped in the path", async () => {
  const { api, ar } = setup();
  await assert.rejects(ar.getRun("../sites"), (e: AgentRunnersError) => e.code === "not_found");
  assert.equal(api.calls[0]!.path, "/agent_runners/..%2Fsites");
});

test("an error body that isn't JSON still maps by status", () => {
  assert.equal(codeFor(401, null), "token_expired");
  assert.equal(codeFor(429, null), "rate_limited");
  assert.equal(codeFor(502, null), "api_error");
});

test("every code has a plain message", () => {
  for (const [code, message] of Object.entries(ERROR_MESSAGES)) assert.ok(message.length > 10 && message.endsWith("."), code);
});

test("nothing else in the repo calls api.netlify.com", async () => {
  const root = new URL("..", import.meta.url).pathname;
  const skip = new Set(["node_modules", ".git", "dist", ".netlify", "docs", "test", ".claude"]);
  const offenders: string[] = [];
  async function walk(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(m?[jt]sx?|mts|cts|toml|json|html|sh|ya?ml)$/.test(entry.name)) {
        const rel = relative(root, path);
        if (rel === "netlify/lib/agent-runners.mts" || rel === "package-lock.json") continue;
        if (/(?<![\w.-])api\.netlify\.com/.test(await readFile(path, "utf8"))) offenders.push(rel);
      }
    }
  }
  await walk(root);
  assert.deepEqual(offenders, []);
});
