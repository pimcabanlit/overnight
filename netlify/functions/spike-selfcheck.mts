// Spike only, never merged: reads back the self-check's scores and calls on this preview, row for row, so
// the demo's data migration can be written from what was really stored.
import type { Config } from "@netlify/functions";
import { asc, eq } from "drizzle-orm";
import { getDb } from "../lib/db.mts";
import { evalScores, gatewayCalls } from "../lib/schema.mts";

export default async () => {
  const db = await getDb();
  const scores = await db.select().from(evalScores).orderBy(asc(evalScores.createdAt));
  const calls = await db.select().from(gatewayCalls).where(eq(gatewayCalls.purpose, "selfcheck")).orderBy(asc(gatewayCalls.createdAt));
  return Response.json({
    scores,
    calls: calls.map((c) => ({ at: c.createdAt, model: c.model, promptVersion: c.promptVersion, outcome: c.outcome, inputTokens: c.inputTokens, outputTokens: c.outputTokens, credits: c.credits, ms: c.ms })),
  });
};

export const config: Config = { path: "/api/spike/selfcheck", method: "GET" };
