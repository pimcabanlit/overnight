// The reviewer's sign-in for the live workspace (build plan, Open decisions: who can act, (b);
// docs/architecture.md, Workspaces and visitors). Pim's passphrase is the secret setting
// OVERNIGHT_REVIEWER_PASSPHRASE, compared in constant time; unset means no one can sign in. Five wrong
// tries in 10 minutes lock sign-in for 10 (counted in usage_counters). A session is a random token in the
// `overnight_reviewer` cookie (HttpOnly, Secure, SameSite=Strict, Path=/api, 12 hours); only its SHA-256
// is stored. Logs never carry the passphrase, the token or the cookie.
import { randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "./db.mts";
import { keyMatches } from "./internal-key.mts";
import { REVIEWER_COOKIE, cookie, tokenHash } from "./actors.mts";
import { reviewerSessions, usageCounters } from "./schema.mts";

export const SESSION_HOURS = 12;
export const LOGIN_FAILS_MAX = 5;
export const LOGIN_WINDOW_MS = 10 * 60 * 1000;
export const PASSPHRASE_MAX_CHARS = 200;

const bucketKey = (t: number) => `login:fail:${Math.floor(t / LOGIN_WINDOW_MS)}`;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** Failures in the current 10-minute window and the one before it: five in either locks sign-in. */
async function locked(db: Db, now: Date): Promise<boolean> {
  const keys = [bucketKey(now.getTime()), bucketKey(now.getTime() - LOGIN_WINDOW_MS)];
  const rows = await db.select({ count: usageCounters.count }).from(usageCounters).where(inArray(usageCounters.key, keys));
  return rows.some((r) => r.count >= LOGIN_FAILS_MAX);
}

async function countFailure(db: Db, now: Date) {
  await db
    .insert(usageCounters)
    .values({ key: bucketKey(now.getTime()), day: dayOf(now), count: 1 })
    .onConflictDoUpdate({ target: [usageCounters.key, usageCounters.day], set: { count: sql`${usageCounters.count} + 1` } });
}

export type SignIn = { ok: true; setCookie: string } | { ok: false; code: "sign_in_off" | "sign_in_locked" | "wrong_passphrase" };

export async function signIn(db: Db, passphrase: string, expected: string | undefined, now: Date = new Date()): Promise<SignIn> {
  if (!expected) return { ok: false, code: "sign_in_off" };
  if (await locked(db, now)) return { ok: false, code: "sign_in_locked" };
  if (!keyMatches(passphrase, expected)) {
    await countFailure(db, now);
    return { ok: false, code: "wrong_passphrase" };
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 3600 * 1000);
  await db.insert(reviewerSessions).values({ tokenHash: tokenHash(token), createdAt: now, expiresAt });
  return { ok: true, setCookie: `${REVIEWER_COOKIE}=${token}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}` };
}

/** Ends this request's session, if any, and clears the cookie. */
export async function signOut(db: Db, req: Request): Promise<string> {
  const token = cookie(req, REVIEWER_COOKIE);
  if (token && token.length <= 200) await db.delete(reviewerSessions).where(and(eq(reviewerSessions.tokenHash, tokenHash(token))));
  return `${REVIEWER_COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}
