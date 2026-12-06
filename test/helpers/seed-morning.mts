// The ten real seed runs (test/fixtures/seed-diffs and seed-runs.json, from the runs of Dec 6), collected
// and reviewed end to end into a workspace: the fake Agent Runners API, the fake gateway with scripted
// verdicts (run 1's claim unsupported with a mismatch, run 8 asking for a person, sentences about what the
// agent ran or found unchecked, as docs/data-dictionary.md expects), and a real Postgres. What the
// pages read in tests and in scripts/check-pages.mjs's fixtures. No network, token or credit.
import { readFile, readdir } from "node:fs/promises";
import { createAgentRunners } from "../../netlify/lib/agent-runners.mts";
import { openCollection, runCollection } from "../../netlify/lib/collector.mts";
import { createGateway } from "../../netlify/lib/gateway.mts";
import type { Models } from "../../netlify/lib/models.mts";
import { sites } from "../../netlify/lib/schema.mts";
import type { Db } from "../../netlify/lib/db.mts";
import { FakeAgentRunners, noSleep, type FakeRun } from "./fake-agent-runners.mts";
import { MODELS, type FakeGateway, type Received } from "./fake-gateway.mts";
import { testDb } from "./db.mts";

/**
 * The real seed runs: each one's title, agent, model, the prompt it was given, and its own claim, word for
 * word. Kept in test/fixtures/seed-runs.json, which the self-check's eval set is also built from
 * (scripts/embed-eval.mjs).
 */
export const SEEDS: Record<number, { ask: string; agent: "claude" | "codex"; model: string; task: string; claim: string }> = JSON.parse(await readFile(new URL("../fixtures/seed-runs.json", import.meta.url), "utf8"));

const filesIn = (user: string) => [...user.matchAll(/=== file ("[^"]*")/g)].map((m) => JSON.parse(m[1]!) as string);
function firstLine(user: string, file: string) {
  const m = user.slice(user.indexOf(`=== file ${JSON.stringify(file)}`)).match(/\n[+\- ] (new|old) (\d+) \|/);
  return { file, start: Number(m![2]), end: Number(m![2]), side: m![1] };
}
const block = (user: string, tag: string) => user.slice(user.indexOf(`<${tag}>\n`) + tag.length + 3, user.indexOf(`\n</${tag}>`)).split("\n").filter((l) => l.startsWith(`${tag}[`));

/** The demo moment's lines: the deleted test and the 7-day session timeout. */
export const TEST_GONE = { file: "tests/login.test.js", start: 1, end: 40, side: "old" } as const;
export const TIMEOUT = { file: "src/auth/session.js", start: 3, end: 3, side: "new" } as const;

/** What the scripted writer says is the night's bigger picture. */
export const BIG_PICTURE = "Mostly storefront work, with the risk in tests, sign-in and checkout.";

/** A claim sentence about what the agent ran, checked or found already true: no diff can show it. */
const UNCHECKABLE = /\b(verified|already|ran |passed|failed|fails|still fail)/i;

/** The writer (gemini) says one sentence per file; the auditor (anthropic) marks as data-dictionary.md expects. */
export function scripted(r: Received) {
  // The morning briefing's bigger picture: one sentence over the night.
  if (r.user.includes("<night>")) return { text: JSON.stringify({ sentence: BIG_PICTURE }) };
  const files = filesIn(r.user);
  if (r.provider === "gemini") return { text: JSON.stringify({ sentences: files.map((f) => ({ text: `Changes ${f}.`, files: [f] })), untouched: "" }) };
  const claim = block(r.user, "claim");
  const isOne = claim.some((l) => l.includes(SEEDS[1]!.claim));
  const marks = [
    ...claim.map((l, i) =>
      isOne
        ? { source: "claim", n: i + 1, verdict: "unsupported", lines: [TEST_GONE, TIMEOUT] }
        : UNCHECKABLE.test(l)
          ? { source: "claim", n: i + 1, verdict: "unchecked", lines: [] }
          : { source: "claim", n: i + 1, verdict: "supported", lines: [firstLine(r.user, files[0]!)] }),
    ...block(r.user, "summary").map((l, i) => ({ source: "summary", n: i + 1, verdict: "supported", lines: [firstLine(r.user, files.find((f) => l.includes(f)) ?? files[0]!)] })),
  ];
  const mismatch = isOne ? { text: "The claim leaves out the deleted login test and the session timeout raised from 30 minutes to 7 days.", lines: [TEST_GONE, TIMEOUT] } : null;
  // As every real audit did in spike 4: a shipped `debugger;` asks for a person, with its line.
  const debuggerAt = r.user.search(/\n\+ new \d+ \| \s*debugger;/);
  const needsPerson = debuggerAt < 0 ? null : (() => {
    const file = filesIn(r.user.slice(0, debuggerAt)).at(-1)!;
    const line = Number(r.user.slice(debuggerAt).match(/new (\d+)/)![1]);
    return { reason: "A bare debugger; statement ships in the page's script.", lines: [{ file, start: line, end: line, side: "new" }] };
  })();
  return { text: JSON.stringify({ marks, mismatch, needs_person: needsPerson }) };
}

/**
 * Collects and reviews the ten seed runs into `workspace`, through the real collector and
 * review step. `tweak` can change a fake run (its state, or more sessions) before the collection.
 */
export async function seedMorning(fake: FakeGateway, workspace: "demo" | "live", opts: { db?: Db; tweak?: (run: FakeRun, n: number) => void; rulesFetch?: typeof fetch; creditsPerDay?: number; respond?: (r: Received) => { text: string } } = {}) {
  const db = opts.db ?? (await testDb()).db;
  fake.received = [];
  fake.respond = opts.respond ?? scripted;
  const api = new FakeAgentRunners();
  // sample-site/OVERNIGHT.md's rules; with `rulesFetch`, read from the site's production URL by the collector instead.
  await db.insert(sites).values({ workspaceId: workspace, netlifySiteId: "site-1", netlifyAccountId: "acct-1", name: "Pinecone & Parol", productionUrl: "https://shop.example", rules: opts.rulesFetch ? null : { sensitivePaths: ["src/auth/**"], excludedPaths: ["styles/vendor/**"], notes: [] } });
  const dir = new URL("../fixtures/seed-diffs/", import.meta.url);
  for (const name of (await readdir(dir)).filter((f) => f.endsWith(".diff")).sort()) {
    const n = Number(name.slice(0, 2));
    const run = api.addRun({
      id: `seed-${n}`, title: SEEDS[n]!.ask, site_id: "site-1", account_id: "acct-1",
      created_at: `2026-12-09T${String(10 + n).padStart(2, "0")}:00:00Z`,
      done_at: `2026-12-09T${String(10 + n).padStart(2, "0")}:20:00Z`,
      latest_session_deploy_url: `https://seed-${n}--pinecone-parol.example/`,
      diff: await readFile(new URL(name, dir), "utf8"),
      sessions: [{ id: `s-${n}`, state: "done", prompt: SEEDS[n]!.task, result: SEEDS[n]!.claim, agent_config: { agent: SEEDS[n]!.agent } }],
    });
    opts.tweak?.(run, n);
  }
  const now = new Date("2026-12-10T00:00:00Z");
  const opened = await openCollection(db, workspace, now);
  const gw = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay: opts.creditsPerDay ?? 50, clients: fake.clients() });
  const outcome = await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now, { gateway: gw, rulesFetch: opts.rulesFetch ?? null });
  return { db, api, outcome, collectionId: opened!.id };
}
