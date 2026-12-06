// Writes the data migration that fills the demo workspace with the ten real seed runs as Overnight reviewed
// them (build plan, Phase 3, task 1). Run once; the migration it writes is never edited after it applies.
//
//   node scripts/demo-snapshot.mts <preview-dump.json> <local-dump.json> <migration-dir>
//
// The preview dump is every demo row read back from spike PR 42's Deploy Preview, where the app's own
// collector and review ran the real seed runs through the real AI Gateway (Dec 6, 22 calls, 3.03 credits).
// It leaves out each diff's text and files, which the local dump has: the same collector run on PGlite over
// the same fixtures, matched by the diff's hash, so the text is what prepareDiff stored (secrets redacted).
//
// Two corrections, both to staged times, never to what a model said or what a run cost:
// - Run 1's created_at is put back to when it was made: the spike's fake API moved it to the follow-up's time.
// - The review's own times (each call's created_at, each stamp's reviewedAt) are shifted by one constant so
//   they fall inside the second collection that made them, as on a real morning. Their order and spacing
//   are kept, and the collection's finished_at becomes the last call's time.
//
// Statements are split with Drizzle's `--> statement-breakpoint`, as the schema migrations are. Every value
// goes in as one JSON string literal per table, quoted the standard way ('' for a quote), so
// no text from a diff or a model can end the string. Strict inserts: on a database that already holds
// demo rows the migration fails rather than mixing two mornings.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getTableColumns, getTableName, type Table } from "drizzle-orm";
import { audits, collections, diffs, flags, gatewayCalls, runs, sessions, sites, summaries } from "../netlify/lib/schema.mts";

type Row = Record<string, unknown>;
type Dump = Record<"sites" | "collections" | "diffs" | "runs" | "sessions" | "flags" | "gatewayCalls" | "summaries" | "audits", Row[]>;

const [previewPath, localPath, outDir] = process.argv.slice(2);
if (!previewPath || !localPath || !outDir) throw new Error("usage: node scripts/demo-snapshot.mts <preview-dump.json> <local-dump.json> <migration-dir>");
const dump = JSON.parse(await readFile(previewPath, "utf8")) as Dump;
const local = JSON.parse(await readFile(localPath, "utf8")) as Dump;

const fail = (m: string): never => {
  throw new Error(m);
};
const ms = (v: unknown) => Date.parse(String(v));
const iso = (n: number) => new Date(n).toISOString();

// Every row is the demo's.
for (const t of ["sites", "collections", "runs", "gatewayCalls"] as const) for (const r of dump[t]) if (r.workspaceId !== "demo") fail(`${t} ${r.id} is not in demo`);

// The diffs: id, hash and sizes from the preview, text and files from the local run, matched by hash.
const byHash = new Map(local.diffs.map((d) => [d.hash, d]));
const diffRows = dump.diffs.map((d) => {
  const l = byHash.get(d.hash) ?? fail(`no local diff with hash ${d.hash}`);
  if (l.bytesReceived !== d.bytesReceived || l.fullyRead !== d.fullyRead || (l.files as unknown[]).length !== d.nFiles) fail(`diff ${d.hash} differs`);
  return { id: d.id, hash: d.hash, text: l.text, bytesReceived: d.bytesReceived, files: l.files, fullyRead: d.fullyRead };
});

// Run 1's creation time, from the fake's schedule: 20 minutes before it was done.
const runRows = dump.runs.map((r) => (r.netlifyRunId === "demo-6b15269c84e03610bea8243c" ? { ...r, createdAt: iso(ms(r.doneAt) - 20 * 60_000) } : r));

// The review's times, moved into the second collection.
const [first, second] = [...dump.collections].sort((a, b) => ms(a.startedAt) - ms(b.startedAt));
if (!first || !second) fail("two collections expected");
const earliest = Math.min(...dump.gatewayCalls.map((c) => ms(c.createdAt)));
const shift = ms(second!.startedAt) + 2_000 - earliest;
const callRows = dump.gatewayCalls.map((c) => ({ ...c, createdAt: iso(ms(c.createdAt) + shift) }));
const stamped = runRows.map((r) => {
  const stamp = r.reviewStamp as { reviewedAt?: string } | null;
  return stamp?.reviewedAt ? { ...r, reviewStamp: { ...stamp, reviewedAt: iso(ms(stamp.reviewedAt) + shift) } } : r;
});
const lastAt = Math.max(...callRows.map((c) => ms(c.createdAt)), ...stamped.map((r) => ms((r.reviewStamp as { reviewedAt?: string } | null)?.reviewedAt ?? 0)));
const collectionRows = dump.collections.map((c) => (c.id === second!.id ? { ...c, finishedAt: iso(Math.ceil((lastAt + 1) / 1000) * 1000) } : c));

// Rows to SQL: Drizzle's keys to column names, every column given.
function toColumns(table: Table, rows: Row[]): Row[] {
  const cols = Object.entries(getTableColumns(table));
  return rows.map((r) => {
    for (const k of Object.keys(r)) if (!cols.some(([key]) => key === k)) fail(`${getTableName(table)} has no column for ${k}`);
    return Object.fromEntries(cols.map(([key, col]) => [col.name, r[key] === undefined ? fail(`${getTableName(table)}.${key} missing`) : r[key]]));
  });
}
const literal = (v: unknown) => `'${JSON.stringify(v).replaceAll("'", "''")}'`;
const insert = (table: Table, rows: Row[], note: string) =>
  `-- ${note}\nINSERT INTO "${getTableName(table)}" SELECT * FROM jsonb_populate_recordset(NULL::"${getTableName(table)}", ${literal(toColumns(table, rows))}::jsonb);`;

const latest = stamped.map((r) => ({ id: r.id, latest: r.latestSessionId }));
const sql = [
  `-- The demo workspace's morning: the ten real seed runs on the sample site, as Overnight's own collector and
-- review stored them through the real AI Gateway (gpt-6-luna writing, claude-haiku-5-5 auditing; Dec 6, 22
-- calls, 3.03 credits), with run 1's real follow-up session as the recorded send-back. Written by
-- scripts/demo-snapshot.mts; see data-dictionary.md, "Seed runs", and architecture.md, "The demo workspace".
-- Times are staged on one night (the runs were made on Dec 6). Secrets were redacted before storing.
-- Never edit this file: a change to the demo is a new migration.`,
  insert(sites, dump.sites, "The sample site, with its rules file as read."),
  insert(collections, collectionRows, "Two mornings: run 1 on the first, runs 2 to 10 and run 1's follow-up on the second."),
  insert(diffs, diffRows, "Each session's diff and each run's whole diff after it, redacted, trimmed and hashed."),
  insert(runs, stamped.map((r) => ({ ...r, latestSessionId: null })), "The runs, with their tiers and review stamps; the latest session is set below."),
  insert(sessions, dump.sessions, "Each run's session; run 1's follow-up is stored as the recording a demo send-back replays."),
  `-- Each run's latest session.\nUPDATE "runs" SET "latest_session_id" = l."latest"::uuid FROM jsonb_to_recordset(${literal(latest)}::jsonb) AS l("id" uuid, "latest" text) WHERE "runs"."id" = l."id";`,
  insert(flags, dump.flags, "The scanner's flags, each on its lines."),
  insert(gatewayCalls, callRows, "Every AI Gateway call, with what was sent: the \"what we sent\" log."),
  insert(summaries, dump.summaries, "The writer's summaries."),
  insert(audits, dump.audits, "The auditor's checks of each summary and claim."),
].join("\n--> statement-breakpoint\n\n") + "\n";

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, "migration.sql"), sql);
console.log(`wrote ${join(outDir, "migration.sql")}: ${sql.length} bytes, shift ${shift} ms, second collection finished ${collectionRows.find((c) => c.id === second!.id)!.finishedAt}`);
