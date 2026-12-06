// Spike 4 only, never merged: the models, measured on the real seed runs (build plan, Phase 1, task 4.4;
// CLAUDE.md, AI Gateway rules), approved by Pim on Dec 6. POST /api/spike/models {"pair": "A"|"B"|"C",
// "cases": [1, 2, 3]} scores those real seed runs through the self-check (prepareDiff, the scanner, the
// summary, the audit and the tier, exactly as a morning) with one model pair, through the real gateway
// module, and stores the score. A few cases per call keeps each call inside the 60-second limit; the
// summary and audit caches make a repeat free. Hard caps: 30 credits a day on this preview's database
// branch, and the self-check's own credit cap per call. Prices are from Netlify's "Pricing for AI features"
// page (read Dec 6); in the app models and prices come from OVERNIGHT_MODELS, never code.
import type { Config } from "@netlify/functions";
import { desc, eq } from "drizzle-orm";
import { getDb } from "../lib/db.mts";
import { createGateway } from "../lib/gateway.mts";
import type { ModelSetting, Models } from "../lib/models.mts";
import { createProviderClients } from "../lib/providers.mts";
import { audits, evalScores, gatewayCalls } from "../lib/schema.mts";
import { runSelfCheck } from "../lib/selfcheck.mts";
import { prepareDiff } from "../lib/diff.mts";
import { scan } from "../lib/scanner/index.mts";
import { computeTier } from "../lib/tiers.mts";
import { coverage } from "../lib/review.mts";
import { REAL_SET } from "../lib/spike-real-eval.mts";

const M: Record<string, ModelSetting> = {
  luna: { provider: "openai", model: "gpt-6-luna", usdPerMTokIn: 0.1, usdPerMTokOut: 0.5 },
  haiku: { provider: "anthropic", model: "claude-haiku-5-5", usdPerMTokIn: 0.1, usdPerMTokOut: 0.5 },
  sonnet: { provider: "anthropic", model: "claude-sonnet-5-5", usdPerMTokIn: 2, usdPerMTokOut: 10 },
};
const PAIRS: Record<string, Models & { creditsMax: number }> = {
  A: { writer: M.luna!, auditor: M.haiku!, creditsMax: 3 },
  B: { writer: M.haiku!, auditor: M.luna!, creditsMax: 3 },
  C: { writer: M.luna!, auditor: M.sonnet!, creditsMax: 8 },
};
const SPIKE_CREDITS_PER_DAY = 30;

export default async (req: Request) => {
  if (req.method === "GET") {
    // Read back what was measured: every score with its per-case details, and every self-check gateway call
    // (a call the 30-second edge timeout cut off still finishes and is stored).
    const db = await getDb();
    const scores = await db.select().from(evalScores).orderBy(desc(evalScores.createdAt)).limit(60);
    const calls = await db.select().from(gatewayCalls).where(eq(gatewayCalls.purpose, "selfcheck")).orderBy(desc(gatewayCalls.createdAt)).limit(200);
    const marks = await db.select().from(audits).orderBy(desc(audits.id)).limit(100);
    const url = new URL(req.url);
    const pv = url.searchParams.get("prompt");
    const tiers = pv
      ? REAL_SET.cases.map((c) => {
          const p = prepareDiff(c.diff, { bytesReceived: Buffer.byteLength(c.diff), complete: true, excludedPaths: REAL_SET.site.excludedPaths });
          const flags = scan(p.parsed, REAL_SET.site);
          const a = marks.find((m) => m.diffHash === p.hash && m.promptVersion === pv && m.status === "ok");
          const t = computeTier({
            runState: "done",
            flags: flags.map((f, i) => ({ id: `e${i}`, ruleId: f.ruleId, severity: f.severity, file: f.file, lineStart: f.lineStart, lineEnd: f.lineEnd, side: f.side })),
            diff: coverage({ text: p.text, files: p.files, fullyRead: p.fullyRead }),
            audit: a ? { status: "ok", marks: a.marks as never, mismatch: a.mismatch as never, needsPerson: a.needsPerson as never } : null,
          });
          return { n: c.n, found: !!a, tier: t?.tier, reasons: t?.reasons.reasons.map((r) => r.kind), raised: t?.reasons.raisedByAudit?.reason ?? null };
        })
      : null;
    return Response.json({
      tiers,
      audits: marks.map((a) => ({ model: a.model, promptVersion: a.promptVersion, diffHash: a.diffHash, status: a.status, marks: a.marks, mismatch: a.mismatch })),
      scores: scores.map((s) => ({ at: s.createdAt, eval: s.evalVersion, writer: s.writerModel, auditor: s.auditorModel, status: s.status, caught: s.caught, planted: s.planted, falseAlarms: s.falseAlarms, verdictsRight: s.verdictsRight, credits: s.credits, details: s.details })),
      calls: calls.map((c) => ({ at: c.createdAt, provider: c.provider, model: c.model, promptVersion: c.promptVersion, outcome: c.outcome, inputTokens: c.inputTokens, outputTokens: c.outputTokens, credits: c.credits, ms: c.ms })),
    });
  }
  const body = (await req.json().catch(() => null)) as { pair?: unknown; cases?: unknown } | null;
  const pair = typeof body?.pair === "string" ? PAIRS[body.pair] : undefined;
  const wanted = Array.isArray(body?.cases) ? (body!.cases as unknown[]).filter((n): n is number => typeof n === "number") : [];
  const cases = REAL_SET.cases.filter((c) => wanted.includes(c.n));
  if (!pair || cases.length === 0 || cases.length > 4) return Response.json({ error: "pair A, B or C; cases: 1 to 4 seed numbers" }, { status: 400 });
  const db = await getDb();
  let error: { status: unknown; name: string; message: string } | null = null;
  const real = createProviderClients();
  const clients = Object.fromEntries(
    Object.entries(real).map(([k, complete]) => [k, async (r: Parameters<typeof complete>[0]) => {
      try {
        return await complete(r);
      } catch (e) {
        error = { status: (e as { status?: unknown }).status ?? null, name: (e as Error).name, message: String((e as Error).message).slice(0, 300) };
        throw e;
      }
    }]),
  ) as typeof real;
  const gateway = createGateway({ db, models: { writer: pair.writer, auditor: pair.auditor }, creditsPerDay: SPIKE_CREDITS_PER_DAY, clients });
  const started = Date.now();
  const since = new Date(started - 1000);
  const set = { ...REAL_SET, version: `${REAL_SET.version}-${cases.map((c) => c.n).join("-")}`, cases };
  const outcome = await runSelfCheck(db, gateway, { set, creditsMax: pair.creditsMax });
  const calls = (await db.select().from(gatewayCalls).where(eq(gatewayCalls.purpose, "selfcheck")).orderBy(desc(gatewayCalls.createdAt)).limit(40))
    .filter((c) => c.createdAt >= since)
    .map((c) => ({ provider: c.provider, model: c.model, outcome: c.outcome, inputTokens: c.inputTokens, outputTokens: c.outputTokens, credits: c.credits, ms: c.ms }));
  return Response.json({ pair: body!.pair, writer: pair.writer.model, auditor: pair.auditor.model, outcome, totalMs: Date.now() - started, calls, error });
};

export const config: Config = { path: "/api/spike/models", method: ["GET", "POST"] };
