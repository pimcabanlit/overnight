import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cssVars, day, daylight, groundAt, night, paper, tierTints, tokens } from "../src/tokens.ts";

// The rows of one section's token table: "| `--name` | `#HEX` |", a note after the name allowed.
const tableOf = (doc: string, heading: string) => {
  const start = doc.search(new RegExp(`\\n## ${heading}(?= |\\n)`));
  assert.ok(start >= 0, `docs/look-and-feel.md has a "${heading}" section`);
  const end = doc.indexOf("\n## ", start + 4);
  const section = doc.slice(start, end < 0 ? undefined : end);
  return Object.fromEntries([...section.matchAll(/^\| `--([a-z-]+)`(?: \([^)]*\))? \| `(#[0-9A-F]{6})` \|/gm)].map((m) => [m[1]!, m[2]!]));
};

test("the colour tokens match docs/look-and-feel.md: Colour (night), Day, Daylight and Paper", async () => {
  const doc = await readFile(new URL("../docs/look-and-feel.md", import.meta.url), "utf8");
  assert.equal(Object.keys(night).length, 17);
  assert.deepEqual(tableOf(doc, "Colour"), night);
  assert.deepEqual(tableOf(doc, "Day"), day, "and Day, the light theme, has the same 17 names");
  assert.deepEqual(tableOf(doc, "Daylight"), daylight);
  assert.deepEqual(tableOf(doc, "Paper"), paper);
});

test("components see each token as its custom property, set by the theme on :root", () => {
  for (const name of Object.keys(night)) assert.equal(tokens[name as keyof typeof tokens], `var(--${name})`);
  for (const theme of ["night", "day"] as const) {
    const vars = cssVars(theme);
    for (const [name, value] of Object.entries(theme === "night" ? night : day)) assert.equal(vars[`--${name}`], value);
    for (const ref of Object.values(tierTints)) assert.ok(vars[ref.slice(4, -1)]?.startsWith("rgba("), `${theme} sets ${ref}`);
    for (const name of ["--model-gpt", "--model-claude", "--model-gemini"]) assert.match(vars[name] ?? "", /^#[0-9A-F]{6}$/);
  }
  assert.equal(cssVars("night")["--look-fill"], "rgba(255, 116, 136, 0.14)", "the night's tints are unchanged");
});

test("the ground moves from night to dawn and never past either, in both themes", () => {
  for (const [theme, p] of [["night", night], ["day", day]] as const) {
    assert.equal(groundAt(0, theme), p.ground);
    assert.equal(groundAt(1, theme), p.dawn);
    assert.equal(groundAt(-1, theme), p.ground);
    assert.equal(groundAt(2, theme), p.dawn);
    assert.equal(groundAt(Number.NaN, theme), p.ground);
  }
  assert.equal(groundAt(0), night.ground, "night by default");
});

// WCAG 2.2 relative luminance and contrast, to hold Day's text to 4.5:1 on every surface it can sit on.
const lum = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

test("every Day text token passes 7:1 (WCAG AAA) on every Day surface", () => {
  // Pim, Dec 14: the first Day passed AA but read washed out, so Day holds its text to AAA.
  const texts = ["ink", "body", "muted", "faint", "skim", "primary", "first-light", "look", "look-text", "one", "one-text"] as const;
  for (const surface of ["ground", "dawn", "surface", "raised", "inset"] as const) {
    for (const t of texts) assert.ok(ratio(day[t], day[surface]) >= 7, `${t} on ${surface}: ${ratio(day[t], day[surface]).toFixed(2)}:1`);
  }
  assert.ok(ratio(day.ground, day.primary) >= 7, "a filled button's text");
});
