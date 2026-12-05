// The scanner: every rule over the whole (redacted) diff. Deterministic, no AI. A change to any rule
// is High tier and needs a measured run over the seed runs (REVIEW.md), and bumps RULES_VERSION.
import type { ParsedFile } from "../diff.mts";
import { FLAGS_PER_DIFF_MAX } from "../limits.mts";
import { debugLeft } from "./debug-left.mts";
import { dependency } from "./dependency.mts";
import { largeChange } from "./large-change.mts";
import { lockFile } from "./lock-file.mts";
import { authPath, ci, migration, paymentsPath, rulesFile } from "./paths.mts";
import { secret } from "./secret.mts";
import { testDeleted } from "./test-deleted.mts";
import { testSkipped } from "./test-skipped.mts";
import { todoAdded } from "./todo-added.mts";
import type { Flag, Rule, SiteRulesInput } from "./types.mts";

export const RULES_VERSION = "1";

export const RULES: Rule[] = [testDeleted, testSkipped, authPath, paymentsPath, migration, ci, dependency, lockFile, secret, rulesFile, debugLeft, todoAdded, largeChange];

/**
 * Runs every rule over the whole diff. Flags that need a person come first; past FLAGS_PER_DIFF_MAX the
 * rest are dropped, so a run's flags stay bounded however big its diff.
 */
export function scan(files: ParsedFile[], site: SiteRulesInput = {}): Flag[] {
  const flags = RULES.flatMap((r) => r.scan(files, site));
  const ordered = [...flags.filter((f) => f.severity === "person"), ...flags.filter((f) => f.severity === "look")];
  return ordered.slice(0, FLAGS_PER_DIFF_MAX);
}

export type { Flag, SiteRulesInput } from "./types.mts";
