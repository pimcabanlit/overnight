import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as limits from "../netlify/lib/limits.mts";

test("the limits match docs/data-dictionary.md, Limits", async () => {
  const doc = await readFile(new URL("../docs/data-dictionary.md", import.meta.url), "utf8");
  const row = (name: string) => doc.split("\n").find((l) => l.startsWith(`| \`${name}\``)) ?? "";
  assert.match(row("DIFF_MAX_BYTES"), /\| 100 KB/);
  assert.equal(limits.DIFF_MAX_BYTES, 100 * 1024);
  assert.match(row("DIFF_DOWNLOAD_MAX_BYTES"), /\| 5 MB/);
  assert.equal(limits.DIFF_DOWNLOAD_MAX_BYTES, 5 * 1024 * 1024);
  for (const [name, value] of [["PROMPT_MAX_CHARS", "4,000"], ["CLAIM_MAX_CHARS", "4,000"], ["NOTE_MAX_CHARS", "2,000"], ["TITLE_MAX_CHARS", "200"], ["FLAGS_PER_DIFF_MAX", "200"], ["SENDBACKS_PER_RUN_MAX", "3"], ["MODEL_TIMEOUT_MS", "50,000"], ["API_TIMEOUT_MS", "20,000"], ["MODEL_INPUT_MAX_CHARS", "200,000"], ["SUMMARY_MAX_OUTPUT_TOKENS", "2,000"], ["SUMMARY_SENTENCE_MAX_CHARS", "500"], ["REVIEW_RUNS_MAX", "100"], ["MORNING_RUNS_MAX", "100"], ["AUDIT_MAX_OUTPUT_TOKENS", "4,000"], ["NOTE_MAX_OUTPUT_TOKENS", "1,500"], ["AUDIT_SENTENCES_MAX", "30"], ["LINES_PER_MARK_MAX", "10"]] as const) {
    assert.match(row(name), new RegExp(`\\| ${value} `), name);
    assert.equal(limits[name], Number(value.replace(",", "")), name);
  }
  assert.match(row("ANSWER_WORD_MAX"), /\| 80 characters/);
  assert.equal(limits.ANSWER_WORD_MAX, 80);
  assert.match(row("RULES_FILE_MAX_BYTES"), /\| 16 KB/);
  assert.equal(limits.RULES_FILE_MAX_BYTES, 16 * 1024);
  assert.match(row("API_RETRY_DELAYS_MS"), /after 1, 2 and 4 seconds/);
  assert.deepEqual([...limits.API_RETRY_DELAYS_MS], [1000, 2000, 4000]);
  assert.match(row("API_PAGE_SIZE"), /100 a page, 10 pages/);
  assert.deepEqual([limits.API_PAGE_SIZE, limits.API_MAX_PAGES], [100, 10]);
  assert.match(row("LARGE_CHANGE"), /More than 400 changed lines or more than 15 files/);
  assert.deepEqual(limits.LARGE_CHANGE, { lines: 400, files: 15 });
});
