import type { Flag, Rule } from "./types.mts";
import { isTestFile, perAddedLines, plural } from "./types.mts";

const SKIP = /(?<![\w$.])(?:(?:it|test|describe)\.(?:skip|todo)|x(?:it|test|describe))\s*\(/;

export const testSkipped: Rule = {
  id: "test-skipped",
  severity: "look",
  scan(files) {
    const out: Flag[] = perAddedLines(this, files, (f) => isTestFile(f.path) && f.status !== "deleted", (t) => SKIP.test(t), (n) => `${plural(n, "test")} skipped or left as a to-do.`);
    // A test file emptied but kept: its hunks leave no lines on the new side.
    for (const f of files.filter((f) => isTestFile(f.path) && f.status === "modified" && f.hunks.length > 0)) {
      if (f.hunks.every((h) => h.newLines === 0) && f.removed > 0) {
        const nos = f.hunks.flatMap((h) => h.lines.filter((l) => l.kind === "-").map((l) => l.oldNo!));
        out.push({ ruleId: this.id, severity: this.severity, file: f.path, lineStart: Math.min(...nos), lineEnd: Math.max(...nos), side: "old", reason: `The test file ${f.path} is emptied.` });
      }
    }
    return out;
  },
};
