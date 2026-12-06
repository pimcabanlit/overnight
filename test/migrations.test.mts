import { test } from "node:test";
import assert from "node:assert/strict";
import { migrationFiles, testDb } from "./helpers/db.mts";
import { workspaces } from "../netlify/lib/schema.mts";

test("migration names are <number>_<slug> and sort in the order they were written", async () => {
  const files = await migrationFiles();
  assert.ok(files.length >= 2);
  for (const f of files) assert.match(f.name, /^\d{14}_[a-z0-9_-]+$/, f.name);
  const names = files.map((f) => f.name);
  assert.deepEqual([...names].sort(), names);
});

test("every migration applies on an empty Postgres, and the workspaces are seeded", async () => {
  const { db, client } = await testDb({ demoSnapshot: true });
  const rows = await db.select().from(workspaces).orderBy(workspaces.id);
  assert.deepEqual(rows.map((r) => [r.id, r.replaysSendBacks]), [["demo", true], ["live", false]]);
  const tables = await client.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
  );
  assert.deepEqual(tables.rows.map((r) => r.table_name), [
    "answers", "audits", "budget_days", "collections", "decisions", "diffs", "eval_scores", "flags", "gateway_calls",
    "notes", "reviewer_sessions", "runs", "saved_notes", "send_backs", "sessions", "sites", "summaries", "usage_counters", "workspaces",
  ]);
  await client.close();
});

test("the data dictionary names every table the schema has", async () => {
  const { readFile } = await import("node:fs/promises");
  const doc = await readFile(new URL("../docs/data-dictionary.md", import.meta.url), "utf8");
  for (const t of ["workspaces", "sites", "collections", "runs", "sessions", "diffs", "flags", "answers", "summaries", "audits", "gateway_calls", "decisions", "send_backs", "notes", "usage_counters", "budget_days", "reviewer_sessions", "saved_notes", "eval_scores"]) {
    assert.ok(doc.includes("`" + t + "`"), t);
  }
});
