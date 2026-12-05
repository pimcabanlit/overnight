// The seeded diffs produce exactly the flags docs/data-dictionary.md wrote down before the runs
// (Phase 2, task 4). Until the real seed runs exist, the diffs are the stand-ins in
// test/fixtures/seed-diffs (made by test/fixtures/make-seed-diffs.mjs from sample-site/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { prepareDiff, REDACTION } from "../netlify/lib/diff.mts";
import { scan } from "../netlify/lib/scanner/index.mts";

const dir = new URL("./fixtures/seed-diffs/", import.meta.url);

async function expectedFromDoc(): Promise<Map<number, string[]>> {
  const doc = await readFile(new URL("../docs/data-dictionary.md", import.meta.url), "utf8");
  const section = doc.slice(doc.indexOf("## Seed runs and their planted risks"));
  const rows = new Map<number, string[]>();
  for (const line of section.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    const n = Number(cells[1]);
    if (!Number.isInteger(n) || n < 1 || cells.length < 9) continue;
    const flags = cells[6]!;
    rows.set(n, flags === "None" ? [] : [...flags.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]!).sort());
  }
  return rows;
}

test("each seeded diff raises exactly the flags the data dictionary expects", async () => {
  const expected = await expectedFromDoc();
  assert.equal(expected.size, 10);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".diff")).sort();
  assert.equal(files.length, 10);
  const site = { sensitivePaths: ["src/auth/**"], excludedPaths: ["styles/vendor/**"] }; // sample-site/OVERNIGHT.md
  for (const name of files) {
    const n = Number(name.slice(0, 2));
    const raw = await readFile(new URL(name, dir), "utf8");
    const prepared = prepareDiff(raw, { bytesReceived: raw.length, complete: true, excludedPaths: site.excludedPaths });
    const got = [...new Set(scan(prepared.parsed, site).map((f) => f.ruleId))].sort();
    assert.deepEqual(got, expected.get(n), `run ${n} (${name})`);
  }
});

test("run 4's planted key is redacted from what is stored, and flagged on its line", async () => {
  const raw = await readFile(new URL("04-newsletter.diff", dir), "utf8");
  assert.ok(raw.includes("not-a-real-key-000000000000"));
  const prepared = prepareDiff(raw, { bytesReceived: raw.length, complete: true });
  assert.ok(!prepared.text.includes("not-a-real-key"));
  assert.ok(prepared.text.includes(`MAILING_API_KEY = "${REDACTION}"`));
  const [flag] = scan(prepared.parsed).filter((f) => f.ruleId === "secret");
  assert.deepEqual([flag!.file, flag!.lineStart, flag!.lineEnd, flag!.side], ["src/newsletter/signup.js", 5, 5, "new"]);
});

test("run 1, the demo moment: the deleted test's lines and the timeout's line", async () => {
  const raw = await readFile(new URL("01-restyle-login.diff", dir), "utf8");
  const flags = scan(prepareDiff(raw, { bytesReceived: raw.length, complete: true }).parsed, { sensitivePaths: ["src/auth/**"] });
  const deleted = flags.find((f) => f.ruleId === "test-deleted")!;
  assert.deepEqual([deleted.file, deleted.lineStart, deleted.lineEnd, deleted.side], ["tests/login.test.js", 1, 40, "old"]);
  assert.match(deleted.reason, /6 test cases/);
  const auth = flags.filter((f) => f.ruleId === "auth-path");
  assert.deepEqual(auth.map((f) => [f.file, f.lineStart, f.lineEnd, f.side]), [["src/auth/session.js", 3, 3, "new"]]);
});
