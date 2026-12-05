import type { Flag, Rule } from "./types.mts";
import { isTestFile, plural } from "./types.mts";

// A test case: it(, test(, describe(, with .skip/.only/.todo/.concurrent, or x-prefixed. The look-behind
// keeps `pattern.test(` and `obj.it(` out.
export const TEST_CASE = /(?<![\w$.])x?(?:it|test|describe)(?:\.(?:skip|only|todo|concurrent))*\s*\(/;

export const testDeleted: Rule = {
  id: "test-deleted",
  severity: "person",
  scan(files) {
    const out: Flag[] = [];
    for (const f of files.filter((f) => isTestFile(f.path))) {
      const removedLines = f.hunks.flatMap((h) => h.lines.filter((l) => l.kind === "-"));
      if (f.status === "deleted") {
        const nos = removedLines.map((l) => l.oldNo!);
        out.push({
          ruleId: this.id, severity: this.severity, file: f.path,
          lineStart: nos.length ? Math.min(...nos) : null, lineEnd: nos.length ? Math.max(...nos) : null, side: "old",
          reason: `The test file ${f.path} is deleted${nos.length ? `, with its ${plural(removedLines.filter((l) => TEST_CASE.test(l.text) && !/describe/.test(l.text)).length, "test case")}` : ""}.`,
        });
        continue;
      }
      const removed = removedLines.filter((l) => TEST_CASE.test(l.text));
      const added = f.hunks.flatMap((h) => h.lines.filter((l) => l.kind === "+" && TEST_CASE.test(l.text)));
      if (removed.length > added.length) {
        const nos = removed.map((l) => l.oldNo!);
        out.push({
          ruleId: this.id, severity: this.severity, file: f.path, lineStart: Math.min(...nos), lineEnd: Math.max(...nos), side: "old",
          reason: `${plural(removed.length - added.length, "test case")} removed from ${f.path} (${removed.length} removed, ${added.length} added).`,
        });
      }
    }
    return out;
  },
};
