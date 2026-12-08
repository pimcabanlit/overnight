// Writes the demo's recorded self-check (Pim, Dec 8): the two scores read back from PR 55's Deploy Preview,
// with each run's details rebuilt by the self-check's own scoreCase and totals from what the models gave
// (test/fixtures/selfcheck-recorded.json), so the stored rows are exactly what readSelfCheck expects.
//   node scripts/selfcheck-snapshot.mts <migration-dir>
// Once only: a change is a new migration, never an edit (data-dictionary.md, eval_scores).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EVAL_SET } from "../netlify/lib/eval-set.generated.mts";
import { RULES_VERSION } from "../netlify/lib/scanner/index.mts";
import { scoreCase, totals } from "../netlify/lib/selfcheck.mts";

type Got = Parameters<typeof scoreCase>[1];
type Recorded = { evalVersion: string; scores: { id: string; createdAt: string; auditPrompt: string; credits: string; cases: { n: number; got: Got }[] }[] };

export async function selfCheckSnapshotSql(): Promise<string> {
  const rec = JSON.parse(await readFile(new URL("../test/fixtures/selfcheck-recorded.json", import.meta.url), "utf8")) as Recorded;
  if (rec.evalVersion !== EVAL_SET.version) throw new Error(`the recording is of eval set ${rec.evalVersion}, not ${EVAL_SET.version}`);
  const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
  const rows = rec.scores.map((s) => {
    const results = EVAL_SET.cases.map((c) => {
      const got = s.cases.find((x) => x.n === c.n)?.got;
      if (!got) throw new Error(`run ${c.n} missing from ${s.auditPrompt}`);
      return scoreCase(c, got);
    });
    const t = totals(results);
    const values = [q(s.id), q(s.createdAt), q(EVAL_SET.version), q(EVAL_SET.source), q(RULES_VERSION), q("openai"), q("gpt-6-luna"), q("anthropic"), q("claude-haiku-5-5"), q("summary-1"), q(s.auditPrompt), q(t.status), t.planted, t.caught, t.clean, t.falseAlarms, t.cases, t.verdictsRight, s.credits, `${q(JSON.stringify(results))}::jsonb`];
    return `(${values.join(", ")})`;
  });
  return [
    "-- The demo's self-check (Pim, Dec 8): two real scores of the ten seed runs through the real AI Gateway",
    "-- (gpt-6-luna writing, claude-haiku-5-5 auditing), recorded on PR 55's Deploy Preview for 4.94 credits:",
    "-- today's prompts (audit-3) as the baseline, then the older audit-1, which strikes honest claims, as the",
    "-- change the self-check calls worse. Times are staged after the demo's mornings (recorded Dec 8); what",
    "-- each run got is as measured. Written by scripts/selfcheck-snapshot.mts. Never edit this file.",
    "INSERT INTO \"eval_scores\" (\"id\", \"created_at\", \"eval_version\", \"eval_source\", \"rules_version\", \"writer_provider\", \"writer_model\", \"auditor_provider\", \"auditor_model\", \"summary_prompt\", \"audit_prompt\", \"status\", \"planted\", \"caught\", \"clean\", \"false_alarms\", \"cases\", \"verdicts_right\", \"credits\", \"details\") VALUES",
    rows.join(",\n") + "\nON CONFLICT (\"id\") DO NOTHING;",
    "",
  ].join("\n");
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (!dir) throw new Error("usage: node scripts/selfcheck-snapshot.mts <migration-dir>");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "migration.sql"), await selfCheckSnapshotSql());
}
