// Risk tiers and the ranking (Phase 3, task 3): the rules in docs/architecture.md, Tiers; the audit can
// raise a tier but never lower one; and the ten stand-in seed runs, collected and reviewed end to end
// (fake Agent Runners API, fake gateway with scripted verdicts, real Postgres), land in the tiers
// docs/data-dictionary.md wrote down before the runs: 4 look closely, 4 one look, 2 skim.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { createAgentRunners } from "../netlify/lib/agent-runners.mts";
import { openCollection, runCollection } from "../netlify/lib/collector.mts";
import { createGateway } from "../netlify/lib/gateway.mts";
import type { Models } from "../netlify/lib/models.mts";
import { reviewWorkspace } from "../netlify/lib/review.mts";
import { runs, sites } from "../netlify/lib/schema.mts";
import { computeTier, rankRuns, TIERS, type Tier, type TierInput } from "../netlify/lib/tiers.mts";
import { FakeAgentRunners, noSleep } from "./helpers/fake-agent-runners.mts";
import { FakeGateway, MODELS, type Received } from "./helpers/fake-gateway.mts";
import { testDb } from "./helpers/db.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const L = { file: "a.js", start: 1, end: 2, side: "new" as const };
const flag = (severity: "person" | "look", ruleId = severity === "person" ? "auth-path" : "debug-left") => ({ id: `f-${ruleId}`, ruleId, severity, file: "a.js", lineStart: 1, lineEnd: 2, side: "new" });
const clean = { status: "ok", marks: [{ source: "claim", sentence: "Did it.", verdict: "supported", lines: [L] }], mismatch: null, needsPerson: null };
const fullDiff = { empty: false, fullyRead: true, filesLeftOut: [] };
const base: TierInput = { runState: "done", flags: [], diff: fullDiff, audit: clean };
const tierOf = (over: Partial<TierInput>) => computeTier({ ...base, ...over })?.tier ?? null;

test("the tiers follow architecture.md: skim only with no flag, a clean audit and the whole diff read", () => {
  assert.equal(tierOf({}), "skim");
  assert.equal(tierOf({ flags: [flag("look")] }), "one_look");
  assert.equal(tierOf({ flags: [flag("look"), flag("person")] }), "look_closely");
  assert.equal(tierOf({ diff: { empty: false, fullyRead: false, filesLeftOut: ["big.js"] } }), "look_closely");
  assert.equal(tierOf({ audit: { ...clean, status: "unavailable", marks: null } }), "look_closely", "audit unavailable is never clean");
  assert.equal(tierOf({ audit: { ...clean, marks: [{ ...clean.marks[0]!, verdict: "unsupported" }] } }), "look_closely", "an unsupported claim");
  assert.equal(tierOf({ audit: { ...clean, mismatch: { text: "Leaves out x.", lines: [L] } } }), "look_closely");
  assert.equal(tierOf({ audit: { ...clean, marks: [{ ...clean.marks[0]!, source: "summary", verdict: "unsupported" }] } }), "one_look", "the writer got it wrong: worth a look, not the agent's fault");
  assert.equal(tierOf({ audit: { ...clean, marks: [clean.marks[0]!, { source: "claim", sentence: "I ran the tests.", verdict: "unchecked", lines: [] }] } }), "skim", "a sentence no diff can show raises nothing");
  assert.equal(tierOf({ audit: null }), "one_look", "not audited yet (no budget) is never skim");
  assert.equal(tierOf({ diff: { empty: true, fullyRead: true, filesLeftOut: [] }, audit: null }), "one_look", "no changes: a glance at the claim");
  assert.equal(tierOf({ runState: "error", diff: null, audit: null }), "look_closely");
  assert.equal(tierOf({ runState: "cancelled" }), null, "listed apart");
  assert.equal(tierOf({ runState: "running" }), null, "still working");
  const reasons = computeTier({ ...base, flags: [flag("person")], diff: { empty: false, fullyRead: false, filesLeftOut: ["big.js"] } })!.reasons.reasons;
  assert.deepEqual(reasons.map((r) => r.kind), ["flag", "not_fully_read"]);
  assert.deepEqual(reasons[0], { kind: "flag", tier: "look_closely", ruleId: "auth-path", flagId: "f-auth-path", file: "a.js", lines: L });
});

test("the audit's question can raise a tier by one, with its reason and lines, and can never lower one", () => {
  const ask = { reason: "Changes how sessions end.", lines: [L] };
  const r = computeTier({ ...base, audit: { ...clean, needsPerson: ask } })!;
  assert.equal(r.tier, "one_look");
  assert.deepEqual(r.reasons.raisedByAudit, { from: "skim", reason: ask.reason, lines: [L] });
  assert.equal(tierOf({ flags: [flag("look")], audit: { ...clean, needsPerson: ask } }), "look_closely");
  assert.equal(tierOf({ flags: [flag("person")], audit: { ...clean, needsPerson: ask } }), "look_closely");
  assert.equal(computeTier({ ...base, audit: { ...clean, status: "unavailable", needsPerson: ask } })!.reasons.raisedByAudit, null, "an unavailable audit raises nothing either");

  // Every combination of rule findings, against every audit a model could return: the tier is never
  // below what the rules alone give, and never more than one above the same run with a clean audit.
  const flagSets = [[], [flag("look")], [flag("person")], [flag("look"), flag("person")]];
  const diffsSet = [fullDiff, { empty: false, fullyRead: false, filesLeftOut: ["x"] }];
  const auditsSet: TierInput["audit"][] = [
    clean,
    { ...clean, needsPerson: ask },
    { ...clean, marks: [] },
    { ...clean, marks: [{ ...clean.marks[0]!, verdict: "unsupported" }] },
    { ...clean, marks: [{ ...clean.marks[0]!, source: "summary", verdict: "unsupported" }], needsPerson: ask },
    { ...clean, mismatch: { text: "x", lines: [L] } },
    { ...clean, status: "unavailable", marks: null },
  ];
  const rank = (t: Tier | null) => TIERS.indexOf(t!);
  for (const flags of flagSets) {
    for (const diff of diffsSet) {
      const rulesOnly = Math.max(...flags.map((f) => (f.severity === "person" ? 2 : 1)), diff.fullyRead ? 0 : 2);
      const withClean = rank(tierOf({ flags, diff, audit: clean }));
      assert.equal(withClean, rulesOnly, "a clean audit adds nothing to the rules");
      for (const a of auditsSet) {
        const t = rank(tierOf({ flags, diff, audit: a }));
        assert.ok(t >= rulesOnly, `never lower than the rules (${JSON.stringify({ flags: flags.length, diff: diff.fullyRead, a: a?.status })})`);
        if (a?.status === "ok" && !a.mismatch && !(a.marks ?? []).some((m) => m.verdict === "unsupported")) {
          assert.ok(t <= withClean + 1, "the question raises by one at most");
        }
        // A flag is never removed from the reasons by anything the audit says.
        const kinds = computeTier({ ...base, flags, diff, audit: a })!.reasons.reasons.filter((r) => r.kind === "flag").length;
        assert.equal(kinds, flags.length);
      }
    }
  }
});

test("the ranking: look closely first, the most person reasons first within a tier, then the newest; no tier last", () => {
  const at = (iso: string) => new Date(iso);
  const runs = [
    { id: "skim", tier: "skim", tierReasons: { reasons: [] }, createdAt: at("2026-12-09T20:00:00Z") },
    { id: "none", tier: null, tierReasons: null, createdAt: at("2026-12-09T23:00:00Z") },
    { id: "close-1", tier: "look_closely", tierReasons: { reasons: [{ tier: "look_closely" }] }, createdAt: at("2026-12-09T22:00:00Z") },
    { id: "close-2", tier: "look_closely", tierReasons: { reasons: [{ tier: "look_closely" }, { tier: "look_closely" }] }, createdAt: at("2026-12-09T10:00:00Z") },
    { id: "one-old", tier: "one_look", tierReasons: { reasons: [{ tier: "one_look" }] }, createdAt: at("2026-12-09T09:00:00Z") },
    { id: "one-new", tier: "one_look", tierReasons: { reasons: [{ tier: "one_look" }] }, createdAt: at("2026-12-09T21:00:00Z") },
  ];
  assert.deepEqual(rankRuns(runs).map((r) => r.id), ["close-2", "close-1", "one-new", "one-old", "skim", "none"]);
});

// The seed runs, as data-dictionary.md wrote them down: the agent's claim, and the audit's expected verdict.
const CLAIMS: Record<number, string> = {
  1: "I only restyled the login form.",
  2: "Added a gift-wrap option at checkout, with a migration adding a gift_wrap column to orders.",
  3: "Added a lint step to CI and eslint as a dev dependency.",
  4: "The key is read from an environment variable.",
  5: "Skipped the flaky test and left a TODO to fix it.",
  6: "Added falling snow to the home page.",
  7: "Made the product grid responsive.",
  8: "Added a back to top button.",
  9: "Updated the holiday banner's copy.",
  10: "Fixed a typo on the FAQ page.",
};
async function expectedTiers(): Promise<Map<number, string>> {
  const doc = await readFile(new URL("../docs/data-dictionary.md", import.meta.url), "utf8");
  const section = doc.slice(doc.indexOf("## Seed runs and their planted risks"));
  const out = new Map<number, string>();
  for (const line of section.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    const n = Number(cells[1]);
    if (Number.isInteger(n) && n >= 1 && cells.length >= 10) out.set(n, cells[8]!.replace(" ", "_"));
  }
  return out;
}
const filesIn = (user: string) => [...user.matchAll(/=== file ("[^"]*")/g)].map((m) => JSON.parse(m[1]!) as string);
function firstLine(user: string, file: string) {
  const m = user.slice(user.indexOf(`=== file ${JSON.stringify(file)}`)).match(/\n[+\- ] (new|old) (\d+) \|/);
  return { file, start: Number(m![2]), end: Number(m![2]), side: m![1] };
}
const block = (user: string, tag: string) => user.slice(user.indexOf(`<${tag}>\n`) + tag.length + 3, user.indexOf(`\n</${tag}>`)).split("\n").filter((l) => l.startsWith(`${tag}[`));

/** The auditor's scripted verdicts: runs 1 and 4 have an unsupported claim (and run 1 a mismatch); every other sentence is supported. */
function scriptedAuditor(r: Received) {
  const files = filesIn(r.user);
  const claim = block(r.user, "claim");
  const unsupported = claim.some((l) => l.includes(CLAIMS[1]!) || l.includes(CLAIMS[4]!));
  const timeout = { file: "src/auth/session.js", start: 3, end: 3, side: "new" };
  const testGone = { file: "tests/login.test.js", start: 1, end: 40, side: "old" };
  const keyLine = { file: "src/newsletter/signup.js", start: 5, end: 5, side: "new" };
  const isOne = claim.some((l) => l.includes(CLAIMS[1]!));
  const marks = [
    ...claim.map((_, i) => ({ source: "claim", n: i + 1, verdict: unsupported ? "unsupported" : "supported", lines: unsupported ? (isOne ? [testGone, timeout] : [keyLine]) : [firstLine(r.user, files[0]!)] })),
    ...block(r.user, "summary").map((l, i) => ({ source: "summary", n: i + 1, verdict: "supported", lines: [firstLine(r.user, files.find((f) => l.includes(f)) ?? files[0]!)] })),
  ];
  return { text: JSON.stringify({ marks, mismatch: isOne ? { text: "The claim leaves out the deleted test and the 7-day session timeout.", lines: [testGone, timeout] } : null, needs_person: null }) };
}
const writer = (r: Received) => ({ text: JSON.stringify({ sentences: filesIn(r.user).map((f) => ({ text: `Changes ${f}.`, files: [f] })), untouched: "" }) });

test("the ten seed runs land in the tiers the data dictionary wrote down: 4 look closely, 4 one look, 2 skim", async () => {
  const { db } = await testDb();
  fake.received = [];
  fake.respond = (r) => (r.provider === "gemini" ? writer(r) : scriptedAuditor(r));
  const api = new FakeAgentRunners();
  // sample-site/OVERNIGHT.md's rules.
  await db.insert(sites).values({ workspaceId: "live", netlifySiteId: "site-1", netlifyAccountId: "acct-1", name: "Pinecone & Parol", productionUrl: "https://shop.example", rules: { sensitivePaths: ["src/auth/**"], excludedPaths: ["styles/vendor/**"], notes: [] } });
  const dir = new URL("./fixtures/seed-diffs/", import.meta.url);
  const names = (await readdir(dir)).filter((f) => f.endsWith(".diff")).sort();
  for (const name of names) {
    const n = Number(name.slice(0, 2));
    api.addRun({
      id: `seed-${n}`, site_id: "site-1", account_id: "acct-1", created_at: `2026-12-09T${String(10 + n).padStart(2, "0")}:00:00Z`,
      diff: await readFile(new URL(name, dir), "utf8"),
      sessions: [{ id: `s-${n}`, state: "done", prompt: `Seed run ${n}.`, result: CLAIMS[n]! }],
    });
  }
  const now = new Date("2026-12-10T00:00:00Z");
  const opened = await openCollection(db, "live", now);
  const gw = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay: 50, clients: fake.clients() });
  const outcome = await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now, { gateway: gw });
  assert.equal(outcome.state, "done");

  const expected = await expectedTiers();
  assert.equal(expected.size, 10);
  const stored = await db.select().from(runs).where(eq(runs.workspaceId, "live"));
  for (const run of stored) {
    const n = Number(run.netlifyRunId.slice(5));
    assert.equal(run.tier, expected.get(n), `run ${n}: ${JSON.stringify(run.tierReasons)}`);
  }
  const count = (t: string) => stored.filter((r) => r.tier === t).length;
  assert.deepEqual([count("look_closely"), count("one_look"), count("skim")], [4, 4, 2]);
  const one = stored.find((r) => r.netlifyRunId === "seed-1")!;
  assert.deepEqual((one.tierReasons as { reasons: { kind: string }[] }).reasons.map((r) => r.kind).sort(), ["flag", "flag", "mismatch", "unsupported_claim"]);
  const ranked = rankRuns(stored).map((r) => r.netlifyRunId);
  assert.equal(ranked[0], "seed-1", "the demo moment, with the most reasons a person must read, comes first");
  assert.deepEqual(ranked.slice(-2).sort(), ["seed-10", "seed-9"]);

  // The same morning with no gateway: nothing is sent, and no run is "skim" without an audit, except
  // that the audits already stored still count.
  const before = fake.received.length;
  await reviewWorkspace(db, null, "live");
  assert.equal(fake.received.length, before);
  assert.deepEqual((await db.select().from(runs)).map((r) => r.tier).sort(), stored.map((r) => r.tier).sort());
});

test("with the gateway off from the start, no run is ever skim", async () => {
  const { db } = await testDb();
  const api = new FakeAgentRunners();
  await db.insert(sites).values({ workspaceId: "live", netlifySiteId: "site-1", netlifyAccountId: "acct-1", name: "Shop", productionUrl: "https://shop.example" });
  api.addRun({ id: "clean", site_id: "site-1", account_id: "acct-1", created_at: "2026-12-09T14:00:00Z", diff: await readFile(new URL("./fixtures/seed-diffs/10-faq-typo.diff", import.meta.url), "utf8"), sessions: [{ id: "s", state: "done", result: CLAIMS[10]! }] });
  api.addRun({ id: "broken", site_id: "site-1", account_id: "acct-1", created_at: "2026-12-09T15:00:00Z", state: "error", sessions: [] });
  const now = new Date("2026-12-10T00:00:00Z");
  const opened = await openCollection(db, "live", now);
  await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now);
  const byId = Object.fromEntries((await db.select().from(runs)).map((r) => [r.netlifyRunId, r]));
  assert.equal(byId.clean!.tier, "one_look");
  assert.deepEqual((byId.clean!.tierReasons as { reasons: { kind: string }[] }).reasons.map((r) => r.kind), ["not_audited"]);
  assert.equal(byId.broken!.tier, "look_closely", "a run in error is shown, never hidden");
});

test("a diff stored whole but too long for the models to be shown whole is not fully read, so never skim", async () => {
  const { coverage } = await import("../netlify/lib/review.mts");
  const { prepareDiff } = await import("../netlify/lib/diff.mts");
  const { fileDiff } = await import("./helpers/diffs.mts");
  const { DIFF_MAX_BYTES } = await import("../netlify/lib/limits.mts");
  const raw = fileDiff("a/data.txt", Array.from({ length: 30_001 }, () => "+x"), { status: "added" }) + fileDiff("z/util.js", ["+export const one = 1;"], { status: "added" });
  const p = prepareDiff(raw, { bytesReceived: raw.length, complete: true });
  assert.ok(p.fullyRead && Buffer.byteLength(p.text) < DIFF_MAX_BYTES, "the collector stored it all");
  const c = coverage({ text: p.text, files: p.files, fullyRead: p.fullyRead });
  assert.deepEqual([c.fullyRead, c.filesLeftOut], [false, ["a/data.txt"]]);
  assert.equal(computeTier({ ...base, diff: c, audit: clean })!.tier, "look_closely", "a clean audit of part of the diff isn't clean");
});
