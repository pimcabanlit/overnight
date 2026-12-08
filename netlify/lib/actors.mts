// Who is acting (docs/architecture.md, Workspaces and visitors; data-dictionary.md, Cookies). In the
// demo workspace, a visitor: a random UUID in the `overnight_visitor` cookie, set on their first action,
// never on page load. In the live workspace, only the signed-in reviewer: the `overnight_reviewer`
// cookie, whose SHA-256 must be a live row of reviewer_sessions. Nothing here trusts a header or a body
// for identity.
import { createHash, randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "./db.mts";
import { UUID } from "./internal-key.mts";
import { reviewerSessions } from "./schema.mts";

export const VISITOR_COOKIE = "overnight_visitor";
export const REVIEWER_COOKIE = "overnight_reviewer";
/** A demo visitor's rows are kept until then (data-dictionary.md, Retention). */
export const VISITOR_COOKIE_EXPIRES = new Date("2027-01-31T00:00:00Z");
export const REVIEWER_ID = "pim";

export type Actor = { kind: "visitor" | "reviewer"; id: string };

/** One cookie's value from a Cookie header, or null. */
export function cookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

/** The demo visitor's ID from their cookie, or null when they have none (or a malformed one). */
export function visitorOf(req: Request): string | null {
  const v = cookie(req, VISITOR_COOKIE);
  return v && UUID.test(v) ? v.toLowerCase() : null;
}

export function newVisitor(): { id: string; setCookie: string } {
  const id = randomUUID();
  return { id, setCookie: `${VISITOR_COOKIE}=${id}; Path=/api; HttpOnly; Secure; SameSite=Lax; Expires=${VISITOR_COOKIE_EXPIRES.toUTCString()}` };
}

/**
 * The demo visitor's cookie, expired: "Start the demo over" (Pim, Dec 8). The visitor's next action gets a
 * new ID and starts from the shared morning; their earlier rows stay, unread, until the retention date.
 */
export const forgetVisitor = () => `${VISITOR_COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** True when the request carries a reviewer session that exists and hasn't expired. */
export async function isReviewer(db: Db, req: Request, now: Date = new Date()): Promise<boolean> {
  const token = cookie(req, REVIEWER_COOKIE);
  if (!token || token.length > 200) return false;
  const [row] = await db
    .select({ tokenHash: reviewerSessions.tokenHash })
    .from(reviewerSessions)
    .where(and(eq(reviewerSessions.tokenHash, tokenHash(token)), gt(reviewerSessions.expiresAt, now)));
  return !!row;
}
