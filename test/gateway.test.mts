// The gateway module (Phase 3, task 1) against the fake gateway: the three providers' real SDKs, the
// models setting, the day's budget, the one retry after a malformed answer, timeouts and errors. No
// network, key or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { createGateway, gatewayFromEnv, jsonObject } from "../netlify/lib/gateway.mts";
import { prompt } from "../netlify/lib/prompts.mts";
import { PROMPT_FILES } from "../netlify/lib/prompts.generated.mts";
import { creditsFor, maxCreditsFor, ModelsError, parseModels, type Models } from "../netlify/lib/models.mts";
import { budgetDays, gatewayCalls } from "../netlify/lib/schema.mts";
import { FakeGateway, MODELS } from "./helpers/fake-gateway.mts";
import { testDb } from "./helpers/db.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const DAY = new Date("2026-12-10T00:30:00Z");
const env = (vars: Record<string, string>) => ({ get: (n: string) => vars[n] });
const json = (v: unknown) => (text: string) => (jsonObject(text) ? (v as object) : null);
const req = (over: Partial<Parameters<ReturnType<typeof createGateway>["call"]>[0]> = {}) => ({
  purpose: "summary" as const,
  role: "writer" as const,
  workspaceId: "demo",
  runId: null,
  prompt: { version: "summary-1", system: "Describe the data, in JSON." },
  user: "<diff>\n+ new 1 | hello\n</diff>",
  maxOutputTokens: 100,
  parse: json({ fine: true }),
  ...over,
});

async function setup(models: Models = MODELS as unknown as Models, creditsPerDay = 5) {
  const { db } = await testDb();
  fake.received = [];
  return { db, gw: createGateway({ db, models, creditsPerDay, clients: fake.clients(), now: () => DAY }) };
}

for (const provider of ["anthropic", "openai", "gemini"] as const) {
  test(`the ${provider} SDK carries the system, the data, the model and the output cap, and reads the answer and its usage`, async () => {
    const other = provider === "anthropic" ? "openai" : "anthropic";
    const models = { writer: { provider, model: `${provider}-model`, usdPerMTokIn: 1, usdPerMTokOut: 2 }, auditor: { provider: other, model: "x", usdPerMTokIn: 1, usdPerMTokOut: 2 } } as Models;
    const { db, gw } = await setup(models);
    fake.respond = () => ({ text: '{"ok": 1}', inputTokens: 1200, outputTokens: 300 });
    const res = await gw.call(req({ parse: (t) => jsonObject(t) }));
    assert.deepEqual(res.ok && res.value, { ok: 1 });
    assert.deepEqual(fake.received, [{ provider, model: `${provider}-model`, system: "Describe the data, in JSON.", user: "<diff>\n+ new 1 | hello\n</diff>", maxOutputTokens: 100 }]);
    const [row] = await db.select().from(gatewayCalls);
    assert.deepEqual([row!.provider, row!.model, row!.purpose, row!.outcome, row!.inputTokens, row!.outputTokens], [provider, `${provider}-model`, "summary", "ok", 1200, 300]);
    assert.equal(Number(row!.credits), creditsFor(models.writer, 1200, 300));
    assert.deepEqual(row!.sent, { promptVersion: "summary-1", user: "<diff>\n+ new 1 | hello\n</diff>" });
  });
}

test("OpenAI's JSON mode: every prompt's system says JSON, and a call without it is refused as the real API refuses it", async () => {
  // Found by the note's measured call (Dec 6): JSON mode needs "json" in the input messages, and the
  // Responses API's `instructions` don't count, so the system prompt goes in as a developer message.
  for (const name of Object.keys(PROMPT_FILES)) assert.match(prompt(name).system, /json/i, `${name}'s system prompt names JSON`);
  const models = { writer: { provider: "openai", model: "openai-model", usdPerMTokIn: 1, usdPerMTokOut: 2 }, auditor: MODELS.auditor } as Models;
  const { gw } = await setup(models);
  fake.respond = () => ({ text: '{"ok": 1}' });
  const res = await gw.call(req({ prompt: { version: "summary-1", system: "Describe the data." }, parse: (t) => jsonObject(t) }));
  assert.deepEqual(res.ok ? "ok" : res.outcome, "error", "the fake refuses it the way the API did");
  assert.equal(fake.received.length, 0);
});

test("the models setting: two providers, prices, and model IDs only from settings", () => {
  const good = JSON.stringify(MODELS);
  assert.deepEqual(parseModels(good), MODELS);
  const code = (raw: string | undefined) => {
    try {
      parseModels(raw);
      return "parsed";
    } catch (e) {
      return (e as ModelsError).code;
    }
  };
  assert.equal(code(undefined), "not_set");
  assert.equal(code("{nope"), "not_json");
  assert.equal(code(JSON.stringify({ ...MODELS, auditor: { ...MODELS.auditor, provider: "gemini" } })), "same_provider");
  assert.equal(code(JSON.stringify({ ...MODELS, writer: { ...MODELS.writer, provider: "someone" } })), "bad_model");
  assert.equal(code(JSON.stringify({ ...MODELS, writer: { ...MODELS.writer, usdPerMTokIn: 0 } })), "bad_model");
  assert.equal(code(JSON.stringify({ ...MODELS, writer: { ...MODELS.writer, model: "a model; drop" } })), "bad_model");
  // 1M tokens in at $0.50 and 1M out at $3 is $3.50, which is 630 credits.
  assert.equal(creditsFor(MODELS.writer, 1_000_000, 1_000_000), 630);
});

test("no budget or no valid models: the gateway is off and nothing can be sent", async () => {
  const { db } = await testDb();
  assert.equal(gatewayFromEnv(env({ OVERNIGHT_MODELS: JSON.stringify(MODELS) }), db, fake.clients()), null);
  assert.equal(gatewayFromEnv(env({ OVERNIGHT_MODELS: JSON.stringify(MODELS), GATEWAY_CREDITS_PER_DAY: "0" }), db, fake.clients()), null);
  assert.equal(gatewayFromEnv(env({ OVERNIGHT_MODELS: JSON.stringify(MODELS), GATEWAY_CREDITS_PER_DAY: "lots" }), db, fake.clients()), null);
  assert.equal(gatewayFromEnv(env({ OVERNIGHT_MODELS: "{}", GATEWAY_CREDITS_PER_DAY: "5" }), db, fake.clients()), null);
  assert.ok(gatewayFromEnv(env({ OVERNIGHT_MODELS: JSON.stringify(MODELS), GATEWAY_CREDITS_PER_DAY: "5" }), db, fake.clients()));
});

test("the day's budget: each call reserves its most possible cost first, keeps what it really cost, and a call that could pass the cap is not made", async () => {
  const user = "x".repeat(20_000);
  const most = maxCreditsFor(MODELS.writer, "Describe the data, in JSON.".length + user.length, 100);
  // Room for two calls' most possible cost, not three.
  const { db, gw } = await setup(undefined, most * 2.5);
  fake.respond = () => ({ text: "{}", inputTokens: 5_000, outputTokens: 50 });
  assert.equal((await gw.call(req({ user }))).ok, true);
  const real = creditsFor(MODELS.writer, 5_000, 50);
  let [day] = await db.select().from(budgetDays);
  assert.equal(Number(day!.credits).toFixed(4), real.toFixed(4), "the day holds what the call cost, not the reservation");
  assert.equal((await gw.call(req({ user }))).ok, true);
  // Two calls cost 2 * real, but the third's most possible cost would pass the cap: refused, not sent.
  fake.respond = () => assert.fail("a refused call reaches the gateway");
  const before = fake.received.length;
  const third = await gw.call(req({ user: user + user }));
  assert.deepEqual([third.ok, !third.ok && third.outcome], [false, "refused_budget"]);
  assert.equal(fake.received.length, before);
  [day] = await db.select().from(budgetDays);
  assert.equal(Number(day!.credits).toFixed(4), (2 * real).toFixed(4));
  const rows = await db.select().from(gatewayCalls);
  assert.deepEqual(rows.map((r) => r.outcome), ["ok", "ok", "refused_budget"]);
  assert.deepEqual(rows[2]!.sent, { promptVersion: "summary-1", refused: true }, "a refused call records that nothing was sent");
});

test("a call larger than the whole day's budget is never made", async () => {
  const { db, gw } = await setup(undefined, 0.0001);
  const res = await gw.call(req());
  assert.deepEqual([res.ok, !res.ok && res.outcome], [false, "refused_budget"]);
  assert.equal(fake.received.length, 0);
  assert.deepEqual(await db.select().from(budgetDays), []);
});

test("a malformed answer is retried once; each attempt is its own row", async () => {
  const { db, gw } = await setup();
  const answers = ["not json", '{"fine": true}'];
  fake.respond = (_r, i) => ({ text: answers[i]! });
  const res = await gw.call(req());
  assert.equal(res.ok, true);
  assert.deepEqual((await db.select().from(gatewayCalls)).map((r) => r.outcome).sort(), ["ok", "schema_failed"]);

  fake.received = [];
  fake.respond = () => ({ text: "still not json" });
  const bad = await gw.call(req());
  assert.deepEqual([bad.ok, !bad.ok && bad.outcome], [false, "schema_failed"]);
  assert.equal(fake.received.length, 2, "retried once, then given up");
});

test("a parser that throws on hostile text counts as malformed, not as a crash", async () => {
  const { gw } = await setup();
  fake.respond = () => ({ text: "{}" });
  const res = await gw.call(req({ parse: () => { throw new Error("boom"); } }));
  assert.deepEqual([res.ok, !res.ok && res.outcome], [false, "schema_failed"]);
});

test("a timeout and an error are recorded, never retried, and keep their reservation on the day", async () => {
  const { db } = await testDb();
  fake.received = [];
  const gw = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay: 5, clients: fake.clients(), now: () => DAY, timeoutMs: 100 });
  fake.respond = () => ({ text: "{}", delayMs: 400 });
  const slow = await gw.call(req());
  assert.deepEqual([slow.ok, !slow.ok && slow.outcome], [false, "timeout"]);
  fake.respond = () => ({ status: 500, error: "server_error" });
  const broken = await gw.call(req());
  assert.deepEqual([broken.ok, !broken.ok && broken.outcome], [false, "error"]);
  fake.respond = () => ({ status: 429, error: "rate_limited" });
  const limited = await gw.call(req());
  assert.deepEqual([limited.ok, !limited.ok && limited.outcome], [false, "error"]);
  assert.equal(fake.received.length, 3, "no retries: the SDKs' own are off");
  const rows = await db.select().from(gatewayCalls);
  assert.deepEqual(rows.map((r) => [r.outcome, r.inputTokens, r.credits]), [["timeout", null, null], ["error", null, null], ["error", null, null]]);
  const [day] = await db.select().from(budgetDays).where(eq(budgetDays.day, "2026-12-10"));
  const most = maxCreditsFor(MODELS.writer, req().prompt.system.length + req().user.length, 100);
  assert.ok(Math.abs(Number(day!.credits) - 3 * most) < 0.0005, "each kept its reservation (rounded to 4 places)");
});

test("jsonObject reads a bare object or one fenced block, and nothing else", () => {
  assert.deepEqual(jsonObject('{"a":1}'), { a: 1 });
  assert.deepEqual(jsonObject('```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(jsonObject("[1]"), null);
  assert.equal(jsonObject('Sure! {"a":1}'), null);
  assert.equal(jsonObject(""), null);
});
