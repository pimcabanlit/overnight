// Risk tiers and the ranking (build plan, Phase 3, task 3; docs/architecture.md, Tiers). A run's tier is
// set by what it changes, never by who or which agent made it: the scanner's flags, the audit, and
// coverage. The audit's "needs a person" can raise a run one tier, never lower one, and nothing a model
// says removes a reason. Pure functions: no I/O, so every case is a plain test.
import type { LineRef } from "./schema.mts";

export const TIERS = ["skim", "one_look", "look_closely"] as const;
export type Tier = (typeof TIERS)[number];

export type TierReason =
  | { kind: "flag"; tier: Tier; ruleId: string; flagId: string; file: string; lines: LineRef | null }
  | { kind: "unsupported_claim"; tier: "look_closely"; sentence: string; lines: LineRef[] }
  | { kind: "mismatch"; tier: "look_closely"; text: string; lines: LineRef[] }
  | { kind: "unsupported_summary"; tier: "one_look"; sentence: string; lines: LineRef[] }
  | { kind: "not_fully_read"; tier: "look_closely"; files: string[] }
  | { kind: "audit_unavailable"; tier: "look_closely" }
  | { kind: "not_audited"; tier: "one_look" }
  | { kind: "no_changes"; tier: "one_look" }
  | { kind: "run_error"; tier: "look_closely" };

export type TierReasons = { reasons: TierReason[]; raisedByAudit: { from: Tier; reason: string; lines: LineRef[] } | null };

export type TierInput = {
  /** The API's state of the run. */
  runState: string;
  /** The run's open flags (not cleared by a send-back). */
  flags: { id: string; ruleId: string; severity: string; file: string; lineStart: number | null; lineEnd: number | null; side: string }[];
  /** The diff the latest session is reviewed on; null when the run has none stored. */
  diff: { empty: boolean; fullyRead: boolean; filesLeftOut: string[] } | null;
  /** The audit of the latest session; null when none was made (no budget yet, or nothing to send). */
  audit: {
    status: string;
    marks: { source: string; sentence: string; verdict: string; lines: LineRef[] }[] | null;
    mismatch: { text: string; lines: LineRef[] } | null;
    needsPerson: { reason: string; lines: LineRef[] } | null;
  } | null;
};

const rank = (t: Tier) => TIERS.indexOf(t);
const higher = (a: Tier, b: Tier): Tier => (rank(a) >= rank(b) ? a : b);

/**
 * The tier and its reasons, or null for a run that has no tier (still working, or cancelled: listed
 * apart). Rules decide the floor; the audit can only add reasons or raise by one.
 */
export function computeTier(input: TierInput): { tier: Tier; reasons: TierReasons } | null {
  if (input.runState === "error") return { tier: "look_closely", reasons: { reasons: [{ kind: "run_error", tier: "look_closely" }], raisedByAudit: null } };
  if (input.runState !== "done") return null;

  const reasons: TierReason[] = [];
  for (const f of input.flags) {
    const tier: Tier = f.severity === "person" ? "look_closely" : "one_look";
    const lines = f.lineStart !== null && f.lineEnd !== null ? { file: f.file, start: f.lineStart, end: f.lineEnd, side: f.side === "old" ? "old" as const : "new" as const } : null;
    reasons.push({ kind: "flag", tier, ruleId: f.ruleId, flagId: f.id, file: f.file, lines });
  }
  if (input.diff && !input.diff.fullyRead) reasons.push({ kind: "not_fully_read", tier: "look_closely", files: input.diff.filesLeftOut });

  const empty = !input.diff || input.diff.empty;
  if (empty) reasons.push({ kind: "no_changes", tier: "one_look" });
  else if (!input.audit) reasons.push({ kind: "not_audited", tier: "one_look" });
  else if (input.audit.status !== "ok") reasons.push({ kind: "audit_unavailable", tier: "look_closely" });
  else {
    for (const m of input.audit.marks ?? []) {
      if (m.verdict !== "unsupported") continue;
      if (m.source === "claim") reasons.push({ kind: "unsupported_claim", tier: "look_closely", sentence: m.sentence, lines: m.lines });
      else reasons.push({ kind: "unsupported_summary", tier: "one_look", sentence: m.sentence, lines: m.lines });
    }
    if (input.audit.mismatch) reasons.push({ kind: "mismatch", tier: "look_closely", text: input.audit.mismatch.text, lines: input.audit.mismatch.lines });
  }

  let tier: Tier = reasons.reduce<Tier>((t, r) => higher(t, r.tier), "skim");
  let raisedByAudit: TierReasons["raisedByAudit"] = null;
  const ask = input.audit?.status === "ok" ? input.audit.needsPerson : null;
  if (ask && tier !== "look_closely") {
    raisedByAudit = { from: tier, reason: ask.reason, lines: ask.lines };
    tier = TIERS[rank(tier) + 1]!;
  }
  return { tier, reasons: { reasons, raisedByAudit } };
}

/**
 * The morning's order: look closely first, then one look, then skim; within a tier, runs whose claim the
 * audit contradicts first (what the agent said can't be trusted, so the rest needs reading too), then runs
 * with more reasons that need a person, then the newest. Runs with no tier come last.
 */
export function rankRuns<T extends { tier: string | null; tierReasons: unknown; createdAt: Date | null }>(runs: T[]): T[] {
  const tierRank = (t: string | null) => (t === null ? -1 : TIERS.indexOf(t as Tier));
  const weight = (r: unknown) => ((r as TierReasons | null)?.reasons ?? []).filter((x) => x.tier === "look_closely").length;
  const contradicted = (r: unknown) => (((r as TierReasons | null)?.reasons ?? []).some((x) => x.kind === "unsupported_claim" || x.kind === "mismatch") ? 1 : 0);
  return [...runs].sort(
    (a, b) =>
      tierRank(b.tier) - tierRank(a.tier) ||
      contradicted(b.tierReasons) - contradicted(a.tierReasons) ||
      weight(b.tierReasons) - weight(a.tierReasons) ||
      (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
  );
}
