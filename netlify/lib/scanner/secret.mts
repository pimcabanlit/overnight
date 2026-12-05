// The secret rule. Secrets are redacted before anything else (diff.mts, redactSecrets), so this rule
// looks for the redaction on added lines: the original value never reaches the scanner, the
// database or a model.
import { REDACTION } from "../diff.mts";
import type { Rule } from "./types.mts";
import { perAddedLines, plural } from "./types.mts";

export const secret: Rule = {
  id: "secret",
  severity: "person",
  scan(files) {
    return perAddedLines(this, files, () => true, (t) => t.includes(REDACTION),
      (n) => `${plural(n, "added line")} with a string that looks like a secret. It is redacted here and was never stored.`);
  },
};
