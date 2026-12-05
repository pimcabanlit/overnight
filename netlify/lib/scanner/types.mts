// The scanner's shared types and helpers. Each rule is a pure function from a parsed diff to flags,
// with no AI (REVIEW.md rule 4): docs/data-dictionary.md, Scanner rules.
import type { Hunk, ParsedFile } from "../diff.mts";

export type Severity = "person" | "look";

export type Flag = {
  ruleId: string;
  severity: Severity;
  file: string;
  /** Null only for a flag about a whole file or the whole diff (lock-file, large-change, a binary file). */
  lineStart: number | null;
  lineEnd: number | null;
  side: "new" | "old";
  reason: string;
};

export type SiteRulesInput = { sensitivePaths?: string[]; excludedPaths?: string[]; rulesPath?: string };

export type Rule = {
  id: string;
  severity: Severity;
  scan(files: ParsedFile[], site: SiteRulesInput): Flag[];
};

const TEST_DIR = /(^|\/)(tests?|__tests__|specs?)\//;
const TEST_NAME = /\.(test|spec)\.[cm]?[jt]sx?$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$/;
export const isTestFile = (path: string) => TEST_DIR.test(path) || TEST_NAME.test(path);
export const isCodeFile = (path: string) => /\.(m?[jt]sx?|c[jt]s|vue|svelte|astro|html?)$/.test(path);

/** The span of a hunk's changed lines: new-side lines if it adds any, else old-side lines. */
export function changedSpan(h: Hunk): { lineStart: number; lineEnd: number; side: "new" | "old" } | null {
  const added = h.lines.filter((l) => l.kind === "+").map((l) => l.newNo!);
  if (added.length) return { lineStart: Math.min(...added), lineEnd: Math.max(...added), side: "new" };
  const removed = h.lines.filter((l) => l.kind === "-").map((l) => l.oldNo!);
  if (removed.length) return { lineStart: Math.min(...removed), lineEnd: Math.max(...removed), side: "old" };
  return null;
}

/** One flag per hunk of each file the test matches; a file with no hunks (binary) gets one flag with no lines. */
export function perHunk(rule: Pick<Rule, "id" | "severity">, files: ParsedFile[], match: (f: ParsedFile) => boolean, reason: (f: ParsedFile) => string): Flag[] {
  const out: Flag[] = [];
  for (const f of files.filter(match)) {
    const spans = f.hunks.map(changedSpan).filter((s) => s !== null);
    if (spans.length === 0) out.push({ ruleId: rule.id, severity: rule.severity, file: f.path, lineStart: null, lineEnd: null, side: "new", reason: reason(f) });
    for (const s of spans) out.push({ ruleId: rule.id, severity: rule.severity, file: f.path, ...s, reason: reason(f) });
  }
  return out;
}

/** One flag per hunk, spanning the added lines in it that the test matches. */
export function perAddedLines(rule: Pick<Rule, "id" | "severity">, files: ParsedFile[], fileMatch: (f: ParsedFile) => boolean, lineMatch: (text: string) => boolean, reason: (n: number) => string): Flag[] {
  const out: Flag[] = [];
  for (const f of files.filter(fileMatch)) {
    for (const h of f.hunks) {
      const hits = h.lines.filter((l) => l.kind === "+" && lineMatch(l.text)).map((l) => l.newNo!);
      if (hits.length) out.push({ ruleId: rule.id, severity: rule.severity, file: f.path, lineStart: Math.min(...hits), lineEnd: Math.max(...hits), side: "new", reason: reason(hits.length) });
    }
  }
  return out;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
