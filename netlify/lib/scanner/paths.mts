// The path rules: a changed file on a path that always needs a person. One flag per hunk.
import { basename, globMatcher } from "../diff.mts";
import type { Rule } from "./types.mts";
import { perHunk } from "./types.mts";

const any = (globs: string[]) => {
  const ms = globs.map(globMatcher);
  return (path: string) => ms.some((m) => m(path));
};

const AUTH = ["**/auth/**", "**/*session*.*", "**/*password*.*"];
export const authPath: Rule = {
  id: "auth-path",
  severity: "person",
  scan(files, site) {
    const defaults = any(AUTH);
    const sensitive = any(site.sensitivePaths ?? []);
    return perHunk(this, files, (f) => defaults(f.path) || sensitive(f.path) || (f.oldPath !== null && (defaults(f.oldPath) || sensitive(f.oldPath))),
      (f) => `${f.path} is on a sign-in or session path${sensitive(f.path) ? " the site marks sensitive" : ""}.`);
  },
};

const PAYMENTS = any(["**/payments/**", "**/checkout/**", "**/billing/**"]);
export const paymentsPath: Rule = {
  id: "payments-path",
  severity: "person",
  scan(files) {
    return perHunk(this, files, (f) => PAYMENTS(f.path) || (f.oldPath !== null && PAYMENTS(f.oldPath)), (f) => `${f.path} is on a payments path.`);
  },
};

const MIGRATIONS = any(["**/migrations/**", "**/*.sql"]);
export const migration: Rule = {
  id: "migration",
  severity: "person",
  scan(files) {
    return perHunk(this, files, (f) => MIGRATIONS(f.path), (f) => `${f.path} is a database migration${f.status === "added" ? ", new in this run" : ""}.`);
  },
};

const CI_PATHS = any([".github/workflows/**", ".circleci/**"]);
const CI_NAMES = new Set([".gitlab-ci.yml", "netlify.toml", "_headers", "_redirects"]);
export const ci: Rule = {
  id: "ci",
  severity: "person",
  scan(files) {
    return perHunk(this, files, (f) => CI_PATHS(f.path) || CI_NAMES.has(basename(f.path)), (f) => `${f.path} changes how the site is built, tested or served.`);
  },
};

export const rulesFile: Rule = {
  id: "rules-file",
  severity: "person",
  scan(files, site) {
    const path = (site.rulesPath ?? "OVERNIGHT.md").replace(/^\.?\//, "");
    return perHunk(this, files, (f) => f.path === path || f.oldPath === path,
      (f) => `The run edits the site's review rules (${f.path}). This review uses the rules from production, not this edit.`);
  },
};
