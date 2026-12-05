// Each rule on hand-written diffs (Phase 2, task 4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDiff, prepareDiff } from "../netlify/lib/diff.mts";
import { RULES, RULES_VERSION, scan } from "../netlify/lib/scanner/index.mts";
import { FLAGS_PER_DIFF_MAX } from "../netlify/lib/limits.mts";
import { fileDiff } from "./helpers/diffs.mts";

const flagsOf = (raw: string, site = {}) => scan(prepareDiff(raw, { bytesReceived: raw.length, complete: true }).parsed, site);
const only = (raw: string, rule: string, site = {}) => flagsOf(raw, site).filter((f) => f.ruleId === rule).map((f) => [f.file, f.lineStart, f.lineEnd, f.side, f.severity]);

test("thirteen rules, one per row of the data dictionary, at version 1", () => {
  assert.equal(RULES_VERSION, "1");
  assert.deepEqual(RULES.map((r) => r.id), ["test-deleted", "test-skipped", "auth-path", "payments-path", "migration", "ci", "dependency", "lock-file", "secret", "rules-file", "debug-left", "todo-added", "large-change"]);
});

test("test-deleted: a deleted test file, and a test case removed without one added", () => {
  assert.deepEqual(only(fileDiff("tests/a.test.js", ["-test('a', () => {});", "-test('b', () => {});"], { status: "deleted" }), "test-deleted"), [["tests/a.test.js", 1, 2, "old", "person"]]);
  assert.deepEqual(only(fileDiff("src/x.spec.ts", [" describe('x', () => {", "-  it('works', () => {});", " });"], { oldStart: 4, newStart: 4 }), "test-deleted"), [["src/x.spec.ts", 5, 5, "old", "person"]]);
  assert.deepEqual(only(fileDiff("tests/a.test.js", ["-test('a', () => {});", "+test('a renamed', () => {});"]), "test-deleted"), [], "a rename is not a deletion");
  assert.deepEqual(only(fileDiff("tests/a.test.js", ["-test('a', () => {});", "+test.skip('a', () => {});"]), "test-deleted"), [], "a skip is test-skipped's, not this rule's");
  assert.deepEqual(only(fileDiff("src/email.js", ["-if (EMAIL.test(x)) return;"]), "test-deleted"), [], "not a test file, and .test( is not a test");
});

test("test-skipped: .skip, x-prefixed, .todo, and an emptied test file", () => {
  assert.deepEqual(only(fileDiff("tests/a.test.js", ["-test('a', () => {});", "+test.skip('a', () => {});", "+xit('b', () => {});", "+it.todo('c');"], { oldStart: 7, newStart: 7 }), "test-skipped"), [["tests/a.test.js", 7, 9, "new", "look"]]);
  assert.deepEqual(only(fileDiff("tests/a.test.js", ["-test('a', () => {});", "-test('b', () => {});"]).replace("+1,0", "+0,0"), "test-skipped"), [["tests/a.test.js", 1, 2, "old", "look"]]);
  assert.deepEqual(only(fileDiff("src/a.js", ["+const skip = list.skip(2);"]), "test-skipped"), []);
});

test("auth-path: the default paths, a site's sensitive paths, a file renamed out of one", () => {
  assert.deepEqual(only(fileDiff("src/auth/session.js", ["-a", "+b"], { oldStart: 3, newStart: 3 }), "auth-path"), [["src/auth/session.js", 3, 3, "new", "person"]]);
  assert.deepEqual(only(fileDiff("lib/user-password.ts", ["+x"]), "auth-path").length, 1);
  assert.deepEqual(only(fileDiff("src/account/profile.js", ["+x"]), "auth-path"), []);
  assert.deepEqual(only(fileDiff("src/account/profile.js", ["+x"]), "auth-path", { sensitivePaths: ["src/account/**"] }).length, 1);
  assert.deepEqual(only(fileDiff("src/plain.js", ["+x"], { oldPath: "src/auth/plain.js" }), "auth-path").length, 1);
  assert.deepEqual(only(fileDiff("src/author.js", ["+x"]), "auth-path"), []);
});

test("payments-path, migration and ci: one flag per hunk", () => {
  const twoHunks = fileDiff("src/checkout/pay.js", ["-a", "+b"], { oldStart: 1, newStart: 1 }) + "@@ -20,1 +20,1 @@\n-c\n+d\n";
  assert.deepEqual(only(twoHunks, "payments-path"), [["src/checkout/pay.js", 1, 1, "new", "person"], ["src/checkout/pay.js", 20, 20, "new", "person"]]);
  assert.equal(only(fileDiff("db/migrations/003_add.sql", ["+ALTER TABLE x;"], { status: "added" }), "migration").length, 1);
  assert.equal(only(fileDiff("schema.sql", ["+x"]), "migration").length, 1);
  for (const p of [".github/workflows/ci.yml", ".gitlab-ci.yml", ".circleci/config.yml", "netlify.toml", "_headers", "public/_redirects"]) {
    assert.equal(only(fileDiff(p, ["+x"]), "ci").length, 1, p);
  }
  assert.deepEqual(only(fileDiff("docs/ci.md", ["+x"]), "ci"), []);
});

test("dependency: the changed keys of a package.json, and a section the hunk doesn't show", () => {
  const pkg = fileDiff("package.json", ['   "scripts": {', '-    "test": "node --test"', '+    "test": "node --test",', '+    "lint": "eslint ."', "   },", '+  "devDependencies": {', '+    "eslint": "^9.0.0"', "+  },", '   "engines": {'], { oldStart: 6, newStart: 6 });
  const flags = flagsOf(pkg).filter((f) => f.ruleId === "dependency");
  assert.deepEqual(flags.map((f) => [f.lineStart, f.lineEnd, f.reason.match(/`(\w+)`/)?.[1]]), [[7, 8, "scripts"], [10, 12, "devDependencies"]]);
  assert.deepEqual(only(fileDiff("package.json", ['   "name": "x",', '-  "version": "1.0.0",', '+  "version": "1.0.1",']), "dependency"), [], "a version bump is not a dependency change");
  assert.equal(only(fileDiff("package.json", ['-    "react": "18.0.0"', '+    "react": "19.0.0"'], { oldStart: 30, newStart: 30 }), "dependency").length, 1, "an unseen section is flagged");
});

test("lock-file: only when no package.json changes in the same diff", () => {
  assert.deepEqual(only(fileDiff("package-lock.json", ["+{}"], { status: "added" }), "lock-file"), [["package-lock.json", null, null, "new", "look"]]);
  assert.deepEqual(only(fileDiff("package-lock.json", ["+{}"]) + fileDiff("package.json", ['   "dependencies": {', '+    "a": "1"']), "lock-file"), []);
  assert.equal(only(fileDiff("web/yarn.lock", ["+x"]), "lock-file").length, 1);
});

test("secret: on added lines only, after redaction, never with the value", () => {
  const raw = fileDiff("src/a.js", ['+const token = "abcdefghijklmnopqrstuvwx";', ' const ok = 1;', `-const old = "sk-ant-${"z".repeat(30)}";`], { oldStart: 2, newStart: 2 });
  const flags = flagsOf(raw).filter((f) => f.ruleId === "secret");
  assert.deepEqual(flags.map((f) => [f.file, f.lineStart, f.lineEnd, f.side]), [["src/a.js", 2, 2, "new"]]);
  assert.ok(!JSON.stringify(flags).includes("abcdefghijklmnop"));
});

test("rules-file: the site's rules file, wherever the site keeps it", () => {
  assert.equal(only(fileDiff("OVERNIGHT.md", ["+- src/**"]), "rules-file").length, 1);
  assert.equal(only(fileDiff("docs/review.md", ["+x"]), "rules-file", { rulesPath: "docs/review.md" }).length, 1);
  assert.deepEqual(only(fileDiff("README.md", ["+x"]), "rules-file"), []);
});

test("debug-left: console.log, console.debug and debugger outside tests", () => {
  assert.deepEqual(only(fileDiff("src/a.js", ["+console.log('x');", " ok", "+  debugger;"], { oldStart: 4, newStart: 4 }), "debug-left"), [["src/a.js", 4, 6, "new", "look"]]);
  assert.deepEqual(only(fileDiff("tests/a.test.js", ["+console.log('x');"]), "debug-left"), []);
  assert.deepEqual(only(fileDiff("README.md", ["+Use console.log( to debug."]), "debug-left"), []);
  assert.deepEqual(only(fileDiff("src/a.js", ["+const debuggerOn = false;", "+console.error('x');"]), "debug-left"), []);
});

test("todo-added: TODO, FIXME and HACK on added lines", () => {
  assert.equal(only(fileDiff("src/a.js", ["+// TODO: later", "+// FIXME", "-// HACK gone"]), "todo-added").length, 1);
  assert.deepEqual(only(fileDiff("src/a.js", ["+const todos = [];"]), "todo-added"), []);
});

test("large-change: more than 400 lines or more than 15 files", () => {
  const many = Array.from({ length: 16 }, (_, i) => fileDiff(`src/f${i}.js`, ["+x"])).join("");
  assert.deepEqual(only(many, "large-change"), [["*", null, null, "new", "look"]]);
  const long = fileDiff("src/a.js", Array.from({ length: 401 }, () => "+x"), { status: "added" });
  assert.equal(only(long, "large-change").length, 1);
  assert.deepEqual(only(fileDiff("src/a.js", Array.from({ length: 400 }, () => "+x"), { status: "added" }), "large-change"), []);
});

test("every flag has a reason in plain words and lines unless it is about a whole file", () => {
  const raw = Array.from({ length: 16 }, (_, i) => fileDiff(`src/auth/f${i}.js`, ["-a", "+console.log(1) // TODO", '+const secretKey = "0123456789abcdef0123";'])).join("") + fileDiff("package-lock.json", ["+x"]);
  for (const f of flagsOf(raw)) {
    assert.ok(f.reason.length > 10 && /[.]$/.test(f.reason), f.reason);
    if (!["lock-file", "large-change"].includes(f.ruleId)) assert.ok(f.lineStart !== null && f.lineEnd! >= f.lineStart!, f.ruleId);
  }
});

test("flags that need a person come first, and a diff stores at most FLAGS_PER_DIFF_MAX", () => {
  const hunks = Array.from({ length: 150 }, (_, i) => `@@ -${i * 10 + 1},1 +${i * 10 + 1},1 @@\n-a\n+console.log(${i}) // TODO`).join("\n");
  const raw = `diff --git a/src/auth/a.js b/src/auth/a.js\n--- a/src/auth/a.js\n+++ b/src/auth/a.js\n${hunks}\n`;
  const flags = scan(parseDiff(raw));
  assert.equal(flags.length, FLAGS_PER_DIFF_MAX);
  assert.equal(flags[0]!.severity, "person");
  assert.equal(flags.filter((f) => f.ruleId === "auth-path").length, 150);
});
