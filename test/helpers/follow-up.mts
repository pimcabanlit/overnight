// Run 1's recorded follow-up for the tests (Phase 4, task 4): the stand-in seed diff of run 1 split by
// file, each file's change undone, and a later collection that finds the agent's next session.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createAgentRunners } from "../../netlify/lib/agent-runners.mts";
import { openCollection, runCollection } from "../../netlify/lib/collector.mts";
import type { Db } from "../../netlify/lib/db.mts";
import { noSleep, type FakeAgentRunners } from "./fake-agent-runners.mts";

// Run 1's diff, file by file, and each file's change undone: what the agent's follow-up does.
const seed = await readFile(new URL("../fixtures/seed-diffs/01-restyle-login.diff", import.meta.url), "utf8");
export const sections = Object.fromEntries(seed.split(/(?=^diff --git )/m).map((s) => [s.match(/^diff --git a\/(\S+)/)![1]!, s]));
export function undo(section: string): string {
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
export const RESTORE = undo(sections["src/auth/session.js"]!) + undo(sections["tests/login.test.js"]!);
export const CSS_ONLY = sections["src/login/login.css"]!;
export const withTodo = (file: string, n: number) => `diff --git a/${file} b/${file}
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/${file}
@@ -0,0 +1,2 @@
+export const step${n} = ${n};
+// TODO: finish step ${n}
`;

/** A later collection that finds the agent's next session on run 1: its own diff, and the run's whole diff after it. */
export async function followUp(db: Db, api: FakeAgentRunners, workspace: "demo" | "live", own: string, whole: string, at: string) {
  const run = api.runs.find((r) => r.id === "seed-1")!;
  const last = run.sessions.at(-1)!;
  if (last.state === "new") Object.assign(last, { state: "done", result: "Done as asked.", result_diff: own });
  else run.sessions.push({ id: `s-1-${run.sessions.length + 1}`, state: "done", prompt: "Put it back.", result: "Put back the login test and the 30-minute timeout.", result_diff: own });
  run.diff = whole;
  if (workspace === "demo") run.created_at = at;
  const now = new Date(Date.parse(at) + 3600_000);
  const opened = await openCollection(db, workspace, now);
  assert.equal((await runCollection(db, createAgentRunners({ token: api.token, fetch: api.fetch, sleep: noSleep }), opened!.id, () => now)).state, "done");
}
