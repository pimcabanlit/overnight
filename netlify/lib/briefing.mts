// The morning briefing (build plan, Phase 6, task 5; docs/architecture.md, The morning briefing): a short
// daily digest of the morning, like a newsletter, built from the stored review so nothing is reviewed
// twice. The count by tier, the top item (the highest-ranked run, what its agent said against what the
// audit found, its flags), other notable changes, and "the bigger picture": one sentence over the night,
// written once by the writer model right after the morning's review and stored on the collection's row,
// or built from the rules when no model was asked. `/briefing` is the page (and the email's "View online").
import { and, eq } from "drizzle-orm";
import type { Db } from "./db.mts";
import type { Gateway } from "./gateway.mts";
import { fill, quoteData } from "./model-input.mts";
import { prompt } from "./prompts.mts";
import { morning, type Card, type Workspace } from "./read.mts";
import { collections } from "./schema.mts";
import type { Tier } from "./tiers.mts";
import { WORKSPACES } from "./sent.mts";

export const BIG_PICTURE_MAX_CHARS = 240;
export const BIG_PICTURE_MAX_OUTPUT_TOKENS = 400;
/** Other notable changes listed under the top item. */
export const NOTABLE_MAX = 3;

/** Each rule's flag as a reader says it (the chips under the top item, and the notable changes). */
export const RULE_LABELS: Record<string, string> = {
  "test-deleted": "Test deleted",
  "test-skipped": "Test skipped",
  "auth-path": "Login/session change",
  "payments-path": "Payments change",
  migration: "Database migration",
  ci: "CI or deploy config",
  dependency: "New or changed dependency",
  "lock-file": "Lock file changed",
  secret: "Possible secret",
  "rules-file": "Rules file changed",
  "debug-left": "Debug code left in",
  "todo-added": "TODO added",
  "large-change": "Large change",
};
const label = (ruleId: string) => RULE_LABELS[ruleId] ?? ruleId;

export type BriefingItem = { runId: string; title: string; agent: string | null; tier: Tier; flags: string[] };
export type Briefing = {
  workspace: Workspace;
  /** The morning's day (its collection's), or null before any collection. */
  day: string | null;
  /** When that collection finished (ISO), so a page or the email can name the morning in its own time zone; null before any. */
  at: string | null;
  total: number;
  counts: Record<Tier, number>;
  top: (BriefingItem & { said: string[]; found: string | null }) | null;
  notable: BriefingItem[];
  bigPicture: { text: string; source: "ai" | "rules" } | null;
};

const open = (c: Card) => c.flags.filter((f) => !f.cleared);
/** A run's open flags as labels, the ones that need a person first, each rule once. */
const flagLabels = (c: Card) => [...new Set([...open(c)].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "person" ? -1 : 1)).map((f) => label(f.ruleId)))];
const item = (c: Card): BriefingItem => ({ runId: c.id, title: c.title, agent: c.agent, tier: c.tier!, flags: flagLabels(c) });

const CATEGORIES: { rules: string[]; phrase: [string, string] }[] = [
  { rules: ["test-deleted", "test-skipped"], phrase: ["changed a test", "changed tests"] },
  { rules: ["auth-path", "payments-path"], phrase: ["touched sign-in or payments", "touched sign-in or payments"] },
  { rules: ["migration"], phrase: ["changed the database", "changed the database"] },
  { rules: ["ci", "dependency", "lock-file"], phrase: ["changed CI or dependencies", "changed CI or dependencies"] },
  { rules: ["secret"], phrase: ["added what looks like a secret", "added what looks like a secret"] },
];
const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** The bigger picture from the rules alone: how many runs touched each kind of risky area. */
export function rulesPicture(cards: Card[]): string {
  const runs = cards.filter((c) => c.tier !== null);
  if (runs.length === 0) return "Nothing came in overnight.";
  const parts = CATEGORIES.flatMap(({ rules, phrase }) => {
    const n = runs.filter((c) => open(c).some((f) => rules.includes(f.ruleId))).length;
    return n ? [`${n} ${n === 1 ? phrase[0] : phrase[1]}`] : [];
  });
  const of = `${runs.length} run${runs.length === 1 ? "" : "s"}`;
  if (parts.length === 0) return `None of the ${of} touched tests, sign-in, payments, the database, CI or dependencies.`;
  return `Of ${of}, ${list(parts)}.`;
}

/** The writer's answer, checked: one sentence of plain text, short, or null. */
export function parseBigPicture(text: string): string | null {
  let value: unknown;
  try {
    value = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  const s = (value as { sentence?: unknown } | null)?.sentence;
  if (typeof s !== "string") return null;
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > 0 && t.length <= BIG_PICTURE_MAX_CHARS && !/[<>`*#]/.test(t) ? t : null;
}

/**
 * Writes the bigger picture for one collection, after its review: one writer call over the night's tiers
 * and flag rules (titles quoted as data, no diff), inside the daily budget like every call. Nothing is
 * written when no model may be asked, no run was reviewed, or the answer doesn't check out: the briefing
 * then builds the sentence from the rules. Never throws into the collection.
 */
export async function writeBigPicture(db: Db, gateway: Gateway | null, workspaceId: string, collectionId: string): Promise<"written" | "skipped" | "failed"> {
  if (!gateway) return "skipped";
  try {
    const m = await morning(db, workspaceId as Workspace);
    const runs = m.runs.filter((c) => c.tier !== null);
    if (runs.length === 0) return "skipped";
    const p = prompt("briefing");
    const night = [
      `counts: look_closely=${m.counts.look_closely} one_look=${m.counts.one_look} skim=${m.counts.skim}`,
      ...runs.map((c, i) => `run[${i + 1}] tier=${c.tier} rules=${[...new Set(open(c).map((f) => f.ruleId))].join(",") || "none"} title=${quoteData(c.title.replace(/\s+/g, " ").slice(0, 200))}`),
    ].join("\n");
    const result = await gateway.call({
      purpose: "briefing",
      role: "writer",
      workspaceId,
      runId: null,
      prompt: { version: p.version, system: p.system },
      user: fill(p.user, { night }),
      maxOutputTokens: BIG_PICTURE_MAX_OUTPUT_TOKENS,
      parse: parseBigPicture,
    });
    if (!result.ok) return "failed";
    await db.update(collections).set({ bigPicture: { text: result.value, callId: result.callId, promptVersion: p.version } }).where(eq(collections.id, collectionId));
    return "written";
  } catch (error) {
    console.error(`briefing ${collectionId} failed: ${(error as Error)?.name ?? "error"}`);
    return "failed";
  }
}

/** The briefing of a workspace's latest morning, from the stored review. */
export async function briefing(db: Db, workspace: Workspace): Promise<Briefing> {
  const m = await morning(db, workspace);
  const ranked = m.runs.filter((c) => c.tier !== null);
  const [top, ...rest] = ranked;
  // The same morning as the cards: the collection `morning()` read (its bigger picture is null if it failed).
  const day = m.collection?.day ?? null;
  const [row] = day
    ? await db.select({ bigPicture: collections.bigPicture }).from(collections).where(and(eq(collections.workspaceId, workspace), eq(collections.day, day)))
    : [];
  return {
    workspace,
    day: m.collection?.day ?? null,
    at: m.collection?.finishedAt ?? null,
    total: m.total,
    counts: m.counts,
    top: top
      ? { ...item(top), said: top.claim.filter((s) => s.verdict === "unsupported").map((s) => s.text), found: top.audit.mismatch?.text ?? null }
      : null,
    notable: rest.filter((c) => c.tier !== "skim").slice(0, NOTABLE_MAX).map(item),
    bigPicture: ranked.length === 0 ? null : row?.bigPicture ? { text: row.bigPicture.text, source: "ai" } : { text: rulesPicture(ranked), source: "rules" },
  };
}

const json = (status: number, body: unknown, cache: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "public, max-age=0, must-revalidate", ...cache } });

/**
 * GET /api/briefing?workspace=demo|live. Read-only and the same for everyone, so cached on the CDN like
 * the morning: the demo until its data changes (tag `demo`), the live workspace for a minute.
 */
export async function handleBriefing(req: Request, db: () => Promise<Db>): Promise<Response> {
  if (req.method !== "GET") return json(405, { error: "method_not_allowed" }, {});
  const workspace = new URL(req.url).searchParams.get("workspace") ?? "demo";
  if (!(WORKSPACES as readonly string[]).includes(workspace)) return json(400, { error: "bad_workspace" }, {});
  const cache = workspace === "demo"
    ? { "netlify-cdn-cache-control": "public, durable, s-maxage=3600, stale-while-revalidate=604800", "netlify-cache-tag": "demo" }
    : { "netlify-cdn-cache-control": "public, s-maxage=60", "netlify-cache-tag": "live" };
  return json(200, await briefing(await db(), workspace as Workspace), cache);
}
