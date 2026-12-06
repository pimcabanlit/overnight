// What a model is shown (docs/architecture.md, The AI Gateway calls): untrusted text as data, inside
// tags named for what it holds, each capped, so nothing in a diff or an agent's text can close its tag
// and pass for an instruction. The diff goes in numbered, so a model can point at lines; only files
// marked sentToModels and read are shown (excluded paths and lock files never are, REVIEW.md rule 5).
import { MODEL_INPUT_MAX_CHARS } from "./limits.mts";
import { parseDiff, type ParsedFile } from "./diff.mts";
import type { DiffFile } from "./schema.mts";

/** Every tag a prompt wraps data in. Text inside data can't open or close one of them. */
export const DATA_TAGS = ["task", "claim", "summary", "files", "left_out", "diff", "findings", "site_notes", "already_sent", "night"] as const;
const TAG_LIKE = new RegExp(`<(\\s*/?\\s*)(${DATA_TAGS.join("|")})\\b`, "gi");

/** Untrusted text made safe to sit inside a data tag: "<" before one of our tag names becomes "&lt;". */
export function quoteData(text: string): string {
  return text.replace(TAG_LIKE, "&lt;$1$2");
}

export type ModelView = {
  /** The numbered diff of the files sent, for the <diff> block. */
  diff: string;
  /** One line per file sent: its path, status and line counts. */
  files: string;
  filesSent: string[];
  /** Read files that didn't fit (DIFF_MAX_BYTES when stored, or MODEL_INPUT_MAX_CHARS here). */
  filesLeftOut: string[];
  /** Excluded paths and lock files: never shown to a model, not even by name. */
  filesNotSent: string[];
  /** The parsed files sent, to check the lines a model cites. */
  parsed: ParsedFile[];
};

const path = (p: string) => JSON.stringify(p);

function numbered(f: ParsedFile): string {
  // A rename's old path is never shown: it may be an excluded path.
  const out = [`=== file ${path(f.path)} (${f.status}, +${f.added} -${f.removed})`];
  for (const h of f.hunks) {
    out.push(`@@ old ${h.oldStart},${h.oldLines} new ${h.newStart},${h.newLines} @@`);
    for (const l of h.lines) {
      if (l.kind === "-") out.push(`- old ${l.oldNo} | ${l.text}`);
      else if (l.kind === "+") out.push(`+ new ${l.newNo} | ${l.text}`);
      else out.push(`  new ${l.newNo} | ${l.text}`);
    }
  }
  if (f.status === "binary") out.push("(binary file: contents not shown)");
  return out.join("\n");
}

/**
 * The model's view of a stored diff. `text` is the stored diff (already sanitized, redacted and trimmed);
 * `files` its file list. Files are added in the stored order until `maxChars`; the rest are left out and
 * listed, so the input never passes the cap.
 */
export function modelView(text: string, files: DiffFile[], maxChars = MODEL_INPUT_MAX_CHARS): ModelView {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const notSent = files.filter((f) => !f.sentToModels).map((f) => f.path);
  const leftOut = files.filter((f) => f.sentToModels && !f.read).map((f) => f.path);
  const parsed: ParsedFile[] = [];
  const blocks: string[] = [];
  let size = 0;
  for (const f of parseDiff(text)) {
    const meta = byPath.get(f.path);
    if (!meta || !meta.sentToModels) continue;
    const block = quoteData(numbered(f));
    if (size + block.length + 1 > maxChars) {
      leftOut.push(f.path);
      continue;
    }
    size += block.length + 1;
    blocks.push(block);
    parsed.push(f);
  }
  return {
    diff: blocks.join("\n"),
    files: parsed.map((f) => quoteData(`${path(f.path)} ${f.status} +${f.added} -${f.removed}`)).join("\n"),
    filesSent: parsed.map((f) => f.path),
    filesLeftOut: leftOut,
    filesNotSent: notSent,
    parsed,
  };
}

/** Fills a template's {{name}} slots in one pass, so a value can never fill another slot. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{([a-z_]+)\}\}/g, (whole, name: string) => (name in values ? values[name]! : whole));
}
