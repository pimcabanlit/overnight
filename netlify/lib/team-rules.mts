// Team rules (build plan, Phase 5, task 2; docs/architecture.md, The scanner; data-dictionary.md, Team
// rules). A site's rules file (OVERNIGHT.md by default) is read at each collection from the site's own
// production URL, stored in `sites`, never from a URL in a request and never from a run's diff, so a run
// can't rewrite how it is reviewed. Its three lists add sensitive paths to `auth-path`, keep excluded
// paths away from the models, and give the drafted notes the team's standing notes. A reviewer can also
// save a send-back's reason as a note of their own, which rides along with their next drafted notes on
// that site. Everything read here is untrusted text: capped, cleaned, stored as data, never followed.
import { createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { Actor } from "./actors.mts";
import type { Db } from "./db.mts";
import { sanitize } from "./diff.mts";
import { RULES_FILE_MAX_BYTES } from "./limits.mts";
import { savedNotes, sites, type SiteRules } from "./schema.mts";
import type { Workspace } from "./sent.mts";

/** Entries kept per list, and characters per entry (data-dictionary.md, Limits). */
export const RULES_LIST_MAX = 50;
export const RULES_ENTRY_MAX_CHARS = 200;
/** How long reading a rules file may take. */
export const RULES_TIMEOUT_MS = 10_000;
/** Saved notes kept per person and site (the oldest go first), and characters per note. */
export const SAVED_NOTES_MAX = 20;
export const SAVED_NOTE_MAX_CHARS = 300;

/**
 * What the last read found: `ok` (rules stored), `missing` (no file: the site has no team rules),
 * `too_large` or `no_sections` (the file is ignored: no team rules), `unreachable` (the read failed: the
 * rules read before are kept), or null when it has never been read.
 */
export type RulesStatus = "ok" | "missing" | "too_large" | "no_sections" | "unreachable";

const SECTIONS: Record<string, keyof SiteRules> = {
  "sensitive paths": "sensitivePaths",
  "excluded paths": "excludedPaths",
  "notes for send-backs": "notes",
};

/** One entry of a list: one line, control characters out, capped. */
const entry = (s: string) => sanitize(s).replace(/\s+/g, " ").trim().slice(0, RULES_ENTRY_MAX_CHARS);
/** A path pattern a rules file may give: relative, no `..`, nothing but path and glob characters. */
export const isPathPattern = (p: string) => /^[A-Za-z0-9._\-/*?[\]{}@+~]+$/.test(p) && !p.split("/").includes("..") && !p.startsWith("/");

/**
 * Parses a rules file: `## Sensitive paths`, `## Excluded paths` and `## Notes for send-backs`, each a
 * list of `- ` lines (other headings and lines are ignored). Null when it has none of the three.
 */
export function parseRules(text: string): SiteRules | null {
  const rules: SiteRules = { sensitivePaths: [], excludedPaths: [], notes: [] };
  let section: keyof SiteRules | null = null;
  let found = false;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const heading = raw.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) {
      section = SECTIONS[heading[1]!.toLowerCase()] ?? null;
      if (section) found = true;
      continue;
    }
    const item = raw.match(/^\s*[-*]\s+(.+)$/);
    if (!section || !item) continue;
    let value = entry(item[1]!);
    if (section !== "notes") {
      value = value.replace(/^`(.+)`$/, "$1").replace(/^\.\//, "");
      if (!isPathPattern(value)) continue;
    }
    if (value && rules[section].length < RULES_LIST_MAX && !rules[section].includes(value)) rules[section].push(value);
  }
  return found ? rules : null;
}

/** Where a site's rules file is read: its stored production URL and rules path, https only; null when they don't make one. */
export function rulesUrl(productionUrl: string, rulesPath: string): URL | null {
  try {
    const base = new URL(productionUrl);
    if (base.protocol !== "https:" || base.username || base.password) return null;
    const path = rulesPath.replace(/^\.?\//, "");
    if (!isPathPattern(path) || /[*?[\]{}]/.test(path)) return null;
    const url = new URL(path, `${base.origin}/`);
    return url.origin === base.origin ? url : null;
  } catch {
    return null;
  }
}

export type RulesRead = { status: RulesStatus; rules?: SiteRules | null; hash?: string };

/**
 * Reads one rules file: no redirects followed, at most RULES_FILE_MAX_BYTES read, a timeout. A missing
 * file means no team rules; one too large or with no sections is ignored; a failed read keeps the last.
 */
export async function readRules(url: URL, fetchImpl: typeof fetch = fetch): Promise<RulesRead> {
  let res: Response;
  try {
    res = await fetchImpl(url, { redirect: "manual", headers: { accept: "text/markdown, text/plain" }, signal: AbortSignal.timeout(RULES_TIMEOUT_MS) });
  } catch {
    return { status: "unreachable" };
  }
  if (res.status === 404 || res.status === 410) {
    await res.body?.cancel();
    return { status: "missing", rules: null };
  }
  if (res.status !== 200 || !res.body) {
    await res.body?.cancel();
    return { status: "unreachable" };
  }
  // Read no more than the cap (plus one byte to know it was passed), however large the file claims to be.
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
      if (size > RULES_FILE_MAX_BYTES) {
        await reader.cancel();
        return { status: "too_large", rules: null };
      }
    }
  } catch {
    return { status: "unreachable" };
  }
  const bytes = Buffer.concat(chunks);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const rules = parseRules(bytes.toString("utf8"));
  return rules ? { status: "ok", rules, hash } : { status: "no_sections", rules: null, hash };
}

type SiteRow = typeof sites.$inferSelect;

/** Reads a site's rules file and stores what it found; returns the site as the review should use it. */
export async function refreshRules(db: Db, site: SiteRow, fetchImpl: typeof fetch, now: Date = new Date()): Promise<SiteRow> {
  const url = rulesUrl(site.productionUrl, site.rulesPath);
  const read: RulesRead = url ? await readRules(url, fetchImpl) : { status: "unreachable" };
  // A failed read keeps the rules read before, and says so.
  const next = read.status === "unreachable"
    ? { rulesStatus: read.status, rulesReadAt: now }
    : { rules: read.rules ?? null, rulesHash: read.hash ?? null, rulesStatus: read.status, rulesReadAt: now };
  const [row] = await db.update(sites).set(next).where(and(eq(sites.id, site.id), eq(sites.workspaceId, site.workspaceId))).returning();
  // Logs carry the site and the status, never the file.
  if (read.status !== "ok") console.log(`rules ${site.id}: ${read.status}`);
  return row ?? site;
}

/** A send-back's reason as a saved note: one line, control characters out; null when empty or too long. */
export function cleanSavedNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = sanitize(value).replace(/\s+/g, " ").trim();
  return v.length >= 1 && v.length <= SAVED_NOTE_MAX_CHARS ? v : null;
}

/** Saves a note for this person on a site (a repeat isn't stored twice); keeps the newest SAVED_NOTES_MAX. */
export async function saveNote(db: Db, workspace: Workspace, actor: Actor, siteId: string, text: string, sendBackId: string | null, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .insert(savedNotes)
      .values({ workspaceId: workspace, siteId, actorKind: actor.kind, actorId: actor.id, text, sendBackId, createdAt: now })
      .onConflictDoNothing({ target: [savedNotes.siteId, savedNotes.actorKind, savedNotes.actorId, savedNotes.text] });
    const rows = await tx
      .select({ id: savedNotes.id })
      .from(savedNotes)
      .where(and(eq(savedNotes.workspaceId, workspace), eq(savedNotes.siteId, siteId), eq(savedNotes.actorKind, actor.kind), eq(savedNotes.actorId, actor.id)))
      .orderBy(asc(savedNotes.createdAt));
    for (const old of rows.slice(0, Math.max(0, rows.length - SAVED_NOTES_MAX))) await tx.delete(savedNotes).where(eq(savedNotes.id, old.id));
  });
}

/** This person's saved notes on a site, oldest first. */
export async function mySavedNotes(db: Db, workspace: Workspace, actor: Actor, siteId: string): Promise<string[]> {
  const rows = await db
    .select({ text: savedNotes.text })
    .from(savedNotes)
    .where(and(eq(savedNotes.workspaceId, workspace), eq(savedNotes.siteId, siteId), eq(savedNotes.actorKind, actor.kind), eq(savedNotes.actorId, actor.id)))
    .orderBy(asc(savedNotes.createdAt));
  return rows.map((r) => r.text);
}
