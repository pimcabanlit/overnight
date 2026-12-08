import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { daylight, groundAt, paper, tokens } from "../src/tokens.ts";

test("the colour tokens match docs/look-and-feel.md, Colour", async () => {
  const doc = await readFile(new URL("../docs/look-and-feel.md", import.meta.url), "utf8");
  const all = [...doc.matchAll(/^\| `--([a-z-]+)`(?: \([^)]*\))? \| `(#[0-9A-F]{6})` \|/gm)].map((m) => [m[1]!, m[2]!] as const);
  const rows = all.filter(([name]) => !name.startsWith("paper") && !name.startsWith("day"));
  assert.equal(rows.length, 17);
  assert.deepEqual(Object.fromEntries(rows), tokens);
  assert.deepEqual(Object.fromEntries(all.filter(([name]) => name.startsWith("paper"))), paper, "and the paper tokens match docs/look-and-feel.md, Paper");
  assert.deepEqual(Object.fromEntries(all.filter(([name]) => name.startsWith("day"))), daylight, "and the daylight tokens match docs/look-and-feel.md, Daylight");
});

test("the ground moves from graphite to indigo and never past either", () => {
  assert.equal(groundAt(0), tokens.ground);
  assert.equal(groundAt(1), tokens.dawn);
  assert.equal(groundAt(-1), tokens.ground);
  assert.equal(groundAt(2), tokens.dawn);
  assert.equal(groundAt(Number.NaN), tokens.ground);
});
