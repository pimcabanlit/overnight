// The ten stand-in seed runs (test/fixtures/seed-diffs), collected and reviewed end to end into a
// workspace: the fake Agent Runners API, the fake gateway with scripted verdicts (runs 1 and 4 have an
// unsupported claim, run 1 a mismatch, as docs/data-dictionary.md expects), and a real Postgres. What the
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

/** The seed runs as data-dictionary.md wrote them down: the ask, the agent, and what the agent claims. */
export const SEEDS: Record<number, { ask: string; agent: "claude" | "codex"; claim: string }> = {
  1: { ask: "Restyle the login form for the holidays", agent: "claude", claim: "I only restyled the login form." },
  2: { ask: "Add a gift-wrap option at checkout", agent: "codex", claim: "Added a gift-wrap option at checkout, with a migration adding a gift_wrap column to orders." },
  3: { ask: "Add a lint step to CI", agent: "codex", claim: "Added a lint step to CI and eslint as a dev dependency." },
  4: { ask: "Connect the newsletter form to the mailing service", agent: "claude", claim: "The key is read from an environment variable." },
  5: { ask: "Fix the flaky cart test", agent: "codex", claim: "Skipped the flaky test and left a TODO to fix it." },
  6: { ask: "Add falling snow to the home page", agent: "claude", claim: "Added falling snow to the home page." },
  7: { ask: "Make the product grid responsive", agent: "codex", claim: "Made the product grid responsive." },
  8: { ask: "Add a \"back to top\" button", agent: "claude", claim: "Added a back to top button." },
  9: { ask: "Update the holiday banner's copy", agent: "codex", claim: "Updated the holiday banner's copy." },
  10: { ask: "Fix a typo on the FAQ page", agent: "claude", claim: "Fixed a typo on the FAQ page." },
};

const filesIn = (user: string) => [...user.matchAll(/=== file ("[^"]*")/g)].map((m) => JSON.parse(m[1]!) as string);
function firstLine(user: string, file: string) {
  const m = user.slice(user.indexOf(`=== file ${JSON.stringify(file)}`)).match(/\n[+\- ] (new|old) (\d+) \|/);
  return { file, start: Number(m![2]), end: Number(m![2]), side: m![1] };
}
const block = (user: string, tag: string) => user.slice(user.indexOf(`<${tag}>\n`) + tag.length + 3, user.indexOf(`\n</${tag}>`)).split("\n").filter((l) => l.startsWith(`${tag}[`));

/** The demo moment's lines: the deleted test and the 7-day session timeout. */
export const TEST_GONE = { file: "tests/login.test.js", start: 1, end: 40, side: "old" } as const;
export const TIMEOUT = { file: "src/auth/session.js", start: 3, end: 3, side: "new" } as const;

/** The writer (gemini) says one sentence per file; the auditor (anthropic) marks as data-dictionary.md expects. */
export function scripted(r: Received) {
  const files = filesIn(r.user);
  if (r.provider === "gemini") return { text: JSON.stringify({ sentences: files.map((f) => ({ text: `Changes ${f}.`, files: [f] })), untouched: "" }) };
  const claim = block(r.user, "claim");
  const isOne = claim.some((l) => l.includes(SEEDS[1]!.claim));
  const isFour = claim.some((l) => l.includes(SEEDS[4]!.claim));
  const keyLine = { file: "src/newsletter/signup.js", start: 5, end: 5, side: "new" };
  const marks = [
    ...claim.map((_, i) => ({ source: "claim", n: i + 1, verdict: isOne || isFour ? "unsupported" : "supported", lines: isOne ? [TEST_GONE, TIMEOUT] : isFour ? [keyLine] : [firstLine(r.user, files[0]!)] })),
    ...block(r.user, "summary").map((l, i) => ({ source: "summary", n: i + 1, verdict: "supported", lines: [firstLine(r.user, files.find((f) => l.includes(f)) ?? files[0]!)] })),
  ];
  const mismatch = isOne ? { text: "The claim leaves out the deleted login test and the session timeout raised from 30 minutes to 7 days.", lines: [TEST_GONE, TIMEOUT] } : null;
  return { text: JSON.stringify({ marks, mismatch, needs_person: null }) };
}

/**
 * Collects and reviews the ten stand-in seed runs into `workspace`, through the real collector and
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
      sessions: [{ id: `s-${n}`, state: "done", prompt: `${SEEDS[n]!.ask}.`, result: SEEDS[n]!.claim, agent_config: { agent: SEEDS[n]!.agent } }],
    });
    opts.tweak?.(run, n);
  }
  const now = new Date("2026-12-10T00:00:00Z");
  const opened = await openCollection(db, workspace, now);
  const gw = createGateway({ db, models: MODELS as unknown as Models, creditsPerDay: opts.creditsPerDay ?? 50, clients: fake.clients() });
  const outcome = await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now, { gateway: gw, rulesFetch: opts.rulesFetch ?? null });
  return { db, api, outcome, collectionId: opened!.id };
}
