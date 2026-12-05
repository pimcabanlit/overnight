import { basename, isLockFile } from "../diff.mts";
import type { Rule } from "./types.mts";

export const lockFile: Rule = {
  id: "lock-file",
  severity: "look",
  scan(files) {
    if (files.some((f) => basename(f.path) === "package.json")) return [];
    return files.filter((f) => isLockFile(f.path)).map((f) => ({
      ruleId: this.id, severity: this.severity, file: f.path, lineStart: null, lineEnd: null, side: "new" as const,
      reason: `${f.path} changes with no package.json change: the installed versions move with nothing asked for. Lock files are scanned but never sent to a model.`,
    }));
  },
};
