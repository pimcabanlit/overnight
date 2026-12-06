// Demo snapshot only, never merged (approved by Pim on Dec 6). Collects the ten real seed runs into this
// preview's demo workspace with the app's own collector and review, through the real AI Gateway, exactly as
// a morning: the runs come from a fake of the Agent Runners API serving what the real runs returned
// (test/fixtures/seed-real), so no API call is made and no run is started. Then the rows are read back for
// the migration that ships them (scripts/demo-snapshot.mjs).
//
// Two collections, as the tests' follow-up does (test/helpers/follow-up.mts): the morning of Dec 6 (UTC day
// 2026-12-05) finds run 1; the morning of Dec 7 finds runs 2 to 10 and run 1's real follow-up session, which
// the demo workspace stores as its recording. Run times are placed on one night for the demo; the runs
// themselves were made on Dec 6. Netlify IDs are prefixed `demo-` so the live workspace, which watches the
// same sample site, can collect the same sessions without a clash.
import { and, eq, inArray } from "drizzle-orm";
import { createAgentRunners } from "./agent-runners.mts";
import { openCollection, runCollection } from "./collector.mts";
import type { Db } from "./db.mts";
import { createGateway, type Gateway } from "./gateway.mts";
import { parseModels } from "./models.mts";
import { createProviderClients } from "./providers.mts";
import { reviewWorkspace } from "./review.mts";
import { writeBigPicture } from "./briefing.mts";
import { audits, collections, diffs, flags, gatewayCalls, runs, sessions, sites, summaries } from "./schema.mts";
import { FakeAgentRunners, noSleep } from "../../test/helpers/fake-agent-runners.mts";
import { DEMO } from "./spike-demo-fixtures.generated.mts";

const W = "demo";
const SITE = { id: "overnight-sample-pim", account: "ephraim-cabanlit", url: "https://overnight-sample-pim.netlify.app" };
/** A hard cap for this spike on the preview's database branch; the ten reviews were measured at about 3.3. */
const CREDITS_CAP = 8;

export const AT = {
  first: new Date("2026-12-05T22:00:00Z"), // 6:00 AM Dec 6 in Manila
  followUp: "2026-12-06T13:10:00Z",
  second: new Date("2026-12-06T22:00:00Z"), // 6:00 AM Dec 7 in Manila
};
const runAt = (seed: number) => seed === 1 ? "2026-12-05T14:20:00Z" : new Date(Date.parse("2026-12-06T13:30:00Z") + (seed - 2) * 25 * 60_000).toISOString();
const plus = (iso: string, min: number) => new Date(Date.parse(iso) + min * 60_000).toISOString();

export function gateway(db: Db, env: { get(k: string): string | undefined }): Gateway {
  return createGateway({ db, models: parseModels(env.get("OVERNIGHT_MODELS")), creditsPerDay: CREDITS_CAP, clients: createProviderClients() });
}

/** Run 1's diff split by file, and each file's change undone: the follow-up's own diff, derived from the run's diff before and after it. */
function sectionsOf(text: string) {
  return Object.fromEntries(text.split(/(?=^diff --git )/m).filter(Boolean).map((s) => [s.match(/^diff --git a\/(\S+)/)![1]!, s]));
}
function undo(section: string): string {
  return section
    .split("\n")
    .map((l) => {
      if (l.startsWith("deleted file mode")) return l.replace("deleted", "new");
      if (l.startsWith("index ")) return l.replace(/index (\w+)\.\.(\w+)/, "index $2..$1");
      if (l.startsWith("--- a/") && section.includes("+++ /dev/null")) return "--- /dev/null";
      if (l === "+++ /dev/null") return `+++ b/${section.match(/^--- a\/(\S+)/m)![1]}`;
      if (l.startsWith("@@")) return l.replace(/^@@ -(\S+) \+(\S+) @@/, "@@ -$2 +$1 @@");
      if (l.startsWith("-") && !l.startsWith("---")) return `+${l.slice(1)}`;
      if (l.startsWith("+") && !l.startsWith("+++")) return `-${l.slice(1)}`;
      return l;
    })
    .join("\n");
}

export async function collectDemo(db: Db, gw: Gateway): Promise<unknown> {
  const existing = await db.select({ id: collections.id }).from(collections).where(eq(collections.workspaceId, W));
  if (existing.length) return { refused: "the demo workspace already has collections on this branch" };
  await db.insert(sites).values({ workspaceId: W, netlifySiteId: SITE.id, netlifyAccountId: SITE.account, name: "Pinecone & Parol", productionUrl: SITE.url });
  // The rules file, read by the collector's own refresh from the site's production URL: here, the file as committed.
  const rulesFetch = (async (input: RequestInfo | URL) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    return u.origin === SITE.url && u.pathname === "/OVERNIGHT.md" ? new Response(DEMO.rulesFile, { headers: { "content-type": "text/markdown" } }) : new Response("Not Found", { status: 404 });
  }) as typeof fetch;

  const api = new FakeAgentRunners();
  const client = () => createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep });
  const add = (r: (typeof DEMO.runs)[number]) =>
    api.addRun({
      id: `demo-${r.runId}`, title: r.title, site_id: SITE.id, account_id: SITE.account, state: "done",
      created_at: runAt(r.seed), done_at: plus(runAt(r.seed), 20), diff: r.diff,
      sessions: [{ id: `demo-${r.sessionId}`, state: "done", prompt: r.prompt, result: r.result, agent_config: { agent: r.agent, model: r.model }, usage: { total_credits_cost: r.credits } }],
    });

  // The first morning: run 1 only, with no model (its review comes with the second morning's, from the same code).
  const one = add(DEMO.runs.find((r) => r.seed === 1)!);
  const first = await openCollection(db, W, AT.first);
  const a = await runCollection(db, client(), first!.id, () => AT.first, { gateway: null, rulesFetch });

  // Run 1's real follow-up session: its own diff puts back the test and the timeout; the run's whole diff after it is the restyle alone.
  const s = sectionsOf(one.diff!);
  one.sessions.push({ id: `demo-${DEMO.sendback.sessionId}`, state: "done", prompt: DEMO.sendback.prompt, result: DEMO.sendback.result, result_diff: undo(s["src/auth/session.js"]!) + undo(s["tests/login.test.js"]!), agent_config: { agent: "codex", model: DEMO.sendback.model }, usage: { total_credits_cost: DEMO.sendback.credits } });
  one.diff = DEMO.sendback.wholeAfter;
  one.created_at = AT.followUp;
  for (const r of DEMO.runs.filter((r) => r.seed !== 1)) add(r);
  const second = await openCollection(db, W, AT.second);
  const b = await runCollection(db, client(), second!.id, () => AT.second, { gateway: gw, rulesFetch });
  return { first: a, second: b };
}

/** Reviews the demo's open runs again: a failed summary or audit is asked again, and every cached one costs nothing. */
export async function reviewAgain(db: Db, gw: Gateway): Promise<unknown> {
  const counts = await reviewWorkspace(db, gw, W);
  const [latest] = await db.select().from(collections).where(and(eq(collections.workspaceId, W), eq(collections.day, AT.second.toISOString().slice(0, 10))));
  const bigPicture = latest && !latest.bigPicture ? await writeBigPicture(db, gw, W, latest.id) : "kept";
  return { counts, bigPicture };
}

/** Every row the demo workspace holds, for the migration. */
export async function dumpDemo(db: Db) {
  const runRows = await db.select().from(runs).where(eq(runs.workspaceId, W));
  const runIds = runRows.map((r) => r.id);
  const sessionRows = runIds.length ? await db.select().from(sessions).where(inArray(sessions.runId, runIds)) : [];
  const diffIds = [...new Set(sessionRows.flatMap((s) => [s.diffId, s.runDiffId]).filter((x): x is string => !!x))];
  const callRows = await db.select().from(gatewayCalls).where(eq(gatewayCalls.workspaceId, W));
  const callIds = callRows.map((c) => c.id);
  return {
    sites: await db.select().from(sites).where(eq(sites.workspaceId, W)),
    collections: await db.select().from(collections).where(eq(collections.workspaceId, W)),
    diffs: diffIds.length ? await db.select().from(diffs).where(inArray(diffs.id, diffIds)) : [],
    runs: runRows,
    sessions: sessionRows,
    flags: runIds.length ? await db.select().from(flags).where(inArray(flags.runId, runIds)) : [],
    gatewayCalls: callRows,
    summaries: callIds.length ? await db.select().from(summaries).where(inArray(summaries.callId, callIds)) : [],
    audits: callIds.length ? await db.select().from(audits).where(inArray(audits.callId, callIds)) : [],
  };
}
