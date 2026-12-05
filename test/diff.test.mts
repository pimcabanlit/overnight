import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { globMatcher, parseDiff, prepareDiff, redactSecrets, REDACTION, sanitize } from "../netlify/lib/diff.mts";
import { fileDiff } from "./helpers/diffs.mts";

test("parses files, statuses, hunks and both sides' line numbers", () => {
  const text =
    fileDiff("src/a.js", [" one", "-two", "+TWO", "+two and a half", " three"], { oldStart: 10, newStart: 10 }) +
    fileDiff("src/new.js", ["+hello"], { status: "added" }) +
    fileDiff("tests/old.test.js", ["-gone"], { status: "deleted" }) +
    "diff --git a/img.png b/img.png\nindex 1..2 100644\nBinary files a/img.png and b/img.png differ\n" +
    "diff --git a/old/name.js b/new/name.js\nsimilarity index 100%\nrename from old/name.js\nrename to new/name.js\n";
  const files = parseDiff(text);
  assert.deepEqual(files.map((f) => [f.path, f.status, f.added, f.removed]), [
    ["src/a.js", "modified", 2, 1],
    ["src/new.js", "added", 1, 0],
    ["tests/old.test.js", "deleted", 0, 1],
    ["img.png", "binary", 0, 0],
    ["new/name.js", "renamed", 0, 0],
  ]);
  assert.equal(files[4]!.oldPath, "old/name.js");
  const lines = files[0]!.hunks[0]!.lines.map((l) => [l.kind, l.oldNo, l.newNo]);
  assert.deepEqual(lines, [[" ", 10, 10], ["-", 11, null], ["+", null, 11], ["+", null, 12], [" ", 12, 13]]);
  assert.equal(files.map((f) => f.raw).join(""), text);
});

test("a removed line that looks like a header stays part of its hunk", () => {
  const files = parseDiff(fileDiff("notes.md", ["--- a/not-a-header", "+++ b/also-not", " ok"]));
  assert.equal(files.length, 1);
  assert.deepEqual([files[0]!.removed, files[0]!.added], [1, 1]);
});

test("parses plain ---/+++ diffs with no git header", () => {
  const files = parseDiff("--- a/x.js\n+++ b/x.js\n@@ -1 +1 @@\n-a\n+b\n--- a/y.js\n+++ b/y.js\n@@ -1 +1 @@\n-c\n+d\n");
  assert.deepEqual(files.map((f) => f.path), ["x.js", "y.js"]);
});

test("sanitize removes control characters but keeps newlines and tabs", () => {
  assert.equal(sanitize("a\u0000b\u001b[31mc\td\r\ne\u007f"), "ab[31mc\td\ne");
});

test("redaction replaces secret-looking values on every line and keeps the line count", () => {
  const input = [
    '+const MAILING_API_KEY = "not-a-real-key-000000000000";',
    "-const token = 'abcdefghijklmnop1234';",
    ' password: "correct horse"',
    '+const url = "https://example.test/oauth/token-endpoint";',
    "+headers: { authorization: `Bearer ${process.env.TOKEN}` }",
    "+const t = 'nfp_" + "a".repeat(36) + "';",
    "+aws = AKIA" + "ABCDEFGHIJKLMNOP",
    "+-----BEGIN PRIVATE KEY-----",
    "+MIIEvQIBADANBgkqhkiG9w0BAQEFAASC",
    "+-----END PRIVATE KEY-----",
    "+ok",
  ].join("\n");
  const out = redactSecrets(input).split("\n");
  assert.equal(out.length, 11);
  assert.equal(out[0], `+const MAILING_API_KEY = "${REDACTION}";`);
  assert.equal(out[1], `-const token = '${REDACTION}';`);
  assert.equal(out[2], ' password: "correct horse"', "short or spaced values are left");
  assert.ok(out[3]!.includes("https://example.test"), "a URL is not a secret");
  assert.ok(out[4]!.includes("process.env.TOKEN"), "reading the environment is fine");
  assert.equal(out[5], `+const t = '${REDACTION}';`);
  assert.equal(out[6], `+aws = ${REDACTION}`);
  assert.deepEqual(out.slice(7, 10), [`+${REDACTION}`, `+${REDACTION}`, `+${REDACTION}`]);
  assert.equal(out[10], "+ok");
});

test("globs: ** for any depth, * within a name", () => {
  assert.ok(globMatcher("**/auth/**")("src/auth/session.js"));
  assert.ok(globMatcher("**/auth/**")("auth/x.js"));
  assert.ok(!globMatcher("**/auth/**")("src/author.js"));
  assert.ok(globMatcher("**/*session*.*")("src/auth/session.js"));
  assert.ok(globMatcher("**/*session*.*")("session.ts"));
  assert.ok(globMatcher("src/auth/**")("src/auth/deep/x.js"));
  assert.ok(!globMatcher("src/auth/**")("lib/src/auth/x.js"));
  assert.ok(globMatcher("./styles/vendor/**")("styles/vendor/a.css"));
  assert.ok(globMatcher("**/*.sql")("db/migrations/003.sql"));
});

test("prepareDiff stores the redacted text, hashes it, and lists every file", () => {
  const raw = fileDiff("src/a.js", ['+const apiKey = "0123456789abcdef0123";']) + fileDiff("styles/vendor/x.css", ["+a {}"]) + fileDiff("package-lock.json", ["+{}"], { status: "added" });
  const p = prepareDiff(raw, { bytesReceived: raw.length, complete: true, excludedPaths: ["styles/vendor/**"] });
  assert.ok(!p.text.includes("0123456789abcdef0123"));
  assert.equal(p.hash, createHash("sha256").update(p.text).digest("hex"));
  assert.deepEqual(p.files.map((f) => [f.path, f.sentToModels, f.read]), [
    ["src/a.js", true, true],
    ["styles/vendor/x.css", false, true],
    ["package-lock.json", false, true],
  ]);
  assert.equal(p.fullyRead, true);
});

test("prepareDiff cuts on a file boundary, keeps lock files last, and says what wasn't read", () => {
  const big = (path: string, n: number) => fileDiff(path, Array.from({ length: n }, (_, i) => `+line ${i} ${"x".repeat(40)}`), { status: "added" });
  const raw = big("package-lock.json", 50) + big("src/a.js", 50) + big("src/b.js", 50) + big("src/c.js", 5);
  const p = prepareDiff(raw, { bytesReceived: raw.length, complete: true, maxBytes: 6000 });
  assert.deepEqual(p.files.map((f) => [f.path, f.read]), [["package-lock.json", false], ["src/a.js", true], ["src/b.js", true], ["src/c.js", true]]);
  assert.equal(p.fullyRead, false);
  assert.ok(Buffer.byteLength(p.text) <= 6000);
  assert.ok(p.text.startsWith("diff --git a/src/a.js"));
  assert.equal(p.parsed.length, 4, "the scanner still reads every file");
});

test("a download cut at its cap never stores its last, partial file", () => {
  const raw = fileDiff("src/a.js", ["+a"]) + fileDiff("src/b.js", ["+b"]).slice(0, 40);
  const p = prepareDiff(raw, { bytesReceived: raw.length, complete: false });
  assert.deepEqual(p.files.map((f) => [f.path, f.read]), [["src/a.js", true], ["src/b.js", false]]);
  assert.equal(p.fullyRead, false);
});

test("the same diff always hashes the same; an empty diff is valid", () => {
  const raw = fileDiff("a.js", ["+x"]);
  assert.equal(prepareDiff(raw, { bytesReceived: 1, complete: true }).hash, prepareDiff(raw, { bytesReceived: 1, complete: true }).hash);
  const empty = prepareDiff("", { bytesReceived: 0, complete: true });
  assert.deepEqual([empty.text, empty.files, empty.fullyRead], ["", [], true]);
});
