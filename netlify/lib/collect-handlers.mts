// The two collection functions' logic, with their environment passed in so tests can run them.
// The function files in netlify/functions/ only wire these to Netlify.
import type { AgentRunners } from "./agent-runners.mts";
import { openCollection, runCollection, type CollectionOutcome } from "./collector.mts";
import type { Db } from "./db.mts";
import type { Gateway } from "./gateway.mts";
import { sendBriefingEmail } from "./email.mts";
import { keyMatches, UUID } from "./internal-key.mts";
import { collections } from "./schema.mts";
import { eq } from "drizzle-orm";

export const LIVE_WORKSPACE = "live";
export const RUN_PATH = "/api/collect/run";
export const KEY_HEADER = "x-overnight-key";

type Env = { get(name: string): string | undefined };

/**
 * The scheduled function (30 seconds, published deploys only): opens today's collection of the live
 * workspace and hands it to the background function on this deploy's own origin (netlify-setup.md,
 * lesson 10). Off unless COLLECT_ON is "true".
 */
export async function handleScheduled(req: Request, deps: { env: Env; db: () => Promise<Db>; fetch?: typeof fetch; now?: Date }): Promise<string> {
  if (deps.env.get("COLLECT_ON") !== "true") return "off";
  const key = deps.env.get("OVERNIGHT_INTERNAL_KEY");
  if (!key) return "no_internal_key";
  const db = await deps.db();
  const opened = await openCollection(db, LIVE_WORKSPACE, deps.now ?? new Date());
  if (!opened) return "already_opened";
  let status = 0;
  try {
    const res = await (deps.fetch ?? fetch)(new URL(RUN_PATH, new URL(req.url).origin), {
      method: "POST",
      headers: { "content-type": "application/json", [KEY_HEADER]: key },
      body: JSON.stringify({ collectionId: opened.id }),
      signal: AbortSignal.timeout(10_000),
    });
    status = res.status;
    await res.body?.cancel();
  } catch {
    status = 0;
  }
  if (status === 202) return "handed_over";
  // Behind team login the handover gets 401 (spike 5): say so on the collection, never silently.
  await db.update(collections).set({ state: "failed", errorCode: status === 401 ? "handover_unauthorized" : "handover_failed", finishedAt: new Date() }).where(eq(collections.id, opened.id));
  return `handover_${status || "error"}`;
}

/** The background function (15 minutes): checks the internal key and the body, then runs the collection. */
export async function handleBackground(
  req: Request,
  deps: { env: Env; db: () => Promise<Db>; api: () => AgentRunners; gateway?: (db: Db) => Gateway | null; rulesFetch?: typeof fetch; emailFetch?: typeof fetch },
): Promise<CollectionOutcome | "refused"> {
  if (!keyMatches(req.headers.get(KEY_HEADER), deps.env.get("OVERNIGHT_INTERNAL_KEY"))) return "refused";
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return "refused";
  const text = await req.text();
  if (text.length > 1024) return "refused";
  let collectionId: unknown;
  try {
    collectionId = (JSON.parse(text) as { collectionId?: unknown }).collectionId;
  } catch {
    return "refused";
  }
  if (typeof collectionId !== "string" || !UUID.test(collectionId)) return "refused";
  const db = await deps.db();
  const outcome = await runCollection(db, deps.api(), collectionId, undefined, { gateway: deps.gateway?.(db) ?? null, rulesFetch: deps.rulesFetch ?? null });
  // The morning briefing by email: the live workspace's only, to the one configured address, after a good collection.
  if (outcome.state === "done" && deps.emailFetch) {
    const [row] = await db.select({ workspaceId: collections.workspaceId }).from(collections).where(eq(collections.id, collectionId));
    if (row?.workspaceId === "live") console.log(`briefing email: ${await sendBriefingEmail(db, deps.env, "live", collectionId, { fetch: deps.emailFetch })}`);
  }
  return outcome;
}
