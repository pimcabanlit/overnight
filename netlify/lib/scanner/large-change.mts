import { LARGE_CHANGE } from "../limits.mts";
import type { Rule } from "./types.mts";

/** The whole diff, not one file: its flag's file is "*". */
export const WHOLE_DIFF = "*";

export const largeChange: Rule = {
  id: "large-change",
  severity: "look",
  scan(files) {
    const lines = files.reduce((n, f) => n + f.added + f.removed, 0);
    if (lines <= LARGE_CHANGE.lines && files.length <= LARGE_CHANGE.files) return [];
    return [{
      ruleId: this.id, severity: this.severity, file: WHOLE_DIFF, lineStart: null, lineEnd: null, side: "new",
      reason: `${lines} changed lines in ${files.length} files: more than ${LARGE_CHANGE.lines} lines or ${LARGE_CHANGE.files} files is too much to review as one change.`,
    }];
  },
};
