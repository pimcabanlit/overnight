// Parsing, redacting, trimming and hashing a unified diff (docs/architecture.md, How one morning flows,
// step 4). Pure functions, no I/O. The diff is untrusted text: it is only ever data here.
import { createHash } from "node:crypto";
import { DIFF_MAX_BYTES } from "./limits.mts";
import type { DiffFile } from "./schema.mts";

export type DiffLine = { kind: "+" | "-" | " "; text: string; oldNo: number | null; newNo: number | null };
export type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: DiffLine[] };
export type ParsedFile = {
  path: string;
  oldPath: string | null;
  status: DiffFile["status"];
  hunks: Hunk[];
  added: number;
  removed: number;
  /** This file's own text in the diff, from its header to the next file's. */
  raw: string;
};

const REDACTED = "[redacted: secret]";
export const REDACTION = REDACTED;

/** Removes control characters other than newline and tab (data-dictionary.md, Conventions). */
export function sanitize(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");
}

// Known token shapes. Each is replaced whole, wherever it appears in a line.
const TOKEN_SHAPES: RegExp[] = [
  /\bnf[pcu]_[A-Za-z0-9]{30,}/g, // Netlify personal access and OAuth tokens
  /\bgh[pousr]_[A-Za-z0-9]{36,}/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{40,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g, // Anthropic
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/g, // OpenAI
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key ID
  /\bAIza[0-9A-Za-z_-]{35}/g, // Google API key
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, // Slack
  /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}/g, // Stripe
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // a JSON Web Token
];
// A name with key, secret, token or password in it, set to a quoted string of 16 or more characters.
const ASSIGNMENT = /([A-Za-z0-9_.$-]*(?:key|secret|token|password|passwd)[A-Za-z0-9_.$-]*["']?\s*[:=]\s*)(["'`])([^"'`\s]{16,})\2/gi;
const KEY_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----/;
const KEY_END = /-----END [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----/;

/**
 * Replaces anything that looks like a secret with "[redacted: secret]", on every line (added, removed
 * and context), before the diff is stored, hashed, scanned for line numbers or sent anywhere. The
 * original is never kept. Lines keep their count, so line numbers don't move.
 */
export function redactSecrets(text: string): string {
  let inKey = false;
  return text
    .split("\n")
    .map((line) => {
      const prefix = /^[+\- ]/.test(line) && !/^(\+\+\+|---) /.test(line) ? line[0]! : "";
      const body = line.slice(prefix.length);
      if (inKey || KEY_BEGIN.test(body)) {
        inKey = !KEY_END.test(body);
        return prefix + REDACTED;
      }
      let out = body.replace(ASSIGNMENT, (whole, name: string, quote: string, value: string) =>
        /^https?:\/\//i.test(value) || value.startsWith("[redacted") ? whole : `${name}${quote}${REDACTED}${quote}`,
      );
      for (const shape of TOKEN_SHAPES) out = out.replace(shape, REDACTED);
      return prefix + out;
    })
    .join("\n");
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function unquote(p: string): string {
  const s = p.trim();
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/\\(.)/g, "$1");
  return s;
}
function stripSide(p: string): string | null {
  const s = unquote(p.split("\t")[0]!);
  if (s === "/dev/null") return null;
  return s.replace(/^[ab]\//, "");
}

/** Parses a unified diff (git's format, or plain ---/+++ headers) into files and hunks. */
export function parseDiff(text: string): ParsedFile[] {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const files: ParsedFile[] = [];
  let file: ParsedFile | null = null;
  let hunk: Hunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  let start = 0;
  let oldLeft = 0;
  let newLeft = 0;

  const close = (end: number) => {
    if (file) {
      file.raw = lines.slice(start, end).join("\n") + "\n";
      files.push(file);
    }
  };
  const open = (i: number, path: string, oldPath: string | null) => {
    close(i);
    start = i;
    file = { path, oldPath, status: "modified", hunks: [], added: 0, removed: 0, raw: "" };
    hunk = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const inBody = hunk !== null && (oldLeft > 0 || newLeft > 0);
    if (inBody && /^[+\- ]/.test(line)) {
      const kind = line[0] as "+" | "-" | " ";
      const entry: DiffLine = { kind, text: line.slice(1), oldNo: kind === "+" ? null : oldNo, newNo: kind === "-" ? null : newNo };
      hunk!.lines.push(entry);
      if (kind !== "+") (oldNo++, oldLeft--);
      if (kind !== "-") (newNo++, newLeft--);
      if (kind === "+") file!.added++;
      if (kind === "-") file!.removed++;
      continue;
    }
    if (inBody && line === "") {
      // An empty context line whose leading space was stripped by a tool on the way.
      hunk!.lines.push({ kind: " ", text: "", oldNo, newNo });
      oldNo++, newNo++, oldLeft--, newLeft--;
      continue;
    }
    if (line.startsWith("\\")) continue; // "\ No newline at end of file"
    const git = line.match(/^diff --git (?:"?a\/)(.+?)"? (?:"?b\/)(.+?)"?$/);
    if (git) {
      open(i, git[2]!, git[1] !== git[2] ? git[1]! : null);
      continue;
    }
    if (line.startsWith("--- ") && lines[i + 1]?.startsWith("+++ ")) {
      const oldP = stripSide(line.slice(4));
      const newP = stripSide(lines[i + 1]!.slice(4));
      if (!file || hunk || (file as ParsedFile).hunks.length > 0) open(i, newP ?? oldP ?? "unknown", null);
      const f = file as unknown as ParsedFile;
      if (newP === null) (f.status = "deleted"), (f.path = oldP ?? f.path);
      else if (oldP === null) f.status = "added";
      else {
        f.path = newP;
        if (oldP !== newP) (f.oldPath = oldP), (f.status = "renamed");
      }
      i++;
      continue;
    }
    if (!file) continue;
    const f = file as ParsedFile;
    if (line.startsWith("new file mode")) f.status = "added";
    else if (line.startsWith("deleted file mode")) f.status = "deleted";
    else if (line.startsWith("rename from ")) (f.oldPath = line.slice(12)), (f.status = "renamed");
    else if (line.startsWith("rename to ")) f.path = line.slice(10);
    else if (/^Binary files .* differ$/.test(line) || line.startsWith("GIT binary patch")) f.status = "binary";
    else {
      const m = line.match(HUNK);
      if (m) {
        hunk = { oldStart: Number(m[1]), oldLines: m[2] === undefined ? 1 : Number(m[2]), newStart: Number(m[3]), newLines: m[4] === undefined ? 1 : Number(m[4]), lines: [] };
        f.hunks.push(hunk);
        oldNo = hunk.oldStart;
        newNo = hunk.newStart;
        oldLeft = hunk.oldLines;
        newLeft = hunk.newLines;
      }
    }
  }
  close(lines.length);
  return files;
}

export const LOCK_FILES = new Set(["package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb", "deno.lock"]);
export const basename = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const isLockFile = (path: string) => LOCK_FILES.has(basename(path));

/** Turns a glob (`**` any depth, `*` within a name) into a test for a path. */
export function globMatcher(glob: string): (path: string) => boolean {
  const g = glob.trim().replace(/^\.?\//, "");
  let re = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i]!;
    if (c === "*" && g[i + 1] === "*") {
      if (g[i + 2] === "/") (re += "(?:.*/)?"), (i += 2);
      else (re += ".*"), (i += 1);
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  const rx = new RegExp(`^${re}$`);
  return (path) => rx.test(path);
}

export type PreparedDiff = {
  /** The whole diff after redaction: what the scanner reads. */
  parsed: ParsedFile[];
  /** What is stored: redacted and cut at DIFF_MAX_BYTES on a file boundary. */
  text: string;
  hash: string;
  bytesReceived: number;
  files: DiffFile[];
  fullyRead: boolean;
};

/**
 * Step 4 of a morning: sanitize, redact, parse, trim to DIFF_MAX_BYTES on a file boundary (lock files
 * are kept last, so they never crowd out code) and hash what is stored. `complete` is false when the
 * download stopped at its own cap: the last file may be cut, so it is never stored.
 */
export function prepareDiff(raw: string, opts: { bytesReceived: number; complete: boolean; excludedPaths?: string[]; maxBytes?: number }): PreparedDiff {
  const maxBytes = opts.maxBytes ?? DIFF_MAX_BYTES;
  const excluded = (opts.excludedPaths ?? []).map(globMatcher);
  const parsed = parseDiff(redactSecrets(sanitize(raw)));
  const truncatedLast = !opts.complete && parsed.length > 0 ? parsed.at(-1)! : null;

  const order = [...parsed].sort((a, b) => Number(isLockFile(a.path)) - Number(isLockFile(b.path)));
  const kept = new Set<ParsedFile>();
  let bytes = 0;
  for (const f of order) {
    if (f === truncatedLast) continue;
    const size = Buffer.byteLength(f.raw);
    if (bytes + size > maxBytes) continue;
    kept.add(f);
    bytes += size;
  }
  const text = parsed.filter((f) => kept.has(f)).map((f) => f.raw).join("");
  const files: DiffFile[] = parsed.map((f) => ({
    path: f.path,
    oldPath: f.oldPath,
    status: f.status,
    added: f.added,
    removed: f.removed,
    sentToModels: !isLockFile(f.path) && !excluded.some((m) => m(f.path)),
    read: kept.has(f),
  }));
  return {
    parsed,
    text,
    hash: createHash("sha256").update(text).digest("hex"),
    bytesReceived: opts.bytesReceived,
    files,
    fullyRead: opts.complete && files.every((f) => f.read),
  };
}
