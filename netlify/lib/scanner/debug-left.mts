import type { Rule } from "./types.mts";
import { isCodeFile, isTestFile, perAddedLines, plural } from "./types.mts";

const DEBUG = /\bconsole\.(?:log|debug)\s*\(|(?:^|[;{}])\s*debugger\s*(?:;|$)/;

export const debugLeft: Rule = {
  id: "debug-left",
  severity: "look",
  scan(files) {
    return perAddedLines(this, files, (f) => isCodeFile(f.path) && !isTestFile(f.path), (t) => DEBUG.test(t),
      (n) => `${plural(n, "debugging line")} left in (console.log, console.debug or debugger).`);
  },
};
