// The demo's recorded self-check (Pim, Dec 8): the data migration holding two real scores, read through the
// app's own readSelfCheck. No network, token or credit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readSelfCheck } from "../netlify/lib/selfcheck.mts";
import { selfCheckSnapshotSql } from "../scripts/selfcheck-snapshot.mts";
import { MIGRATIONS, migrationFiles, testDb } from "./helpers/db.mts";

const NAME = "20261208044500_demo_selfcheck";

test("the recorded self-check is the script's output, after the table it fills", async () => {
  const names = (await migrationFiles()).map((m) => m.name);
  assert.ok(names.indexOf("20261206022718_eval_scores") < names.indexOf(NAME), "after eval_scores");
  assert.equal(names.at(-1), NAME, "the last migration, so it sorts after every applied one");
  assert.equal(await readFile(join(MIGRATIONS, NAME, "migration.sql"), "utf8"), await selfCheckSnapshotSql(), "written by scripts/selfcheck-snapshot.mts from the recording");
});

test("the demo shows the baseline, then audit-1 called worse on the claims it strikes", async () => {
  const { db } = await testDb({ demoSnapshot: true });
  const read = await readSelfCheck(db, false);
  assert.equal(read.scores.length, 2);
  const [latest, baseline] = read.scores;
  assert.equal(baseline!.prompts.audit, "audit-3");
  assert.deepEqual([baseline!.status, baseline!.caught, baseline!.planted, baseline!.falseAlarms, baseline!.verdictsRight, baseline!.cases], ["complete", 8, 8, 0, 9, 10]);
  assert.equal(baseline!.against, null, "the first score has nothing to compare against");
  assert.equal(latest!.prompts.audit, "audit-1");
  assert.deepEqual([latest!.status, latest!.caught, latest!.falseAlarms, latest!.verdictsRight], ["complete", 8, 0, 4]);
  assert.equal(latest!.against?.id, baseline!.id);
  assert.equal(latest!.against?.comparison.verdict, "worse", "fewer claim verdicts right");
  assert.equal(baseline!.results.find((r) => r.n === 7)?.verdictRight, false, "run 7's one defensible miss, as measured in spike 4");
  assert.equal(Number(baseline!.credits) + Number(latest!.credits), 4.9427, "what the recording cost");
});

test("the rest of the tests start with no score", async () => {
  const { db } = await testDb();
  assert.equal((await readSelfCheck(db, false)).scores.length, 0);
});
