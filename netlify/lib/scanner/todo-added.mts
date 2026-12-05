import { isLockFile } from "../diff.mts";
import type { Rule } from "./types.mts";
import { perAddedLines, plural } from "./types.mts";

const TODO = /\b(?:TODO|FIXME|HACK)\b/;

export const todoAdded: Rule = {
  id: "todo-added",
  severity: "look",
  scan(files) {
    return perAddedLines(this, files, (f) => !isLockFile(f.path), (t) => TODO.test(t), (n) => `${plural(n, "TODO, FIXME or HACK")} added: work left for later.`);
  },
};
